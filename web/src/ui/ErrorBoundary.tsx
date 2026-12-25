import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RotateCw } from "lucide-react";
import { Button } from "./Button";

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** 传入如 location.pathname 的 key，路由变化时自动重置错误边界 */
  resetKey?: string | number;
  homeHref?: string;
  homeLabel?: string;
  compact?: boolean;
}

interface ErrorBoundaryState {
  error: Error | null;
}

function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  const msg = `${error.name} ${error.message}`;
  return (
    msg.includes("ChunkLoadError") ||
    msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Importing a module script failed") ||
    msg.includes("error loading dynamically imported module")
  );
}

const IS_DEV = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (IS_DEV) {
      console.error("[ErrorBoundary]", error, info.componentStack);
    }
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const chunkError = isChunkLoadError(error);
    const homeHref = this.props.homeHref ?? "/chat";
    const homeLabel = this.props.homeLabel ?? "返回首页";

    return (
      <div
        role="alert"
        className={
          this.props.compact
            ? "mx-auto my-8 flex max-w-lg flex-col items-center rounded-lg border border-line bg-surface p-6 text-center shadow-card"
            : "flex min-h-[60vh] w-full flex-col items-center justify-center px-6 py-12 text-center"
        }
      >
        <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-danger/10 text-danger">
          <AlertTriangle className="size-5" />
        </div>
        <h2 className="text-base font-semibold text-ink">
          {chunkError ? "页面资源已更新，需要刷新加载" : "页面渲染出现异常"}
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-3">
          {chunkError
            ? "系统可能刚刚完成了版本更新，当前缓存的脚本版本已失效。请点击刷新以加载最新资源。"
            : error.message || "发生了意外的前端错误，你可以重试当前视图或返回首页。"}
        </p>
        {IS_DEV && error.stack && (
          <pre className="mt-4 max-h-40 w-full max-w-xl overflow-auto rounded-sm border border-line bg-log p-3 text-left font-mono text-[11px] text-ink-2">
            {error.stack}
          </pre>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {chunkError ? (
            <Button variant="primary" onClick={() => window.location.reload()}>
              <RotateCw className="size-3.5" />
              立即刷新页面
            </Button>
          ) : (
            <Button variant="primary" onClick={this.reset}>
              <RotateCw className="size-3.5" />
              重试当前页面
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              this.reset();
              window.location.assign(homeHref);
            }}
          >
            <Home className="size-3.5" />
            {homeLabel}
          </Button>
        </div>
      </div>
    );
  }
}
