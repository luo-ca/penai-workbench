import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Server,
  Shield,
  Sun,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { APP_ROUTES, PLATFORM_NAME } from "../product";
import { apiErrorMessage } from "../api/errors";
import { resolveSafeReturnTo } from "../utils/authRedirect";
import {
  clearRememberedConnection,
  loadRememberedConnection,
  normalizeUpstreamUrlInput,
  saveRememberedConnection,
  validateUpstreamUrlInput,
} from "../utils/rememberedConnection";
import { Button, Checkbox, Field, Input, Spinner } from "../ui";
import { useTheme } from "../ui/theme";
import "../chat.css";

interface ConnectForm {
  upstreamUrl: string;
  token: string;
}

function useSafeTheme() {
  try {
    return useTheme();
  } catch {
    return {
      theme: "dark" as const,
      effective: "dark" as const,
      accent: "indigo" as const,
      setTheme: () => {},
      setAccent: () => {},
    };
  }
}

function ChatTopologyGraphic() {
  return (
    <svg
      viewBox="0 0 420 144"
      fill="none"
      aria-hidden="true"
      className="w-full max-w-[400px] h-auto"
    >
      {/* 基准刻度线 */}
      <line x1="0" y1="72" x2="420" y2="72" stroke="var(--border)" strokeWidth="1" strokeDasharray="3 4" />
      <line x1="72" y1="14" x2="72" y2="130" stroke="var(--border)" strokeWidth="1" />
      <line x1="210" y1="14" x2="210" y2="130" stroke="var(--border)" strokeWidth="1" />
      <line x1="348" y1="14" x2="348" y2="130" stroke="var(--border)" strokeWidth="1" />

      {/* 攻击路径 / 协同拓扑连线 */}
      <path
        d="M44 72 H124 C146 72 152 38 176 38 H244 C268 38 274 72 296 72 H376"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      <path
        d="M124 72 C146 72 152 106 176 106 H244 C268 106 274 72 296 72"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      <path
        d="M44 72 H124 C146 72 152 38 176 38 H244"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeOpacity="0.85"
      />

      {/* 入口节点：工作台 */}
      <rect
        x="24"
        y="56"
        width="32"
        height="32"
        rx="8"
        fill="var(--bg-surface)"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      <circle cx="40" cy="72" r="4" fill="var(--accent)" />

      {/* 上层支路节点：意图与推理 */}
      <rect
        x="176"
        y="24"
        width="68"
        height="28"
        rx="7"
        fill="var(--bg-surface)"
        stroke="var(--accent)"
        strokeOpacity="0.5"
        strokeWidth="1.25"
      />
      <circle cx="190" cy="38" r="3" fill="var(--accent)" />
      <line x1="200" y1="38" x2="230" y2="38" stroke="var(--border-strong)" strokeWidth="1.5" strokeLinecap="round" />

      {/* 下层支路节点：流量与沙箱 */}
      <rect
        x="176"
        y="92"
        width="68"
        height="28"
        rx="7"
        fill="var(--bg-surface)"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      <circle cx="190" cy="106" r="3" fill="var(--text-3)" />
      <line x1="200" y1="106" x2="230" y2="106" stroke="var(--border-strong)" strokeWidth="1.5" strokeLinecap="round" />

      {/* 终点节点：Core 核验闭环 */}
      <rect
        x="364"
        y="56"
        width="32"
        height="32"
        rx="8"
        fill="var(--bg-surface)"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      <circle cx="380" cy="72" r="6" fill="var(--accent-soft)" />
      <circle cx="380" cy="72" r="2.75" fill="var(--ok)" />

      {/* 微小坐标标点 */}
      <circle cx="124" cy="72" r="2.5" fill="var(--accent)" />
      <circle cx="296" cy="72" r="2.5" fill="var(--border-strong)" />
    </svg>
  );
}

export default function Connect() {
  const { user: currentUser, authMode, upstreamConfigured, connectWithToken } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const { effective, setTheme } = useSafeTheme();
  const isDark = effective === "dark";

  const initialRemembered = useMemo(() => loadRememberedConnection(), []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [remember, setRemember] = useState(() => Boolean(initialRemembered));
  const [hasRemembered, setHasRemembered] = useState(() => Boolean(initialRemembered));

  const {
    register,
    handleSubmit,
    formState,
    setError: setFieldError,
    clearErrors,
    reset,
  } = useForm<ConnectForm>({
    defaultValues: {
      upstreamUrl: initialRemembered?.upstreamUrl ?? "",
      token: initialRemembered?.token ?? "",
    },
  });

  useEffect(() => {
    if (!currentUser) return;
    const requested = resolveSafeReturnTo(params.get("returnTo"));
    const target = requested
      ? requested + (!requested.includes("#") ? location.hash : "")
      : APP_ROUTES.chat;
    nav(target, { replace: true });
  }, [currentUser, location.hash, nav, params]);

  const handleClearRemembered = () => {
    clearRememberedConnection();
    setHasRemembered(false);
    setRemember(false);
    reset({ upstreamUrl: "", token: "" });
    clearErrors();
    setError("");
  };

  const submit = handleSubmit(async (values) => {
    setError("");
    clearErrors();

    const upstreamError = validateUpstreamUrlInput(values.upstreamUrl, !upstreamConfigured);
    if (upstreamError) {
      setFieldError("upstreamUrl", { type: "manual", message: upstreamError });
    }
    const trimmedToken = values.token.trim();
    if (!trimmedToken) {
      setFieldError("token", { type: "manual", message: "请输入访问令牌" });
    }
    if (upstreamError || !trimmedToken) {
      return;
    }

    const normalizedUpstream = normalizeUpstreamUrlInput(values.upstreamUrl);

    setBusy(true);
    try {
      await connectWithToken(trimmedToken, normalizedUpstream || undefined);
      if (remember) {
        saveRememberedConnection({
          upstreamUrl: normalizedUpstream,
          token: trimmedToken,
        });
        setHasRemembered(true);
      } else {
        clearRememberedConnection();
        setHasRemembered(false);
      }
      const destination = resolveSafeReturnTo(params.get("returnTo"));
      nav(
        destination
          ? destination + (!destination.includes("#") ? location.hash : "")
          : APP_ROUTES.chat,
      );
    } catch (e) {
      setError(apiErrorMessage(e, "连接失败，请核对服务地址与工作台令牌是否有效"));
    } finally {
      setBusy(false);
    }
  });

  return (
    <div className="min-h-dvh w-full flex flex-col lg:flex-row bg-canvas text-ink transition-colors duration-200">
      {/* 左侧精密视觉舞台 */}
      <aside className="hidden lg:flex lg:w-[52%] xl:w-[54%] flex-col justify-between p-12 xl:p-16 border-r border-line auth-stage-bg relative overflow-hidden">
        <Link
          to={APP_ROUTES.chat}
          className="inline-flex items-center gap-3 w-fit text-ink no-underline group"
        >
          <span className="size-9 rounded-[10px] bg-accent-soft text-accent border border-accent/20 grid place-items-center font-semibold text-lg transition-colors">
            P
          </span>
          <span className="flex flex-col">
            <span className="text-[17px] font-semibold tracking-tight text-ink leading-none">
              PenAI
            </span>
            <span className="text-[11px] text-ink-3 mt-1 leading-none">
              {PLATFORM_NAME}
            </span>
          </span>
        </Link>

        <div className="my-auto py-10 max-w-lg space-y-8">
          <ChatTopologyGraphic />

          <div className="space-y-3">
            <h2 className="text-[28px] xl:text-[32px] font-semibold tracking-tight text-ink leading-[1.25]">
              面向实战的 AI 自动化渗透测试对话端
            </h2>
            <p className="text-sm text-ink-2 leading-relaxed">
              以自然语言驱动多 Agent 协同侦察、漏洞挖掘与因果攻击链推演，全量留存受管网络流量与确定性验证证据，随时随地通过桌面与主流 IM 掌控任务进度并一键交付专业报告。
            </p>
          </div>
        </div>

        <div className="border-t border-line pt-6 grid grid-cols-2 gap-x-8 gap-y-5">
          <div className="space-y-1.5">
            <h3 className="text-[13px] font-medium text-ink">自然语言编排与多 Agent 协同</h3>
            <p className="text-xs text-ink-3 leading-relaxed">
              通过 Copilot 对话下发任务、实时注入人工指令，端到端追踪因果攻击路径与决策回放。
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-[13px] font-medium text-ink">确定性验证与全量流量审计</h3>
            <p className="text-xs text-ink-3 leading-relaxed">
              独立执行器复现证明安全影响，拒绝 AI 幻觉；受管留存全部 HTTP/TCP 报文与证据快照。
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-[13px] font-medium text-ink">实战 Skill 库与 MCP 工具生态</h3>
            <p className="text-xs text-ink-3 leading-relaxed">
              沉淀与 AI 生成可复用渗透 Skill，接入内置浏览器与自定义 MCP 服务扩展实战能力。
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-[13px] font-medium text-ink">全渠道 IM 协同与专业报告交付</h3>
            <p className="text-xs text-ink-3 leading-relaxed">
              联动企微、微信、飞书、QQ、钉钉随时追问与审批高危操作，一键生成多格式渗透评估报告。
            </p>
          </div>
        </div>
      </aside>

      {/* 右侧纯粹认证面 */}
      <main className="flex-1 flex flex-col justify-between bg-surface px-6 py-6 sm:px-12 sm:py-8 lg:px-14 xl:px-20">
        <header className="flex items-center justify-between lg:justify-end">
          <Link
            to={APP_ROUTES.chat}
            className="lg:hidden inline-flex items-center gap-2.5 text-ink no-underline"
          >
            <span className="size-8 rounded-lg bg-accent-soft text-accent border border-accent/20 grid place-items-center font-semibold text-base">
              P
            </span>
            <span className="text-base font-semibold tracking-tight text-ink">PenAI</span>
          </Link>

          <button
            type="button"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className="size-9 rounded-lg bg-elevated border border-line text-ink-2 hover:text-ink hover:bg-hover flex items-center justify-center transition-colors cursor-pointer"
            aria-label={isDark ? "切换为浅色模式" : "切换为深色模式"}
            title={isDark ? "切换为浅色模式" : "切换为深色模式"}
          >
            {isDark ? <Sun className="size-4 text-amber-400" /> : <Moon className="size-4 text-slate-700" />}
          </button>
        </header>

        <section className="w-full max-w-[388px] mx-auto my-auto py-8">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-ink">
              连接 PenAI Chat
            </h1>
            <p className="text-xs sm:text-[13px] text-ink-2 leading-relaxed">
              {authMode === "single_token"
                ? "当前为单令牌固定连接模式，请检查 PenAI Chat 配置。"
                : "输入 PenAI Core 服务地址与访问令牌以建立连接。"}
            </p>
          </div>

          <form
            className="mt-7 flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Field
              label="PenAI Core 地址"
              htmlFor="chat-upstream-input"
              required={!upstreamConfigured}
              hint={upstreamConfigured ? "留空将使用网关预置的默认服务地址" : undefined}
              error={formState.errors.upstreamUrl?.message}
            >
              <div className="relative flex items-center">
                <Server className="absolute left-3.5 size-4 text-ink-3 pointer-events-none" />
                <Input
                  id="chat-upstream-input"
                  type="url"
                  autoComplete="url"
                  autoFocus={!upstreamConfigured && !initialRemembered?.upstreamUrl}
                  placeholder="https://core.example.com:8000"
                  {...register("upstreamUrl")}
                  invalid={!!formState.errors.upstreamUrl}
                  className="h-11 pl-10 pr-3 rounded-lg bg-elevated border-line-strong font-mono text-[13px] focus:border-accent"
                />
              </div>
            </Field>

            <Field
              label="访问令牌"
              htmlFor="chat-token-input"
              required
              error={formState.errors.token?.message}
            >
              <div className="relative flex items-center">
                <KeyRound className="absolute left-3.5 size-4 text-ink-3 pointer-events-none" />
                <Input
                  id="chat-token-input"
                  type={showToken ? "text" : "password"}
                  autoComplete="off"
                  autoFocus={upstreamConfigured && !initialRemembered?.token}
                  placeholder="pai_chat_..."
                  {...register("token")}
                  invalid={!!formState.errors.token}
                  className="h-11 pl-10 pr-10 rounded-lg bg-elevated border-line-strong font-mono text-[13px] focus:border-accent"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showToken ? "隐藏令牌" : "显示令牌"}
                  onClick={() => setShowToken((prev) => !prev)}
                  className="absolute right-3 p-1 text-ink-3 hover:text-ink transition-colors cursor-pointer"
                >
                  {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>

            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="chat-remember-checkbox"
                  checked={remember}
                  onCheckedChange={(checked) => setRemember(checked === true)}
                />
                <label
                  htmlFor="chat-remember-checkbox"
                  className="text-xs text-ink-2 cursor-pointer select-none"
                >
                  记住服务地址与令牌
                </label>
              </div>
              {hasRemembered && (
                <button
                  type="button"
                  onClick={handleClearRemembered}
                  className="text-xs text-ink-3 hover:text-ink transition-colors cursor-pointer"
                >
                  清除已保存
                </button>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-danger/10 border border-danger/25 text-danger text-xs leading-snug"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <Button
              variant="primary"
              type="submit"
              disabled={busy}
              className="h-11 w-full rounded-lg text-sm font-semibold tracking-wide cursor-pointer mt-1"
            >
              {busy ? (
                <>
                  <Spinner className="size-4" />
                  <span>正在校验并连接…</span>
                </>
              ) : (
                <span>连接 PenAI Chat</span>
              )}
            </Button>
          </form>

          <p className="mt-6 text-xs text-ink-3 leading-relaxed">
            没有令牌或令牌已过期？请联系平台管理员在用户管理中签发。
          </p>
        </section>

        <footer className="flex items-center gap-2 text-xs text-ink-3">
          <Shield className="size-3.5 shrink-0" />
          <span>会话凭据由网关加密托管，仅限获授权项目与工作台接口。</span>
        </footer>
      </main>
    </div>
  );
}
