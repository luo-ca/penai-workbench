import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { apiErrorMessage, isCanceledError } from "../api/errors";
import { toast } from "./toaster";

// 全站统一轮询节奏(毫秒):执行中细节 2.5s / 列表 5s / 低频 15s。
// react-query 默认在页面隐藏时暂停 refetchInterval,无需各页自己判断 visibility。
export const LIVE = {
  fast: 2_500,
  normal: 5_000,
  slow: 15_000,
} as const;

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  if (isCanceledError(error)) return false;
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status && [400, 401, 403, 404, 422].includes(status)) return false;
  return true;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: shouldRetryQuery,
            staleTime: 5_000,
            refetchIntervalInBackground: false,
          },
        },
        mutationCache: new MutationCache({
          onError: (error, _variables, _context, mutation) => {
            if (isCanceledError(error)) return;
            // 若调用方未在 mutation 或 useMutation 上注册 onError，由全局兜底上报
            if (!mutation.options.onError) {
              toast.error(apiErrorMessage(error, "操作失败"));
            }
          },
        }),
      }),
  );
  useEffect(() => {
    const reset = () => client.clear();
    window.addEventListener("chat:reset", reset);
    window.addEventListener("chat:authenticated", reset);
    return () => {
      window.removeEventListener("chat:reset", reset);
      window.removeEventListener("chat:authenticated", reset);
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
