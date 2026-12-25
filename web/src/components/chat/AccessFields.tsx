import { cn } from "../../ui/cn";

export const CAPABILITIES = [
  ["work.query", "工作对话与业务查询"], ["work.execute", "发起和控制渗透测试"],
  ["asset.manage", "管理授权资产"], ["report.read", "阅读和下载报告"], ["report.edit", "编辑与重新生成报告"],
  ["request.create", "提交项目与范围申请"], ["project.manage", "管理项目协作与范围"],
  ["credential.use", "使用项目凭证"], ["mcp.use", "使用项目 MCP 服务"],
  ["skill.use", "使用 Skill"], ["monitor.manage", "管理定期检测"],
  ["request.decide", "审批授权申请"], ["project.budget", "配置管理范围内的项目额度"],
  ["user.manage", "管理账号与授权"], ["platform.configure", "平台全局策略与总额度"],
];

export function CapabilityFields({ allowed, value, onChange }: {
  allowed?: string[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div className="wb-capabilities" role="group" aria-label="功能权限">
      {CAPABILITIES.map(([capability, label]) => {
        const disabled = allowed !== undefined && !allowed.includes(capability);
        const checked = value.includes(capability);
        return (
          <label
            key={capability}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-[13px] transition-colors hover:bg-hover",
              disabled && "cursor-not-allowed opacity-40",
              checked && "text-accent",
            )}
          >
            <input
              type="checkbox"
              className="size-3.5 accent-[var(--accent)]"
              checked={checked}
              disabled={disabled}
              onChange={(event) =>
                onChange(event.target.checked ? [...value, capability] : value.filter((v) => v !== capability))
              }
            />
            {label}
          </label>
        );
      })}
    </div>
  );
}

export interface LimitsValue {
  daily_tokens?: number | null;
  max_concurrent_runs?: number | null;
  max_runtime_seconds?: number | null;
}

export function LimitFields({ limits, onChange, scope = "user" }: {
  limits: LimitsValue;
  onChange: (limits: LimitsValue) => void;
  scope?: "user" | "platform" | "project";
}) {
  const field = (key: keyof LimitsValue, label: string, min: number) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-[var(--text-2)]">{label}</span>
      <input
        type="number"
        min={min}
        step={1}
        placeholder="留空表示不单独限制"
        className="h-8.5 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-[13px] text-[var(--text-1)] outline-none transition placeholder:text-[var(--text-3)] focus:border-[var(--accent)]"
        value={limits[key] ?? ""}
        onChange={(event) => onChange({ ...limits, [key]: event.target.value === "" ? null : Number(event.target.value) })}
      />
    </label>
  );
  return (
    <div className="wb-form-grid">
      {field("daily_tokens", scope === "platform" ? "全平台每日 Token 总额" : "每日 Token 上限", 1)}
      {field("max_concurrent_runs", scope === "platform" ? "全平台同时运行数" : "同时运行的工作数", 1)}
      {field("max_runtime_seconds", "单次工作最长时长(秒)", 60)}
    </div>
  );
}

export function LimitsSummary({
  limits,
  className,
}: {
  limits?: Record<string, number | null>;
  className?: string;
}) {
  const hasDaily = limits?.daily_tokens != null;
  const hasRuns = limits?.max_concurrent_runs != null;
  const hasDuration = limits?.max_runtime_seconds != null;

  return (
    <div className={cn("inline-flex flex-col gap-0.5 text-left text-[12.5px] leading-snug", className)}>
      <div className={cn("font-medium", hasDaily ? "text-ink" : "text-ink-3")}>
        {hasDaily ? `每日 ${limits!.daily_tokens!.toLocaleString()} Tokens` : "每日额度未单独限制"}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
        <span>{hasRuns ? `最多 ${limits!.max_concurrent_runs} 项同时运行` : "并发未单独限制"}</span>
        {hasDuration && (
          <>
            <span className="opacity-40">·</span>
            <span>单次最长 {limits!.max_runtime_seconds} 秒</span>
          </>
        )}
      </div>
    </div>
  );
}
