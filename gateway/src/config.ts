import crypto from "node:crypto";
import path from "node:path";

export type ChatAuthMode = "multi_user" | "single_token";

export interface GatewayConfig {
  host: string;
  port: number;
  upstreamUrl: string;
  allowedUpstreams?: string[];
  authMode: ChatAuthMode;
  userToken: string;
  sessionSecret: string;
  cookieSecure: boolean;
  staticDir: string;
  trustedProxies?: string[];
}

export function normalizeUpstreamUrl(raw: string, fieldName = "PENAI_UPSTREAM_URL"): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error(`${fieldName} is required`);
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${fieldName} must use http or https protocol`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`${fieldName} must not contain credentials, query, or hash`);
  }
  if (parsed.pathname && parsed.pathname !== "/") {
    throw new Error(`${fieldName} must be an origin without path`);
  }
  return parsed.origin;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const host = (env.CHAT_HOST || "0.0.0.0").trim();
  const port = Number(env.CHAT_PORT || "3000");
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid CHAT_PORT: ${env.CHAT_PORT}`);
  }

  const rawMode = (env.CHAT_AUTH_MODE || "multi_user").trim();
  if (rawMode !== "multi_user" && rawMode !== "single_token") {
    throw new Error(`CHAT_AUTH_MODE must be 'multi_user' or 'single_token', got: ${rawMode}`);
  }
  const authMode: ChatAuthMode = rawMode;

  const rawUpstream = (env.PENAI_UPSTREAM_URL ?? "").trim();
  const upstreamUrl =
    authMode === "single_token"
      ? normalizeUpstreamUrl(rawUpstream || "http://127.0.0.1:8000")
      : rawUpstream
        ? normalizeUpstreamUrl(rawUpstream)
        : "";

  const allowedUpstreams = String(env.CHAT_ALLOWED_UPSTREAMS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => normalizeUpstreamUrl(item, "CHAT_ALLOWED_UPSTREAMS"));

  const userToken = (env.PENAI_USER_TOKEN || "").trim();
  if (authMode === "single_token" && !userToken) {
    throw new Error("PENAI_USER_TOKEN is required when CHAT_AUTH_MODE=single_token");
  }

  let sessionSecret = (env.CHAT_SESSION_SECRET || "").trim();
  if (!sessionSecret) {
    sessionSecret = crypto.randomBytes(32).toString("hex");
    console.warn(
      "[chat-gateway] CHAT_SESSION_SECRET is not set; generated an ephemeral secret (sessions will reset on restart).",
    );
  }

  const cookieSecureEnv = (env.CHAT_COOKIE_SECURE || "").trim().toLowerCase();
  const cookieSecure =
    cookieSecureEnv === "true"
      ? true
      : cookieSecureEnv === "false"
        ? false
        : false;

  const staticDir = path.resolve(
    env.CHAT_STATIC_DIR || path.resolve(import.meta.dirname, "../public"),
  );

  const trustedProxies = String(env.CHAT_TRUSTED_PROXIES || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  if (!cookieSecure && !["127.0.0.1", "localhost", "::1"].includes(host)) {
    console.warn(
      "[chat-gateway] CHAT_COOKIE_SECURE=false on a non-loopback host; enable HTTPS and set CHAT_COOKIE_SECURE=true in production.",
    );
  }

  return {
    host,
    port,
    upstreamUrl,
    allowedUpstreams,
    authMode,
    userToken,
    sessionSecret,
    cookieSecure,
    staticDir,
    trustedProxies,
  };
}
