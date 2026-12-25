import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import api from "../api/client";
import { apiErrorMessage } from "../api/errors";
import type { User } from "../api/types";
import { toast } from "../ui/toaster";

export type ChatAuthMode = "multi_user" | "single_token";

export interface ChatTokenInfo {
  id: number;
  name: string;
  token_prefix: string;
  expires_at: string | null;
  scopes: string[] | null;
  allowed_project_ids: number[] | null;
}

interface IntrospectResponse {
  protocol_version: string;
  auth_method: string;
  audience: string;
  user: User;
  token: ChatTokenInfo | null;
  capabilities: string[];
  upstream_url?: string | null;
}

interface GatewayStatusResponse {
  auth_mode: ChatAuthMode;
  connected: boolean;
  upstream_configured: boolean;
  upstream_url?: string | null;
}

interface AuthCtx {
  user: User | null;
  authMode: ChatAuthMode;
  upstreamConfigured: boolean;
  upstreamUrl: string | null;
  tokenInfo: ChatTokenInfo | null;
  loading: boolean;
  authError?: string | null;
  retryAuth?: () => Promise<void>;
  connectWithToken: (token: string, upstreamUrl?: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
}

const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<ChatAuthMode>("multi_user");
  const [upstreamConfigured, setUpstreamConfigured] = useState(true);
  const [upstreamUrl, setUpstreamUrl] = useState<string | null>(null);
  const [tokenInfo, setTokenInfo] = useState<ChatTokenInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const probeSession = useCallback(async (isMounted: () => boolean) => {
    setLoading(true);
    setAuthError(null);
    try {
      const { data: status } = await api.get<GatewayStatusResponse>("/chat-auth/status");
      if (!isMounted()) return;
      setAuthMode(status.auth_mode);
      setUpstreamConfigured(status.upstream_configured);
      if (!status.connected) {
        setUser(null);
        setTokenInfo(null);
        setUpstreamUrl(null);
        return;
      }
      setUpstreamUrl(status.upstream_url ?? null);
      const { data } = await api.get<IntrospectResponse>("/api/chat/v1/auth/introspect");
      if (!isMounted()) return;
      window.dispatchEvent(new Event("chat:authenticated"));
      setUser(data.user);
      setTokenInfo(data.token);
    } catch (error) {
      if (!isMounted()) return;
      const status = (error as { response?: { status?: number } })?.response?.status;
      setUser(null);
      setTokenInfo(null);
      if (status === 401 || status === 403) {
        setUpstreamUrl(null);
      } else {
        setAuthError(apiErrorMessage(error, "无法验证工作台连接状态，请检查网关或上游服务是否可用"));
      }
    } finally {
      if (isMounted()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    localStorage.removeItem("penai_token");
    localStorage.removeItem("penai_user");
    const expired = () => {
      setUser((prev) => {
        if (prev) toast.warning("工作台令牌已失效或过期，请重新连接");
        return null;
      });
      setTokenInfo(null);
      setUpstreamUrl(null);
      window.dispatchEvent(new Event("chat:reset"));
    };
    window.addEventListener("auth:expired", expired);
    void probeSession(() => mounted);
    return () => {
      mounted = false;
      window.removeEventListener("auth:expired", expired);
    };
  }, [probeSession]);

  const retryAuth = useCallback(async () => {
    await probeSession(() => true);
  }, [probeSession]);

  const connectWithToken = async (token: string, targetUpstreamUrl?: string) => {
    const trimmedUpstream = targetUpstreamUrl?.trim();
    const payload: { token: string; upstream_url?: string } = {
      token: token.trim(),
    };
    if (trimmedUpstream) {
      payload.upstream_url = trimmedUpstream;
    }
    const { data } = await api.post<IntrospectResponse>("/chat-auth/connect", payload);
    setAuthError(null);
    window.dispatchEvent(new Event("chat:authenticated"));
    setUser(data.user);
    setTokenInfo(data.token);
    setUpstreamUrl(data.upstream_url ?? trimmedUpstream ?? null);
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post("/chat-auth/disconnect");
    } finally {
      setUser(null);
      setTokenInfo(null);
      setUpstreamUrl(null);
      setAuthError(null);
      window.dispatchEvent(new Event("chat:reset"));
    }
  };

  return (
    <Ctx.Provider
      value={{
        user,
        authMode,
        upstreamConfigured,
        upstreamUrl,
        tokenInfo,
        loading,
        authError,
        retryAuth,
        connectWithToken,
        logout,
        setUser,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
