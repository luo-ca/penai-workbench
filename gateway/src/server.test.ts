import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { isAllowedChatApiPath } from "./allowlist.js";
import type { GatewayConfig } from "./config.js";
import { openSession, sealSession } from "./crypto.js";
import { extractClientIp } from "./proxy.js";
import { createGatewayServer, CHAT_CSRF_COOKIE, CHAT_SESSION_COOKIE } from "./server.js";

function extractCookies(setCookieHeaders: string[] | undefined): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const raw of setCookieHeaders || []) {
    const first = raw.split(";")[0];
    const idx = first.indexOf("=");
    if (idx > 0) {
      jar[first.slice(0, idx)] = decodeURIComponent(first.slice(idx + 1));
    }
  }
  return jar;
}

describe("chat gateway allowlist & proxy", () => {
  let upstream: http.Server;
  let upstreamUrl: string;
  let gateway: http.Server;
  let gatewayUrl: string;
  let staticDir: string;
  let receivedHeaders: Record<string, string | string[] | undefined>[] = [];
  let validToken = "pai_chat_test1234_validtoken";

  beforeAll(async () => {
    staticDir = fs.mkdtempSync(path.join(os.tmpdir(), "wb-static-"));
    fs.writeFileSync(path.join(staticDir, "index.html"), "<!doctype html><html><body>WB_INDEX</body></html>");
    fs.mkdirSync(path.join(staticDir, "assets"));
    fs.writeFileSync(path.join(staticDir, "assets", "app.js"), "console.log('wb');");

    upstream = http.createServer((req, res) => {
      receivedHeaders.push({ url: req.url, ...req.headers });
      const auth = req.headers.authorization || "";
      if (req.url === "/api/chat/v1/auth/introspect") {
        if (auth !== `Bearer ${validToken}`) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ detail: "invalid token" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json", "set-cookie": "upstream_leak=1" });
        res.end(JSON.stringify({ user: { id: 2, username: "alice", role: "user" }, audience: "chat" }));
        return;
      }
      if (req.url === "/api/copilot/bootstrap") {
        if (auth !== `Bearer ${validToken}`) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ detail: "revoked" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, user: "alice" }));
        return;
      }
      if (req.url === "/api/copilot/conversations" && req.method === "POST") {
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: 99 }));
        return;
      }
      if (req.url === "/api/copilot/conversations/99/events") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write("event: assistant.delta\ndata: {\"content\":\"hi\"}\n\n");
        setTimeout(() => {
          if (!res.writableEnded) {
            res.write("event: assistant.done\ndata: {}\n\n");
            res.end();
          }
        }, 30);
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ detail: "upstream not found" }));
    });

    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const uAddr = upstream.address() as { port: number };
    upstreamUrl = `http://127.0.0.1:${uAddr.port}`;

    const config: GatewayConfig = {
      host: "127.0.0.1",
      port: 0,
      upstreamUrl,
      authMode: "multi_user",
      userToken: "",
      sessionSecret: "test-secret-key-32-bytes-minimum!!",
      cookieSecure: false,
      staticDir,
    };
    gateway = createGatewayServer(config);
    await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
    const gAddr = gateway.address() as { port: number };
    gatewayUrl = `http://127.0.0.1:${gAddr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => gateway.close(() => resolve()));
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    fs.rmSync(staticDir, { recursive: true, force: true });
  });

  it("blocks admin routes and traversal in allowlist", () => {
    expect(isAllowedChatApiPath("/api/copilot/bootstrap")).toBe(true);
    expect(isAllowedChatApiPath("/api/chat/v1/auth/introspect")).toBe(true);
    expect(isAllowedChatApiPath("/api/tasks/12/logs")).toBe(true);
    expect(isAllowedChatApiPath("/api/security-cases/5/policy")).toBe(true);
    expect(isAllowedChatApiPath("/api/copilot/admin/users")).toBe(false);
    expect(isAllowedChatApiPath("/api/admin/tokens")).toBe(false);
    expect(isAllowedChatApiPath("/api/system/config")).toBe(false);
    expect(isAllowedChatApiPath("/api/dashboard/stats")).toBe(false);
    expect(isAllowedChatApiPath("/api/auth/login")).toBe(false);
    expect(isAllowedChatApiPath("/api/copilot/../admin/users")).toBe(false);
  });

  it("connects with token, seals session cookie, strips upstream cookies, enforces CSRF, and streams SSE", async () => {
    receivedHeaders = [];

    const initialStatus = await fetch(`${gatewayUrl}/chat-auth/status`).then((r) => r.json());
    expect(initialStatus).toEqual({ auth_mode: "multi_user", connected: false, upstream_configured: true });

    const unauth = await fetch(`${gatewayUrl}/api/copilot/bootstrap`);
    expect(unauth.status).toBe(401);

    const badConnect = await fetch(`${gatewayUrl}/chat-auth/connect`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "wrong" }),
    });
    expect(badConnect.status).toBe(401);

    const okConnect = await fetch(`${gatewayUrl}/chat-auth/connect`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: validToken }),
    });
    expect(okConnect.status).toBe(200);
    const connectJson = (await okConnect.json()) as { user: { username: string } };
    expect(connectJson.user.username).toBe("alice");

    const cookies = extractCookies(okConnect.headers.getSetCookie());
    expect(cookies[CHAT_SESSION_COOKIE]).toBeTruthy();
    expect(cookies[CHAT_CSRF_COOKIE]).toBeTruthy();
    // Never forward upstream Set-Cookie or leak token plaintext in cookies
    expect(cookies.upstream_leak).toBeUndefined();
    expect(cookies[CHAT_SESSION_COOKIE]).not.toContain(validToken);

    const cookieHeader = `${CHAT_SESSION_COOKIE}=${encodeURIComponent(cookies[CHAT_SESSION_COOKIE])}; ${CHAT_CSRF_COOKIE}=${encodeURIComponent(cookies[CHAT_CSRF_COOKIE])}`;

    const boot = await fetch(`${gatewayUrl}/api/copilot/bootstrap`, {
      headers: { cookie: cookieHeader },
    });
    expect(boot.status).toBe(200);
    expect(await boot.json()).toEqual({ ok: true, user: "alice" });
    expect(receivedHeaders.at(-1)?.authorization).toBe(`Bearer ${validToken}`);
    expect(receivedHeaders.at(-1)?.cookie).toBeUndefined();

    // Admin path rejected at gateway before hitting upstream
    const adminBlocked = await fetch(`${gatewayUrl}/api/copilot/admin/users`, {
      headers: { cookie: cookieHeader },
    });
    expect(adminBlocked.status).toBe(404);

    // CSRF required for mutating requests
    const missingCsrf = await fetch(`${gatewayUrl}/api/copilot/conversations`, {
      method: "POST",
      headers: { cookie: cookieHeader, "content-type": "application/json" },
      body: "{}",
    });
    expect(missingCsrf.status).toBe(403);

    const withCsrf = await fetch(`${gatewayUrl}/api/copilot/conversations`, {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "x-csrf-token": cookies[CHAT_CSRF_COOKIE],
        "content-type": "application/json",
      },
      body: "{}",
    });
    expect(withCsrf.status).toBe(201);

    // SSE stream forwarding
    const sse = await fetch(`${gatewayUrl}/api/copilot/conversations/99/events`, {
      headers: { cookie: cookieHeader },
    });
    expect(sse.status).toBe(200);
    expect(sse.headers.get("content-type")).toContain("text/event-stream");
    const sseText = await sse.text();
    expect(sseText).toContain("assistant.delta");
    expect(sseText).toContain("assistant.done");

    // 401 from upstream clears local auth cookies
    validToken = "pai_chat_rotated_new";
    const revokedResp = await fetch(`${gatewayUrl}/api/copilot/bootstrap`, {
      headers: { cookie: cookieHeader },
    });
    expect(revokedResp.status).toBe(401);
    const cleared = extractCookies(revokedResp.headers.getSetCookie());
    expect(cleared[CHAT_SESSION_COOKIE]).toBe("");
  });

  it("supports single_token mode and SPA fallback", async () => {
    const singleServer = createGatewayServer({
      host: "127.0.0.1",
      port: 0,
      upstreamUrl,
      authMode: "single_token",
      userToken: validToken,
      sessionSecret: "test-secret-key-32-bytes-minimum!!",
      cookieSecure: false,
      staticDir,
    });
    await new Promise<void>((resolve) => singleServer.listen(0, "127.0.0.1", resolve));
    const addr = singleServer.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;
    try {
      const status = await fetch(`${base}/chat-auth/status`).then((r) => r.json());
      expect(status).toEqual({ auth_mode: "single_token", connected: true, upstream_configured: true });

      const statusResp = await fetch(`${base}/chat-auth/status`);
      const singleCookies = extractCookies(statusResp.headers.getSetCookie());
      expect(singleCookies[CHAT_CSRF_COOKIE]).toBeTruthy();

      const boot = await fetch(`${base}/api/copilot/bootstrap`);
      expect(boot.status).toBe(200);

      // single_token 模式下，浏览器写请求同样强制校验 X-CSRF-Token
      const blockedWrite = await fetch(`${base}/api/copilot/conversations`, {
        method: "POST",
        headers: {
          cookie: `${CHAT_CSRF_COOKIE}=${encodeURIComponent(singleCookies[CHAT_CSRF_COOKIE])}`,
          "content-type": "application/json",
        },
        body: "{}",
      });
      expect(blockedWrite.status).toBe(403);

      const allowedWrite = await fetch(`${base}/api/copilot/conversations`, {
        method: "POST",
        headers: {
          cookie: `${CHAT_CSRF_COOKIE}=${encodeURIComponent(singleCookies[CHAT_CSRF_COOKIE])}`,
          "x-csrf-token": singleCookies[CHAT_CSRF_COOKIE],
          "content-type": "application/json",
        },
        body: "{}",
      });
      expect(allowedWrite.status).toBe(201);

      const spa = await fetch(`${base}/chat/conversations/1`);
      expect(spa.status).toBe(200);
      expect(await spa.text()).toContain("WB_INDEX");
    } finally {
      await new Promise<void>((resolve) => singleServer.close(() => resolve()));
    }
  });

  it("blocks denied nested routes, malformed request lines, cross-origin mutations, invalid content-type, brute-force, expired sessions, and spoofed XFF", async () => {
    // 1) 嵌套敏感路由隔离：屏蔽管理面敏感端点，放行 copilot 子路径
    expect(isAllowedChatApiPath("/api/projects/1/assets")).toBe(false);
    expect(isAllowedChatApiPath("/api/projects/1/asset-intelligence")).toBe(false);
    expect(isAllowedChatApiPath("/api/projects/1/credentials")).toBe(false);
    expect(isAllowedChatApiPath("/api/tasks/1/raw-log")).toBe(false);
    expect(isAllowedChatApiPath("/api/copilot/projects/1/assets")).toBe(true);

    // 2) openSession 过期时间强制校验
    const secret = "test-secret-key-32-bytes-minimum!!";
    const expiredSealed = sealSession(
      { token: validToken, issuedAt: Date.now() - 8 * 24 * 60 * 60 * 1000 },
      secret,
    );
    expect(openSession(expiredSealed, secret)).toBeNull();

    // 3) X-Forwarded-For 受信代理链校验与防伪造
    const untrustedReq = {
      socket: { remoteAddress: "203.0.113.50" },
      headers: { "x-forwarded-for": "1.2.3.4" },
    } as unknown as http.IncomingMessage;
    expect(extractClientIp(untrustedReq, ["127.0.0.1"])).toBe("203.0.113.50");

    const trustedChainReq = {
      socket: { remoteAddress: "127.0.0.1" },
      headers: { "x-forwarded-for": "9.9.9.9, 198.51.100.7, 10.0.0.2" },
    } as unknown as http.IncomingMessage;
    expect(extractClientIp(trustedChainReq, ["127.0.0.1", "10.0.0.0/8"])).toBe("198.51.100.7");

    // 4) 畸形 req.url（//evil.com、反斜杠、绝对 URL）返回 400 且网关保持健康
    const gwUrl = new URL(gatewayUrl);
    const sendRawPath = (rawTarget: string): Promise<number> =>
      new Promise((resolve, reject) => {
        const sock = net.connect(Number(gwUrl.port), "127.0.0.1", () => {
          sock.write(`GET ${rawTarget} HTTP/1.1\r\nHost: 127.0.0.1:${gwUrl.port}\r\nConnection: close\r\n\r\n`);
        });
        let data = "";
        sock.on("data", (chunk) => {
          data += chunk.toString("utf8");
        });
        sock.on("end", () => {
          const match = data.match(/^HTTP\/1\.1\s+(\d+)/);
          resolve(match ? Number(match[1]) : 0);
        });
        sock.on("error", reject);
      });
    expect(await sendRawPath("//evil.com/api/tasks")).toBe(400);
    expect(await sendRawPath("http://evil.com/api/tasks")).toBe(400);
    expect(await sendRawPath("/api/tasks\\..\\admin")).toBe(400);
    expect((await fetch(`${gatewayUrl}/health`)).status).toBe(200);

    // 5) 跨站 Origin 发起写请求被拒绝
    const crossOrigin = await fetch(`${gatewayUrl}/chat-auth/connect`, {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({ token: validToken }),
    });
    expect(crossOrigin.status).toBe(403);

    // 6) /chat-auth/connect 非 JSON 返回 415；/chat-auth/disconnect 缺少 CSRF 返回 403
    const wrongCt = await fetch(`${gatewayUrl}/chat-auth/connect`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ token: validToken }),
    });
    expect(wrongCt.status).toBe(415);

    const conn = await fetch(`${gatewayUrl}/chat-auth/connect`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: validToken }),
    });
    expect(conn.status).toBe(200);
    const connCookies = extractCookies(conn.headers.getSetCookie());
    const cookieHeader = `${CHAT_SESSION_COOKIE}=${encodeURIComponent(connCookies[CHAT_SESSION_COOKIE])}; ${CHAT_CSRF_COOKIE}=${encodeURIComponent(connCookies[CHAT_CSRF_COOKIE])}`;

    const badNested = await fetch(`${gatewayUrl}/api/projects/1/assets`, {
      headers: { cookie: cookieHeader },
    });
    expect(badNested.status).toBe(404);

    const badDisconnect = await fetch(`${gatewayUrl}/chat-auth/disconnect`, {
      method: "POST",
      headers: { cookie: cookieHeader },
    });
    expect(badDisconnect.status).toBe(403);

    // 7) 连续失败 20 次触发 429 IP 限流
    for (let i = 0; i < 20; i += 1) {
      const bad = await fetch(`${gatewayUrl}/chat-auth/connect`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "pai_chat_bad_token" }),
      });
      expect(bad.status).toBe(401);
    }
    const throttled = await fetch(`${gatewayUrl}/chat-auth/connect`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: validToken }),
    });
    expect(throttled.status).toBe(429);
  });

  it("supports dynamic upstream_url per session, validates input, and enforces allowedUpstreams", async () => {
    const secondToken = "pai_chat_second_core_token";
    const upstream2 = http.createServer((req, res) => {
      const auth = req.headers.authorization || "";
      if (req.url === "/api/chat/v1/auth/introspect") {
        if (auth !== `Bearer ${secondToken}`) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ detail: "invalid token on upstream2" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ user: { id: 9, username: "bob", role: "user" }, audience: "chat" }));
        return;
      }
      if (req.url === "/api/copilot/bootstrap") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, user: "bob", core: "upstream2" }));
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ detail: "not found" }));
    });
    await new Promise<void>((resolve) => upstream2.listen(0, "127.0.0.1", resolve));
    const u2Addr = upstream2.address() as { port: number };
    const upstream2Url = `http://127.0.0.1:${u2Addr.port}`;

    const dynamicGateway = createGatewayServer({
      host: "127.0.0.1",
      port: 0,
      upstreamUrl: "",
      authMode: "multi_user",
      userToken: "",
      sessionSecret: "test-secret-key-32-bytes-minimum!!",
      cookieSecure: false,
      staticDir,
    });
    await new Promise<void>((resolve) => dynamicGateway.listen(0, "127.0.0.1", resolve));
    const dAddr = dynamicGateway.address() as { port: number };
    const dynamicBase = `http://127.0.0.1:${dAddr.port}`;

    const restrictedGateway = createGatewayServer({
      host: "127.0.0.1",
      port: 0,
      upstreamUrl,
      allowedUpstreams: [upstreamUrl],
      authMode: "multi_user",
      userToken: "",
      sessionSecret: "test-secret-key-32-bytes-minimum!!",
      cookieSecure: false,
      staticDir,
    });
    await new Promise<void>((resolve) => restrictedGateway.listen(0, "127.0.0.1", resolve));
    const rAddr = restrictedGateway.address() as { port: number };
    const restrictedBase = `http://127.0.0.1:${rAddr.port}`;

    try {
      // Unauthenticated status must never expose upstream_url
      const unauthStatus = await fetch(`${dynamicBase}/chat-auth/status`).then((r) => r.json());
      expect(unauthStatus).toEqual({
        auth_mode: "multi_user",
        connected: false,
        upstream_configured: false,
      });

      const restrictedStatus = await fetch(`${restrictedBase}/chat-auth/status`).then((r) => r.json());
      expect(restrictedStatus).toEqual({
        auth_mode: "multi_user",
        connected: false,
        upstream_configured: true,
      });

      // Missing upstream_url when gateway has no default returns 422
      const missingUpstream = await fetch(`${dynamicBase}/chat-auth/connect`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: secondToken }),
      });
      expect(missingUpstream.status).toBe(422);

      // Invalid upstream_url formats return 422
      for (const badUrl of [
        `${upstream2Url}/api`,
        "http://user:pass@127.0.0.1:8000",
        "ftp://127.0.0.1:8000",
        "not-a-url",
      ]) {
        const invalidRes = await fetch(`${dynamicBase}/chat-auth/connect`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: secondToken, upstream_url: badUrl }),
        });
        expect(invalidRes.status).toBe(422);
      }

      // Connect to upstream2 dynamically (trailing slash normalized)
      const okDynamic = await fetch(`${dynamicBase}/chat-auth/connect`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: secondToken, upstream_url: `${upstream2Url}/` }),
      });
      expect(okDynamic.status).toBe(200);
      const okJson = (await okDynamic.json()) as { user: { username: string }; upstream_url: string };
      expect(okJson.user.username).toBe("bob");
      expect(okJson.upstream_url).toBe(upstream2Url);

      const cookies = extractCookies(okDynamic.headers.getSetCookie());
      const cookieHeader = `${CHAT_SESSION_COOKIE}=${encodeURIComponent(cookies[CHAT_SESSION_COOKIE])}; ${CHAT_CSRF_COOKIE}=${encodeURIComponent(cookies[CHAT_CSRF_COOKIE])}`;

      const authedStatus = await fetch(`${dynamicBase}/chat-auth/status`, {
        headers: { cookie: cookieHeader },
      }).then((r) => r.json());
      expect(authedStatus).toEqual({
        auth_mode: "multi_user",
        connected: true,
        upstream_configured: false,
        upstream_url: upstream2Url,
      });

      const boot = await fetch(`${dynamicBase}/api/copilot/bootstrap`, {
        headers: { cookie: cookieHeader },
      });
      expect(boot.status).toBe(200);
      expect(await boot.json()).toEqual({ ok: true, user: "bob", core: "upstream2" });

      // Enforce allowedUpstreams allowlist
      const denied = await fetch(`${restrictedBase}/chat-auth/connect`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: secondToken, upstream_url: upstream2Url }),
      });
      expect(denied.status).toBe(403);

      const allowed = await fetch(`${restrictedBase}/chat-auth/connect`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: validToken, upstream_url: upstreamUrl }),
      });
      expect(allowed.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => restrictedGateway.close(() => resolve()));
      await new Promise<void>((resolve) => dynamicGateway.close(() => resolve()));
      await new Promise<void>((resolve) => upstream2.close(() => resolve()));
    }
  });
});
