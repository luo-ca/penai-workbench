import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

import { isAllowedChatApiPath } from "./allowlist.js";
import { normalizeUpstreamUrl, type GatewayConfig } from "./config.js";
import { generateCsrfToken, openSession, sealSession, timingSafeEqualText } from "./crypto.js";
import { extractClientIp, forwardApiRequest } from "./proxy.js";

export const CHAT_SESSION_COOKIE = "penai_chat_session";
export const CHAT_CSRF_COOKIE = "penai_chat_csrf";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;
const CONNECT_LIMIT_WINDOW_MS = 60_000;
const CONNECT_LIMIT_MAX_FAILURES = 20;
const CONNECT_LIMIT_LOCKOUT_MS = 60_000;
const CONNECT_LIMIT_MAX_IPS = 10_000;

interface ConnectLimitEntry {
  failures: number[];
  lockedUntil: number;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

const CSP_HEADER = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "form-action 'self'",
].join("; ");

function applySecurityHeaders(res: ServerResponse, pathname: string): void {
  res.setHeader("Content-Security-Policy", CSP_HEADER);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (pathname.startsWith("/api/") || pathname.startsWith("/chat-auth/")) {
    res.setHeader("Cache-Control", "no-store");
  }
}

function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function serializeCookie(
  name: string,
  value: string,
  options: { httpOnly: boolean; secure: boolean; maxAge: number },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${options.maxAge}`,
  ];
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

function buildAuthCookies(token: string, upstreamUrl: string, config: GatewayConfig): string[] {
  const sealed = sealSession({ token, upstreamUrl, issuedAt: Date.now() }, config.sessionSecret);
  const csrf = generateCsrfToken();
  return [
    serializeCookie(CHAT_SESSION_COOKIE, sealed, {
      httpOnly: true,
      secure: config.cookieSecure,
      maxAge: SESSION_MAX_AGE_SECONDS,
    }),
    serializeCookie(CHAT_CSRF_COOKIE, csrf, {
      httpOnly: false,
      secure: config.cookieSecure,
      maxAge: SESSION_MAX_AGE_SECONDS,
    }),
  ];
}

function buildCsrfOnlyCookie(config: GatewayConfig): string {
  return serializeCookie(CHAT_CSRF_COOKIE, generateCsrfToken(), {
    httpOnly: false,
    secure: config.cookieSecure,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

function buildClearCookies(config: GatewayConfig): string[] {
  return [
    serializeCookie(CHAT_SESSION_COOKIE, "", {
      httpOnly: true,
      secure: config.cookieSecure,
      maxAge: 0,
    }),
    serializeCookie(CHAT_CSRF_COOKIE, "", {
      httpOnly: false,
      secure: config.cookieSecure,
      maxAge: 0,
    }),
  ];
}

function isSameOriginBrowserRequest(req: IncomingMessage): boolean {
  const secFetchSite = String(req.headers["sec-fetch-site"] || "").trim().toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  const originHeader = String(req.headers.origin || "").trim();
  if (originHeader) {
    const hostHeader = String(req.headers.host || "").trim().toLowerCase();
    if (!hostHeader) return false;
    try {
      const originUrl = new URL(originHeader);
      if (originUrl.host.toLowerCase() !== hostHeader) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function hasValidCsrfPair(req: IncomingMessage, cookies: Record<string, string>): boolean {
  const csrfCookie = cookies[CHAT_CSRF_COOKIE] || "";
  const csrfHeader = String(req.headers["x-csrf-token"] || "");
  return Boolean(csrfCookie && csrfHeader && timingSafeEqualText(csrfCookie, csrfHeader));
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string | string[]>,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...(extraHeaders || {}),
  });
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

async function introspectUpstream(
  upstreamUrl: string,
  token: string,
  clientIp: string,
): Promise<{ status: number; data: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const target = new URL("/api/chat/v1/auth/introspect", upstreamUrl);
    const transport = target.protocol === "https:" ? https : http;
    const headers: Record<string, string> = {
      authorization: `Bearer ${token}`,
      accept: "application/json",
    };
    if (clientIp) {
      headers["x-forwarded-for"] = clientIp;
      headers["x-real-ip"] = clientIp;
    }
    const req = transport.request(
      target,
      { method: "GET", headers, timeout: 10_000 },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed: Record<string, unknown> = {};
          try {
            parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
          } catch {
            parsed = { detail: text || "上游响应异常" };
          }
          resolve({ status: res.statusCode || 502, data: parsed });
        });
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("上游握手超时"));
    });
    req.on("error", reject);
    req.end();
  });
}

function resolveStaticCandidate(staticRoot: string, rawPathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, "");
  if (!relative) return null;
  const candidate = path.resolve(staticRoot, relative);
  if (candidate !== staticRoot && !candidate.startsWith(`${staticRoot}${path.sep}`)) {
    return null;
  }
  try {
    const stat = fs.statSync(candidate);
    return stat.isFile() ? candidate : null;
  } catch {
    return null;
  }
}

function serveFile(res: ServerResponse, filePath: string, isHtml: boolean): void {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const headers: Record<string, string> = {
    "content-type": contentType,
  };
  if (isHtml) {
    headers["cache-control"] = "no-cache, no-store, must-revalidate";
  } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    headers["cache-control"] = "public, max-age=31536000, immutable";
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

export function createGatewayServer(config: GatewayConfig): http.Server {
  const staticRoot = path.resolve(config.staticDir);
  const indexHtml = path.join(staticRoot, "index.html");
  const trustedProxies = config.trustedProxies || [];
  const connectFailures = new Map<string, ConnectLimitEntry>();

  const checkConnectRateLimit = (ip: string): number => {
    const now = Date.now();
    const entry = connectFailures.get(ip);
    if (!entry) return 0;
    if (entry.lockedUntil > now) {
      return Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
    }
    entry.failures = entry.failures.filter((ts) => now - ts <= CONNECT_LIMIT_WINDOW_MS);
    if (entry.failures.length === 0) {
      connectFailures.delete(ip);
    }
    return 0;
  };

  const recordConnectFailure = (ip: string): number => {
    const now = Date.now();
    if (!connectFailures.has(ip) && connectFailures.size >= CONNECT_LIMIT_MAX_IPS) {
      const oldestKey = connectFailures.keys().next().value;
      if (oldestKey !== undefined) connectFailures.delete(oldestKey);
    }
    const entry = connectFailures.get(ip) || { failures: [], lockedUntil: 0 };
    entry.failures = entry.failures.filter((ts) => now - ts <= CONNECT_LIMIT_WINDOW_MS);
    entry.failures.push(now);
    if (entry.failures.length >= CONNECT_LIMIT_MAX_FAILURES) {
      entry.lockedUntil = now + CONNECT_LIMIT_LOCKOUT_MS;
    }
    connectFailures.set(ip, entry);
    return entry.lockedUntil > now ? Math.ceil((entry.lockedUntil - now) / 1000) : 0;
  };

  const clearConnectFailures = (ip: string): void => {
    connectFailures.delete(ip);
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const rawUrl = req.url || "/";
    if (!rawUrl.startsWith("/") || rawUrl.startsWith("//") || rawUrl.includes("\\")) {
      sendJson(res, 400, { detail: "请求路径无效" });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, "http://localhost");
    } catch {
      sendJson(res, 400, { detail: "请求 URL 无效" });
      return;
    }

    const pathname = parsedUrl.pathname;
    const method = (req.method || "GET").toUpperCase();

    applySecurityHeaders(res, pathname);

    if (!["GET", "HEAD", "OPTIONS"].includes(method) && !isSameOriginBrowserRequest(req)) {
      sendJson(res, 403, { detail: "跨站请求已被拒绝" });
      return;
    }

    if (pathname === "/health" && method === "GET") {
      sendJson(res, 200, {
        status: "ok",
        auth_mode: config.authMode,
      });
      return;
    }

    if (pathname === "/chat-auth/status" && method === "GET") {
      if (config.authMode === "single_token") {
        const cookies = parseCookies(req);
        const extraHeaders = cookies[CHAT_CSRF_COOKIE]
          ? undefined
          : { "set-cookie": buildCsrfOnlyCookie(config) };
        sendJson(
          res,
          200,
          {
            auth_mode: "single_token",
            connected: true,
            upstream_configured: Boolean(config.upstreamUrl),
          },
          extraHeaders,
        );
        return;
      }
      const cookies = parseCookies(req);
      const session = openSession(
        cookies[CHAT_SESSION_COOKIE] || "",
        config.sessionSecret,
        SESSION_MAX_AGE_MS,
      );
      const activeUpstream = session ? session.upstreamUrl || config.upstreamUrl : "";
      const isAllowedUpstream =
        !config.allowedUpstreams?.length || config.allowedUpstreams.includes(activeUpstream);
      const connected = Boolean(session && activeUpstream && isAllowedUpstream);
      sendJson(res, 200, {
        auth_mode: "multi_user",
        connected,
        upstream_configured: Boolean(config.upstreamUrl),
        ...(connected ? { upstream_url: activeUpstream } : {}),
      });
      return;
    }

    if (pathname === "/chat-auth/connect" && method === "POST") {
      if (config.authMode !== "multi_user") {
        sendJson(res, 409, { detail: "当前 PenAI Chat 运行在单令牌固定连接模式" });
        return;
      }
      const contentType = String(req.headers["content-type"] || "").toLowerCase();
      if (!contentType.split(";")[0].trim().startsWith("application/json")) {
        sendJson(res, 415, { detail: "仅支持 application/json 请求体" });
        return;
      }
      const clientIp = extractClientIp(req, trustedProxies) || "unknown";
      const retryAfter = checkConnectRateLimit(clientIp);
      if (retryAfter > 0) {
        sendJson(
          res,
          429,
          { detail: "连接尝试过于频繁，请稍后再试" },
          { "retry-after": String(retryAfter) },
        );
        return;
      }
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const isTooLarge = err instanceof Error && err.message === "BODY_TOO_LARGE";
        sendJson(res, isTooLarge ? 413 : 400, { detail: "请求体无效" });
        return;
      }
      const rawUpstream = typeof body.upstream_url === "string" ? body.upstream_url.trim() : "";
      let targetUpstream = "";
      if (rawUpstream) {
        try {
          targetUpstream = normalizeUpstreamUrl(rawUpstream, "upstream_url");
        } catch {
          sendJson(res, 422, {
            detail: "PenAI Core 地址格式无效，请输入有效的 http:// 或 https:// 服务根地址（不含路径、查询参数或凭据）",
          });
          return;
        }
      } else if (config.upstreamUrl) {
        targetUpstream = config.upstreamUrl;
      } else {
        sendJson(res, 422, { detail: "请输入 PenAI Core 服务地址" });
        return;
      }
      if (config.allowedUpstreams?.length && !config.allowedUpstreams.includes(targetUpstream)) {
        sendJson(res, 403, { detail: "该 PenAI Core 地址不在 PenAI Chat 允许的上游列表中" });
        return;
      }
      const rawToken = typeof body.token === "string" ? body.token.trim() : "";
      if (!rawToken) {
        sendJson(res, 422, { detail: "请输入访问令牌" });
        return;
      }
      try {
        const result = await introspectUpstream(targetUpstream, rawToken, extractClientIp(req, trustedProxies));
        if (result.status !== 200) {
          recordConnectFailure(clientIp);
          sendJson(res, result.status, {
            detail: result.data.detail || "令牌验证未通过，请确认令牌有效且未过期",
          });
          return;
        }
        clearConnectFailures(clientIp);
        sendJson(
          res,
          200,
          {
            ...result.data,
            upstream_url: targetUpstream,
          },
          {
            "set-cookie": buildAuthCookies(rawToken, targetUpstream, config),
          },
        );
      } catch (err) {
        recordConnectFailure(clientIp);
        console.error("[chat-gateway] Upstream introspect failed:", err);
        sendJson(res, 502, {
          detail: `无法连接到 PenAI Core 服务（${targetUpstream}），请检查地址与网络连通性`,
        });
      }
      return;
    }

    if (pathname === "/chat-auth/disconnect" && method === "POST") {
      const cookies = parseCookies(req);
      if (config.authMode === "multi_user") {
        const session = openSession(
          cookies[CHAT_SESSION_COOKIE] || "",
          config.sessionSecret,
          SESSION_MAX_AGE_MS,
        );
        if (session && !hasValidCsrfPair(req, cookies)) {
          sendJson(res, 403, { detail: "请求校验失败，请刷新页面后重试" });
          return;
        }
      }
      res.writeHead(204, {
        "set-cookie": buildClearCookies(config),
        "cache-control": "no-store",
      });
      res.end();
      return;
    }

    if (pathname.startsWith("/chat-auth/")) {
      sendJson(res, 404, { detail: "Not Found" });
      return;
    }

    if (pathname.startsWith("/api/")) {
      if (!isAllowedChatApiPath(pathname)) {
        sendJson(res, 404, { detail: "Not Found" });
        return;
      }

      let activeToken: string;
      let targetUpstream: string;
      let clearCookies: string[] | undefined;

      if (config.authMode === "single_token") {
        const cookies = parseCookies(req);
        if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
          const isBrowserContext = Boolean(
            req.headers.cookie || req.headers.origin || req.headers["sec-fetch-site"],
          );
          if ((isBrowserContext || cookies[CHAT_CSRF_COOKIE]) && !hasValidCsrfPair(req, cookies)) {
            sendJson(res, 403, { detail: "请求校验失败，请刷新页面后重试" });
            return;
          }
        }
        activeToken = config.userToken;
        targetUpstream = config.upstreamUrl;
      } else {
        const cookies = parseCookies(req);
        const session = openSession(
          cookies[CHAT_SESSION_COOKIE] || "",
          config.sessionSecret,
          SESSION_MAX_AGE_MS,
        );
        if (!session) {
          sendJson(res, 401, { detail: "未连接 PenAI Chat 或会话已过期，请输入访问令牌" });
          return;
        }
        if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
          if (!hasValidCsrfPair(req, cookies)) {
            sendJson(res, 403, { detail: "请求校验失败，请刷新页面后重试" });
            return;
          }
        }
        targetUpstream = session.upstreamUrl || config.upstreamUrl;
        if (!targetUpstream) {
          sendJson(
            res,
            401,
            { detail: "未连接 PenAI Chat 或服务地址未配置，请重新连接" },
            { "set-cookie": buildClearCookies(config) },
          );
          return;
        }
        if (config.allowedUpstreams?.length && !config.allowedUpstreams.includes(targetUpstream)) {
          sendJson(
            res,
            403,
            { detail: "当前会话关联的 PenAI Core 地址已不在允许列表中，请重新连接" },
            { "set-cookie": buildClearCookies(config) },
          );
          return;
        }
        activeToken = session.token;
        clearCookies = buildClearCookies(config);
      }

      await forwardApiRequest(req, res, {
        upstreamUrl: targetUpstream,
        token: activeToken,
        trustedProxies,
        clearAuthCookiesOn401: clearCookies,
      });
      return;
    }

    if (method !== "GET" && method !== "HEAD") {
      sendJson(res, 405, { detail: "Method Not Allowed" });
      return;
    }

    if (!fs.existsSync(staticRoot)) {
      sendJson(res, 404, { detail: "PenAI Chat 前端构建产物不存在" });
      return;
    }

    const candidate = resolveStaticCandidate(staticRoot, pathname);
    if (candidate) {
      serveFile(res, candidate, false);
      return;
    }

    if (!fs.existsSync(indexHtml)) {
      sendJson(res, 404, { detail: "PenAI Chat 前端构建产物不存在" });
      return;
    }
    serveFile(res, indexHtml, true);
  };

  return http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error("[chat-gateway] Unhandled request error:", err);
      if (!res.headersSent) {
        sendJson(res, 500, { detail: "网关内部错误" });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });
}
