/**
 * Strict PenAI Chat API path allowlist.
 *
 * Only routes required by the standalone PenAI Chat protocol are forwarded to upstream.
 * All admin-only / platform-management / authentication routes are rejected at the gateway layer.
 */

const DENIED_PREFIXES = [
  "/api/admin",
  "/api/copilot/admin",
  "/api/system",
  "/api/proxy-pool",
  "/api/dashboard",
  "/api/metrics",
  "/api/im/settings",
  "/api/auth",
  "/api/operation-approvals/settings",
  "/api/bounty-programs",
  "/api/pentest-engagements",
  "/api/execution-runs",
  "/api/assets",
  "/api/asset-intelligence",
  "/api/experiments",
  "/api/credentials",
  "/api/report-exports",
  "/api/runtime-capabilities",
  "/api/nday",
  "/api/vuln-watches",
];

const ALLOWED_PREFIXES = [
  "/api/chat/v1",
  "/api/copilot",
  "/api/operation-approvals",
  "/api/interventions",
  "/api/skills",
  "/api/mcp",
  "/api/tasks",
  "/api/projects",
  "/api/vulnerabilities",
  "/api/security-cases",
  "/api/attack-graph",
  "/api/im",
  "/api/src-operations",
];

const DENIED_PATTERNS = [
  /^\/api\/projects\/[^/]+\/(?:assets|asset-intelligence|credentials)(?:\/|$)/,
  /^\/api\/tasks\/[^/]+\/raw-log(?:\/|$)/,
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isAllowedChatApiPath(rawPathname: string): boolean {
  let pathname: string;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    return false;
  }
  if (!pathname.startsWith("/api/")) return false;
  // Reject path-traversal attempts before forwarding.
  if (pathname.includes("..") || pathname.includes("\\")) return false;
  const normalized = pathname.replace(/\/+/g, "/");

  for (const denied of DENIED_PREFIXES) {
    if (matchesPrefix(normalized, denied)) {
      return false;
    }
  }
  for (const pattern of DENIED_PATTERNS) {
    if (pattern.test(normalized)) {
      return false;
    }
  }
  for (const allowed of ALLOWED_PREFIXES) {
    if (matchesPrefix(normalized, allowed)) {
      return true;
    }
  }
  return false;
}
