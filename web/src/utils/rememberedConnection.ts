const REMEMBERED_CONNECTION_KEY = "penai_chat_remembered_connection";

export interface RememberedConnection {
  upstreamUrl: string;
  token: string;
}

export function normalizeUpstreamUrlInput(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

export function validateUpstreamUrlInput(raw: string, required: boolean): string | null {
  const normalized = normalizeUpstreamUrlInput(raw);
  if (!normalized) {
    return required ? "请输入 PenAI Core 服务地址" : null;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return "请输入有效的服务地址，例如 https://core.example.com:8000";
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "PenAI Core 地址仅支持 http:// 或 https:// 协议";
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return "PenAI Core 地址不能包含账号密码、查询参数或哈希片段";
  }
  if (parsed.pathname && parsed.pathname !== "/") {
    return "请输入 PenAI Core 服务根地址（不要包含接口路径）";
  }
  return null;
}

export function loadRememberedConnection(): RememberedConnection | null {
  try {
    const raw = localStorage.getItem(REMEMBERED_CONNECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedConnection>;
    if (typeof parsed.token !== "string" || typeof parsed.upstreamUrl !== "string") {
      return null;
    }
    const token = parsed.token.trim();
    const upstreamUrl = normalizeUpstreamUrlInput(parsed.upstreamUrl);
    if (!token && !upstreamUrl) return null;
    return { upstreamUrl, token };
  } catch {
    return null;
  }
}

export function saveRememberedConnection(data: RememberedConnection): void {
  try {
    const payload: RememberedConnection = {
      upstreamUrl: normalizeUpstreamUrlInput(data.upstreamUrl),
      token: data.token.trim(),
    };
    localStorage.setItem(REMEMBERED_CONNECTION_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function clearRememberedConnection(): void {
  try {
    localStorage.removeItem(REMEMBERED_CONNECTION_KEY);
  } catch {
    // ignore
  }
}
