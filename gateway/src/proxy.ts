import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { IncomingMessage, ServerResponse } from "node:http";

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "cookie",
  "authorization",
  "x-csrf-token",
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "set-cookie",
]);

export interface ProxyOptions {
  upstreamUrl: string;
  token: string;
  trustedProxies?: string[];
  clearAuthCookiesOn401?: string[];
  onUnauthorized?: () => void;
}

function normalizeIp(raw: string): string {
  return raw.trim().replace(/^::ffff:/i, "");
}

function ipToBigInt(ip: string): { version: 4 | 6; value: bigint } | null {
  const cleaned = normalizeIp(ip);
  const ver = net.isIP(cleaned);
  if (ver === 4) {
    const parts = cleaned.split(".").map((n) => Number(n));
    let val = 0n;
    for (const part of parts) {
      val = (val << 8n) | BigInt(part);
    }
    return { version: 4, value: val };
  }
  if (ver === 6) {
    const [head, tail] = cleaned.split("::");
    const headParts = head ? head.split(":") : [];
    const tailParts = tail !== undefined ? tail.split(":").filter(Boolean) : [];
    const missing = 8 - (headParts.length + tailParts.length);
    if (missing < 0) return null;
    const full = [
      ...headParts,
      ...Array.from({ length: tail !== undefined ? missing : 0 }, () => "0"),
      ...tailParts,
    ];
    if (full.length !== 8) return null;
    let val = 0n;
    for (const part of full) {
      val = (val << 16n) | BigInt(parseInt(part || "0", 16));
    }
    return { version: 6, value: val };
  }
  return null;
}

export function isTrustedProxy(ip: string, trustedProxies: string[] = []): boolean {
  if (!ip || trustedProxies.length === 0) return false;
  const parsedIp = ipToBigInt(ip);
  if (!parsedIp) return false;

  for (const entry of trustedProxies) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (trimmed.includes("/")) {
      const [netStr, prefixStr] = trimmed.split("/", 2);
      const parsedNet = ipToBigInt(netStr);
      const prefix = Number(prefixStr);
      if (!parsedNet || parsedNet.version !== parsedIp.version || !Number.isInteger(prefix)) {
        continue;
      }
      const maxBits = parsedIp.version === 4 ? 32 : 128;
      if (prefix < 0 || prefix > maxBits) continue;
      if (prefix === 0) return true;
      const shift = BigInt(maxBits - prefix);
      if ((parsedIp.value >> shift) === (parsedNet.value >> shift)) {
        return true;
      }
    } else {
      const parsedEntry = ipToBigInt(trimmed);
      if (parsedEntry && parsedEntry.version === parsedIp.version && parsedEntry.value === parsedIp.value) {
        return true;
      }
    }
  }
  return false;
}

export function extractClientIp(req: IncomingMessage, trustedProxies: string[] = []): string {
  const remote = normalizeIp(req.socket?.remoteAddress || "");
  if (!remote || trustedProxies.length === 0 || !isTrustedProxy(remote, trustedProxies)) {
    return remote;
  }
  const xff = req.headers["x-forwarded-for"];
  const rawXff = Array.isArray(xff) ? xff[0] : xff;
  if (rawXff && rawXff.trim()) {
    const hops = rawXff
      .split(",")
      .map((item) => normalizeIp(item))
      .filter(Boolean);
    for (let i = hops.length - 1; i >= 0; i -= 1) {
      if (!isTrustedProxy(hops[i], trustedProxies)) {
        return hops[i];
      }
    }
    if (hops.length > 0) {
      return hops[0];
    }
  }
  return remote;
}

export function forwardApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: ProxyOptions,
): Promise<void> {
  return new Promise((resolve) => {
    const expectedUpstream = new URL(options.upstreamUrl);
    const rawUrl = req.url || "/";
    let target: URL;
    try {
      const parsedLocal = new URL(rawUrl, "http://localhost");
      target = new URL(`${parsedLocal.pathname}${parsedLocal.search}`, expectedUpstream);
    } catch {
      res.writeHead(400, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ detail: "Invalid request URL" }));
      resolve();
      return;
    }
    if (target.origin !== expectedUpstream.origin) {
      res.writeHead(400, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ detail: "Invalid upstream target" }));
      resolve();
      return;
    }

    const isHttps = target.protocol === "https:";
    const transport = isHttps ? https : http;

    const headers: Record<string, string | string[]> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) continue;
      headers[key] = value;
    }

    headers["authorization"] = `Bearer ${options.token}`;
    const clientIp = extractClientIp(req, options.trustedProxies || []);
    if (clientIp) {
      headers["x-forwarded-for"] = clientIp;
      headers["x-real-ip"] = clientIp;
    } else {
      delete headers["x-forwarded-for"];
      delete headers["x-real-ip"];
    }

    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const upstreamReq = transport.request(
      target,
      {
        method: req.method || "GET",
        headers,
      },
      (upstreamRes) => {
        const statusCode = upstreamRes.statusCode || 502;
        const responseHeaders: Record<string, string | string[]> = {};

        for (const [key, value] of Object.entries(upstreamRes.headers)) {
          if (value === undefined) continue;
          if (HOP_BY_HOP_RESPONSE_HEADERS.has(key.toLowerCase())) continue;
          responseHeaders[key] = value;
        }

        const contentType = String(upstreamRes.headers["content-type"] || "").toLowerCase();
        const isSse = contentType.includes("text/event-stream");
        if (isSse) {
          responseHeaders["cache-control"] = "no-store";
          responseHeaders["x-accel-buffering"] = "no";
        }

        if (statusCode === 401 && options.clearAuthCookiesOn401?.length) {
          responseHeaders["set-cookie"] = options.clearAuthCookiesOn401;
          options.onUnauthorized?.();
        }

        res.writeHead(statusCode, responseHeaders);
        if (isSse && typeof res.flushHeaders === "function") {
          res.flushHeaders();
        }

        upstreamRes.on("data", (chunk) => {
          if (!res.writableEnded) {
            res.write(chunk);
          }
        });
        upstreamRes.on("end", () => {
          if (!res.writableEnded) {
            res.end();
          }
          done();
        });
        upstreamRes.on("error", () => {
          if (!res.writableEnded) {
            res.end();
          }
          done();
        });
      },
    );

    upstreamReq.on("error", (err) => {
      console.error("[chat-gateway] Upstream request failed:", err.message);
      if (!res.headersSent) {
        res.writeHead(502, {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        res.end(
          JSON.stringify({
            detail: "无法连接到上游 PenAI 核心服务",
          }),
        );
      } else if (!res.writableEnded) {
        res.end();
      }
      done();
    });

    res.on("close", () => {
      if (!res.writableFinished) {
        upstreamReq.destroy();
      }
      done();
    });

    req.pipe(upstreamReq);
  });
}
