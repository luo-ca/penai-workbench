import { useEffect, useState } from "react";
import {
  Building2,
  FolderKanban,
  FileText,
  ShieldCheck,
  ShieldAlert,
  Target,
  Users,
  UserCheck,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button, toast } from "../../ui";
import { apiErrorMessage } from "../../api/errors";
import { decideAction, type WorkAction } from "../../api/chat";
import { CAPABILITIES } from "./AccessFields";

export const STATE_LABELS: Record<string, string> = {
  BLOCKED: "受阻",
  PARKED: "已挂起让位",
  MONITORING: "战役监控中",
  REVOKED: "授权已撤销",
  NEEDS_INPUT: "等待补充条件",
  QUEUED: "排队中",
  RUNNING: "正在处理",
  WAITING_WORK: "任务执行中",
  WAITING_INPUT: "等待补充信息",
  WAITING_APPROVAL: "等待确认",
  PAUSING: "正在暂停",
  PAUSED: "已暂停",
  PAUSED_QUOTA: "额度不足，已暂停",
  PAUSED_LIMIT: "达到时长额度",
  CANCELLING: "正在停止",
  COMPLETED: "已完成",
  CANCELLED: "已停止",
  FAILED: "执行异常",
  PENDING: "待执行",
  IN_PROGRESS: "执行中",
  GOAL_REACHED: "目标达成",
  EXHAUSTED: "线索已穷尽",
  INTERRUPTED: "执行中断",
  TIMEOUT: "已超时",
  DONE: "已结束",
  PREPARED: "已准备",
  APPROVED: "已确认",
  REJECTED: "已拒绝",
  UNCERTAIN: "结果待核对",
  ACTIVE: "可用",
  OBSERVED: "已观察",
  UNTESTED: "未验证",
  REPRODUCED: "已复现",
  IMPACT_PROVEN: "影响已证明",
  REFUTED: "已证伪",
  WAITING_TIMER: "等待下一轮",
  WAITING_RECONCILIATION: "等待核对",
  READY: "已就绪",
  STARTING: "正在启动",
  STOPPING: "正在释放",
  CLOSED: "已释放",
  DELIVERED: "平台已接受",
  LOCAL_ONLY: "仅本地保存",
  INCORRECT: "平台未接受",
  DRAFT: "草稿",
  NO_RESULT: "无已验证结果",
  NOT_STARTED: "未开始",
  TIMED_OUT: "已超时",
  NO_PROGRESS: "无进展",
  EXPIRED: "环境已过期",
  PROJECT: "新业务项目",
  SCOPE: "增加目标范围",
  QUOTA: "额度调整申请",
};

export function resolveWorkStatusLabel(value: string, stopReason?: string | null): string {
  const normalizedReason = String(stopReason ?? "").trim().toUpperCase();
  if (value === "EXHAUSTED") {
    if (normalizedReason === "TOKEN_ROI_STOP_LOSS") return "ROI 止损终止";
    if (normalizedReason === "TOKEN_BUDGET") return "预算耗尽";
    return "线索已穷尽";
  }
  return STATE_LABELS[value] || value;
}

export function Status({ value, label, stopReason }: { value: string; label?: string; stopReason?: string | null }) {
  return (
    <span className={`wb-status wb-status-${value.toLowerCase()}`}>
      {label || resolveWorkStatusLabel(value, stopReason)}
    </span>
  );
}

export const SCOPE_KIND_LABELS: Record<string, { label: string; desc: string }> = {
  URL_PREFIX: { label: "URL 前缀", desc: "匹配该 URL 及其所有子路径" },
  DOMAIN_SUFFIX: { label: "域名及子域", desc: "匹配该域名以及所有下属子域 (*.domain)" },
  DOMAIN_EXACT: { label: "精确单主机", desc: "仅匹配该主机本身，不含子域名" },
  CIDR: { label: "IP 网段", desc: "匹配该 CIDR 网段范围内的所有有效 IP" },
  IP: { label: "单个 IP", desc: "精确限定该单个 IP 地址" },
  WILDCARD: { label: "全网通配", desc: "允许探测任意合规目标 (*)" },
};

export const MEMBER_ROLE_LABELS: Record<string, { label: string; desc: string }> = {
  manager: { label: "项目管理者", desc: "具备项目完全控制权，可配置范围与成员、控制任务执行" },
  operator: { label: "执行成员", desc: "可在已获授权范围内发起并执行专业渗透/验证任务" },
  viewer: { label: "只读成员", desc: "仅具备项目、资产和安全成果的只读查看权限" },
};

export const FIELD_LABELS: Record<string, string> = {
  before: "变更前",
  after: "变更后",
  user: "账号",
  user_id: "成员",
  project_id: "项目",
  role: "角色",
  company_model_access: "公司模型使用权",
  capabilities: "功能权限",
  workbench_capabilities: "功能权限",
  limits: "额度配置",
  workbench_limits: "额度配置",
  daily_tokens: "每日 Token 上限",
  max_concurrent_runs: "同时运行的工作数",
  max_runtime_seconds: "运行时长上限（秒）",
  management_project_ids: "可管理项目",
  management_user_ids: "可管理账号",
  model_access: "公司模型使用权",
  name: "项目名称",
  version: "版本",
  policy_id: "默认授权",
  approve: "批准",
  reason: "原因",
  status: "状态",
  title: "名称",
  targets: "授权目标",
  payload: "申请内容",
  kind: "规则类型",
  requester_id: "申请人",
  business_owner: "业务负责人",
  description: "业务用途",
  starts_at: "授权开始时间",
  ends_at: "授权结束时间",
  member_ids: "授权成员",
  member_roles: "成员角色",
  members: "获授权成员",
  scope_rules: "授权范围规则",
  rules: "规则清单",
  allowed: "允许目标",
  denied: "排除目标",
  denied_targets: "排除目标",
  ports: "限定端口",
  value: "目标值",
  max_tokens_per_day: "每日 Token 上限",
  updated_at: "更新时间",
  scope_version: "授权版本",
  enabled: "启用状态",
  id: "编号",
  request_id: "申请编号",
  approved_targets: "核定授权目标",
  requested_limits: "申请额度",
  approved_limits: "批准额度",
  current_scope: "当前授权范围",
  requester_username: "申请人",
  project_name: "所属项目",
};

const CAPABILITY_LABELS = Object.fromEntries(CAPABILITIES);
const ACCOUNT_ROLE_LABELS: Record<string, string> = {
  user: "普通成员",
  manager: "项目管理员",
  admin: "平台管理员",
};

export function formatDailyTokens(val: unknown): string {
  if (val == null || val === "" || val === 0) return "无额外上限（遵循全局配额）";
  const num = Number(val);
  return isNaN(num) ? String(val) : `${num.toLocaleString()} Tokens / 天`;
}

export function formatConcurrentRuns(val: unknown): string {
  if (val == null || val === "" || val === 0) return "无额外限制";
  return `${val} 个并发工作`;
}

export function formatRuntimeSeconds(val: unknown): string {
  if (val == null || val === "" || val === 0) return "无额外限制";
  const num = Number(val);
  if (isNaN(num)) return String(val);
  if (num >= 3600) {
    const hours = (num / 3600).toFixed(num % 3600 === 0 ? 0 : 1);
    return `${num.toLocaleString()} 秒 (约 ${hours} 小时)`;
  }
  if (num >= 60) {
    const mins = Math.round(num / 60);
    return `${num} 秒 (约 ${mins} 分钟)`;
  }
  return `${num} 秒`;
}

export function formatPeriod(startsAt: unknown, endsAt: unknown): { label: string; isPermanent: boolean } {
  if (!startsAt && !endsAt) {
    return { label: "长期有效（未限制起止时间）", isPermanent: true };
  }
  const formatTime = (iso: string) => {
    try {
      const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(iso.trim()) ? iso.trim() : `${iso.trim()}Z`;
      const d = new Date(normalized);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };
  if (startsAt && endsAt) {
    return { label: `${formatTime(String(startsAt))} 至 ${formatTime(String(endsAt))}`, isPermanent: false };
  }
  if (startsAt) {
    return { label: `自 ${formatTime(String(startsAt))} 起长期有效`, isPermanent: false };
  }
  return { label: `截至 ${formatTime(String(endsAt))} 前有效`, isPermanent: false };
}

interface ScopeRuleItem {
  kind: string;
  value: string;
  ports?: number[];
}

function parseTargetFallback(target: string): ScopeRuleItem {
  const raw = target.trim();
  const [selector, portList] = raw.split(" | ");
  const ports = portList
    ? portList.split(",").map((p) => Number(p.trim())).filter((p) => !isNaN(p) && p > 0)
    : undefined;
  const base = selector || raw;
  if (base === "*") return { kind: "WILDCARD", value: "*", ports };
  if (base.startsWith("=")) return { kind: "DOMAIN_EXACT", value: base.slice(1), ports };
  if (base.includes("://")) return { kind: "URL_PREFIX", value: base, ports };
  if (base.includes("/")) return { kind: "CIDR", value: base, ports };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(base)) return { kind: "IP", value: base, ports };
  return { kind: "DOMAIN_SUFFIX", value: base, ports };
}

function parseRuleList(list: unknown[] | undefined): ScopeRuleItem[] {
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    if (typeof item === "string") return parseTargetFallback(item);
    if (typeof item === "object" && item !== null) {
      const obj = item as Record<string, unknown>;
      return {
        kind: String(obj.kind || "UNKNOWN"),
        value: String(obj.value || ""),
        ports: Array.isArray(obj.ports) ? (obj.ports as number[]) : undefined,
      };
    }
    return { kind: "UNKNOWN", value: String(item) };
  });
}

function AllowedScopeRuleList({
  rules,
  emptyText = "未配置授权目标",
}: {
  rules: ScopeRuleItem[];
  emptyText?: string;
}) {
  if (!rules.length) {
    return (
      <div className="rounded-md border border-dashed border-[var(--border)] p-3 text-center text-[var(--text-3)]">
        {emptyText}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
      {rules.map((rule, idx) => {
        const meta = SCOPE_KIND_LABELS[rule.kind] || {
          label: rule.kind || "自定义",
          desc: "允许匹配目标",
        };
        return (
          <div
            key={idx}
            className="rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                {meta.label}
              </span>
              <span className="font-mono text-xs font-semibold text-[var(--text-1)] break-all">
                {rule.value}
              </span>
              {rule.ports && rule.ports.length > 0 && (
                <span className="rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 text-[10px] font-mono shrink-0">
                  限定端口: {rule.ports.join(",")}
                </span>
              )}
            </div>
            <span className="text-[11px] text-[var(--text-3)] sm:text-right shrink-0">
              {meta.desc}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function QuotaLimitsGrid({ limits }: { limits: Record<string, unknown> }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-0.5">
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 flex flex-col gap-1">
        <span className="text-[11px] text-[var(--text-3)]">每日 Token 上限</span>
        <span className="font-medium text-xs text-[var(--text-1)]">
          {formatDailyTokens(limits.daily_tokens)}
        </span>
      </div>
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 flex flex-col gap-1">
        <span className="text-[11px] text-[var(--text-3)]">同时运行工作数</span>
        <span className="font-medium text-xs text-[var(--text-1)]">
          {formatConcurrentRuns(limits.max_concurrent_runs)}
        </span>
      </div>
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 flex flex-col gap-1">
        <span className="text-[11px] text-[var(--text-3)]">单次运行时长上限</span>
        <span className="font-medium text-xs text-[var(--text-1)]">
          {formatRuntimeSeconds(limits.max_runtime_seconds)}
        </span>
      </div>
    </div>
  );
}

function normalizeScopeRules(
  preview: Record<string, unknown>,
  after: Record<string, unknown>
): { allowed: ScopeRuleItem[]; denied: ScopeRuleItem[] } {
  const scopeRules = (preview.scope_rules || after.scope_rules || preview.rules || after.rules) as
    | { allowed?: unknown[]; denied?: unknown[] }
    | undefined;

  const allowed = parseRuleList(scopeRules?.allowed);
  const denied = parseRuleList(scopeRules?.denied);

  // 若后端未返回 scope_rules，从 targets 兜底解析
  if (!allowed.length && Array.isArray(after.targets)) {
    (after.targets as string[]).forEach((t) => {
      if (t) allowed.push(parseTargetFallback(t));
    });
  }
  if (!denied.length && Array.isArray(after.denied_targets)) {
    (after.denied_targets as string[]).forEach((t) => {
      if (t) denied.push(parseTargetFallback(t));
    });
  }

  return { allowed, denied };
}

function normalizeMembers(
  preview: Record<string, unknown>,
  after: Record<string, unknown>
): Array<{ id: number; username: string; role: string }> {
  if (Array.isArray(preview.members) && preview.members.length > 0) {
    return preview.members as Array<{ id: number; username: string; role: string }>;
  }
  if (Array.isArray(after.members) && after.members.length > 0) {
    return after.members as Array<{ id: number; username: string; role: string }>;
  }
  const roles = (after.member_roles as Record<string, string>) || {};
  const memberIds = (after.member_ids as number[]) || [];
  return memberIds.map((id) => ({
    id,
    username: `成员 #${id}`,
    role: roles[String(id)] || "operator",
  }));
}

/**
 * 专为项目创建与立项核准设计的人类可读看板
 */
export function ProjectProvisionSummary({
  action,
}: {
  action: WorkAction;
}) {
  const preview = (action.preview || {}) as Record<string, unknown>;
  const after = (preview.after || {}) as Record<string, unknown>;
  const isDraft = action.operation === "project_draft_create";

  const name = String(after.name || "");
  const description = String(after.description || "");
  const businessOwner = String(after.business_owner || "");
  const period = formatPeriod(after.starts_at, after.ends_at);
  const limits = (after.limits || {}) as Record<string, unknown>;

  const { allowed, denied } = normalizeScopeRules(preview, after);
  const members = normalizeMembers(preview, after);

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* 顶部引导横幅 */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5 flex items-start gap-3">
        <div className="rounded-full bg-[var(--accent-soft)] p-2 text-[var(--accent)] shrink-0 mt-0.5">
          <ShieldCheck className="size-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-[var(--text-1)]">
              {isDraft ? "项目草稿创建核对" : "业务项目创建与授权核准"}
            </span>
            <Status value={action.status} />
          </div>
          <p className="text-[11.5px] leading-relaxed text-[var(--text-3)] mt-1">
            {isDraft
              ? "请核对即将保存的项目草稿。草稿可在“项目管理”中继续补充或正式启用。"
              : "请核对以下即将生效的业务信息、授权目标与安全边界。确认无误后点击下方按钮正式启用。"}
          </p>
        </div>
      </div>

      {/* 板块 1：基本信息 */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3 shadow-xs">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
          <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
            <FolderKanban className="size-3.5 text-[var(--accent)]" />
            项目基本信息
          </span>
          <span className="rounded bg-[var(--bg-canvas)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)] border border-[var(--border)] flex items-center gap-1">
            <Clock className="size-3 text-[var(--text-3)]" />
            {period.label}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
          <div>
            <span className="text-[11px] text-[var(--text-3)] block mb-1">项目名称</span>
            <span className="text-sm font-semibold text-[var(--text-1)] tracking-tight">
              {name || "未命名项目"}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[var(--text-3)] block mb-1">业务负责人</span>
            <span className="text-xs font-medium text-[var(--text-1)] flex items-center gap-1.5">
              <UserCheck className="size-3.5 text-[var(--text-3)]" />
              {businessOwner || "未指定"}
            </span>
          </div>
        </div>
        <div>
          <span className="text-[11px] text-[var(--text-3)] block mb-1">业务用途与边界说明</span>
          <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border)] px-3 py-2 text-xs leading-relaxed text-[var(--text-2)] whitespace-pre-wrap min-h-12">
            {description || "未填写业务用途说明"}
          </div>
        </div>
      </div>

      {/* 板块 2：安全授权目标与边界 */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3.5 shadow-xs">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
          <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
            <Target className="size-3.5 text-[var(--accent)]" />
            安全授权范围与目标清单
          </span>
          <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-mono font-medium text-[var(--accent)]">
            已授权 {allowed.length} 项有效目标
          </span>
        </div>

        {/* 允许目标 */}
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-medium text-[var(--text-3)]">允许探测目标：</span>
          <AllowedScopeRuleList rules={allowed} />
        </div>

        {/* 排除目标 */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-[var(--border)]">
          <span className="text-[11px] font-medium text-[var(--text-3)] flex items-center gap-1">
            排除目标（最高阻断优先级）：
          </span>
          {denied.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {denied.map((rule, idx) => (
                <div
                  key={idx}
                  className="rounded-md border border-danger/30 bg-danger/10 p-2.5 flex items-center justify-between gap-2 text-danger"
                >
                  <div className="flex items-center gap-2 min-w-0 font-mono text-xs font-semibold truncate">
                    <ShieldAlert className="size-3.5 shrink-0" />
                    <span>{rule.value}</span>
                    {rule.ports && rule.ports.length > 0 && (
                      <span className="rounded bg-danger/20 px-1.5 py-0.5 text-[10px]">
                        端口: {rule.ports.join(",")}
                      </span>
                    )}
                  </div>
                  <span className="text-[10.5px] shrink-0 font-sans">严格阻断探测</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11.5px] text-[var(--text-3)] flex items-center gap-1.5 px-1 py-1">
              <CheckCircle2 className="size-3.5 text-ok shrink-0" />
              未设置排除目标（全部授权目标均在许可范围内）
            </div>
          )}
        </div>
      </div>

      {/* 板块 3：团队成员与授权角色 */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3 shadow-xs">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
          <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
            <Users className="size-3.5 text-[var(--accent)]" />
            获授权项目成员
          </span>
          <span className="text-[11px] text-[var(--text-3)]">
            {members.length > 0 ? `共 ${members.length} 位成员` : "未分配成员"}
          </span>
        </div>
        {members.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
            {members.map((m, idx) => {
              const roleMeta = MEMBER_ROLE_LABELS[m.role] || {
                label: m.role || "普通成员",
                desc: "具备项目访问权限",
              };
              return (
                <div
                  key={idx}
                  className="rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-[var(--text-1)]">
                      {m.username || `成员 #${m.id}`}
                    </span>
                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                      {roleMeta.label}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-[var(--text-3)] leading-snug">
                    {roleMeta.desc}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-[var(--border)] p-3 text-center text-[var(--text-3)]">
            暂未分配成员（项目创建后可随时在“项目设置 - 成员管理”中添加人员）
          </div>
        )}
      </div>

      {/* 板块 4：项目共享资源上限 */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3 shadow-xs">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
          <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
            <Layers className="size-3.5 text-[var(--accent)]" />
            项目共享资源上限
          </span>
          <span className="text-[11px] text-[var(--text-3)]">团队共享配额</span>
        </div>
        <QuotaLimitsGrid limits={limits} />
        <p className="text-[11px] text-[var(--text-3)] leading-relaxed mt-0.5">
          * 项目额度为该项目全体成员共享上限，平台全局配额及个人配额同时生效。
        </p>
      </div>
    </div>
  );
}

const REQUEST_KIND_TITLES: Record<string, { label: string; approveTitle: string; rejectTitle: string; approveDesc: string }> = {
  PROJECT: {
    label: "新业务项目",
    approveTitle: "批准新业务项目申请",
    rejectTitle: "拒绝新业务项目申请",
    approveDesc: "确认后将建立该业务项目、配置初始授权范围并将申请人设为执行成员。",
  },
  SCOPE: {
    label: "增加目标范围",
    approveTitle: "批准范围扩展申请",
    rejectTitle: "拒绝范围扩展申请",
    approveDesc: "确认后将在保留项目现有范围规则的基础上追加以下新授权目标。",
  },
  QUOTA: {
    label: "额度调整申请",
    approveTitle: "批准额度调整申请",
    rejectTitle: "拒绝额度调整申请",
    approveDesc: "确认后将更新对应额度上限并自动恢复因额度限制而暂停的任务或对话。",
  },
};

/**
 * 专为审批申请（项目立项、范围扩展、额度调整、拒绝）设计的人类可读确认看板
 */
export function RequestDecisionSummary({ action }: { action: WorkAction }) {
  const preview = (action.preview || {}) as Record<string, unknown>;
  const before = (preview.before || {}) as Record<string, unknown>;
  const after = (preview.after || {}) as Record<string, unknown>;
  const currentScope = (preview.current_scope || null) as { version?: number; rules?: { allowed?: unknown[] } } | null;
  const requester = (preview.requester || null) as { id?: number; username?: string | null } | null;
  const project = (preview.project || null) as { id?: number; name?: string | null } | null;
  const approvedScopeRules = (preview.approved_scope_rules || null) as { allowed?: unknown[] } | null;
  const hasPendingWork = Boolean(preview.has_pending_work);

  const approve = Boolean(after.approve);
  const kind = String(before.kind || "PROJECT").toUpperCase();
  const kindMeta = REQUEST_KIND_TITLES[kind] || {
    label: STATE_LABELS[kind] || kind,
    approveTitle: "批准授权申请",
    rejectTitle: "拒绝授权申请",
    approveDesc: "确认后将按以下核定内容生效。",
  };

  const requestId = before.id ?? after.request_id;
  const requesterName =
    requester?.username ||
    (before.requester_id != null ? `用户 #${String(before.requester_id)}` : "未知申请人");
  const title = String(before.title || "");
  const reason = String(before.reason || "");
  const payload = (before.payload || {}) as Record<string, unknown>;
  const decisionReason = String(after.reason || "").trim();

  const businessOwner = String(
    after.business_owner || payload.business_owner || requester?.username || "",
  ).trim();
  const period = formatPeriod(after.starts_at ?? payload.starts_at, after.ends_at ?? payload.ends_at);
  const requestedLimits = (payload.requested_limits || {}) as Record<string, unknown>;

  const rawTargets = Array.isArray(after.approved_targets)
    ? (after.approved_targets as string[])
    : Array.isArray(payload.targets)
      ? (payload.targets as string[])
      : [];
  const resolvedRules: ScopeRuleItem[] = approvedScopeRules?.allowed
    ? parseRuleList(approvedScopeRules.allowed)
    : rawTargets.filter(Boolean).map(parseTargetFallback);
  const existingRuleCount = Array.isArray(currentScope?.rules?.allowed)
    ? currentScope.rules.allowed.length
    : 0;

  return (
    <div className="flex flex-col gap-4 text-xs">
      {/* 顶部引导横幅 */}
      <div
        className={`rounded-lg border p-3.5 flex items-start gap-3 ${
          approve
            ? "border-[var(--border)] bg-[var(--bg-canvas)]"
            : "border-danger/30 bg-danger/5"
        }`}
      >
        <div
          className={`rounded-full p-2 shrink-0 mt-0.5 ${
            approve
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "bg-danger/10 text-danger"
          }`}
        >
          {approve ? <ShieldCheck className="size-4" /> : <XCircle className="size-4" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-[var(--text-1)]">
              {approve ? kindMeta.approveTitle : kindMeta.rejectTitle}
              {requestId != null ? ` #${String(requestId)}` : ""}
            </span>
            <Status value={action.status} />
          </div>
          <p className="text-[11.5px] leading-relaxed text-[var(--text-3)] mt-1">
            {approve
              ? kindMeta.approveDesc
              : "拒绝后不会创建项目、扩大授权范围或调整额度；申请人将收到拒绝通知与处理说明。"}
          </p>
          {approve && hasPendingWork && (
            <p className="text-[11.5px] leading-relaxed text-[var(--accent)] mt-1 flex items-center gap-1.5 font-medium">
              <Sparkles className="size-3.5 shrink-0" />
              存在因等待该授权而挂起的工作请求，确认批准后系统将自动恢复并启动执行。
            </p>
          )}
        </div>
      </div>

      {/* 板块 1：申请基本信息 */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3 shadow-xs">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
          <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
            <FileText className="size-3.5 text-[var(--accent)]" />
            申请信息
          </span>
          <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent)]">
            {kindMeta.label}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
          <div>
            <span className="text-[11px] text-[var(--text-3)] block mb-1">申请名称</span>
            <span className="text-sm font-semibold text-[var(--text-1)] break-words">
              {title || "未填写标题"}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[var(--text-3)] block mb-1">申请人</span>
            <span className="text-xs font-medium text-[var(--text-1)] flex items-center gap-1.5">
              <UserCheck className="size-3.5 text-[var(--text-3)]" />
              {requesterName}
            </span>
          </div>
          <div className="sm:col-span-2">
            <span className="text-[11px] text-[var(--text-3)] block mb-1">关联项目</span>
            <span className="text-xs font-medium text-[var(--text-1)] flex items-center gap-1.5">
              <Building2 className="size-3.5 text-[var(--text-3)]" />
              {project?.name
                ? `${project.name} (#${project.id})`
                : before.project_id != null
                  ? `项目 #${String(before.project_id)}`
                  : kind === "PROJECT"
                    ? "批准后新建独立项目"
                    : "个人全局额度"}
            </span>
          </div>
        </div>
        <div>
          <span className="text-[11px] text-[var(--text-3)] block mb-1">业务需求 / 申请说明</span>
          <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border)] px-3 py-2 text-xs leading-relaxed text-[var(--text-2)] whitespace-pre-wrap">
            {reason || "未填写申请说明"}
          </div>
        </div>
      </div>

      {/* 板块 2：核定结果 */}
      {approve ? (
        kind === "QUOTA" ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
                <Layers className="size-3.5 text-[var(--accent)]" />
                拟批准额度上限
              </span>
              <span className="text-[11px] text-[var(--text-3)]">批准后立即生效</span>
            </div>
            <QuotaLimitsGrid limits={requestedLimits} />
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3.5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <span className="font-semibold text-xs text-[var(--text-1)] flex items-center gap-1.5">
                <Target className="size-3.5 text-[var(--accent)]" />
                核定授权详情与目标范围
              </span>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-mono font-medium text-[var(--accent)]">
                已核定 {resolvedRules.length} 项有效目标
              </span>
            </div>
            {kind === "PROJECT" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-[11px] text-[var(--text-3)] block mb-1">业务负责人</span>
                  <span className="text-xs font-medium text-[var(--text-1)] flex items-center gap-1.5">
                    <UserCheck className="size-3.5 text-[var(--text-3)]" />
                    {businessOwner || "未指定"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-[var(--text-3)] block mb-1">授权有效期</span>
                  <span className="text-xs font-medium text-[var(--text-1)] flex items-center gap-1.5">
                    <Clock className="size-3.5 text-[var(--text-3)]" />
                    {period.label}
                  </span>
                </div>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-medium text-[var(--text-3)]">
                {kind === "SCOPE" ? "本次新增授权目标：" : "最终授权目标清单："}
              </span>
              <AllowedScopeRuleList rules={resolvedRules} emptyText="尚未指定授权目标" />
            </div>
            {kind === "SCOPE" && currentScope && (
              <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border)] px-3 py-2 text-[11px] text-[var(--text-2)] flex items-center gap-1.5">
                <CheckCircle2 className="size-3.5 text-ok shrink-0" />
                <span>
                  将在项目当前范围 v{currentScope.version ?? 1}（已有 {existingRuleCount} 项规则）基础上追加以上目标，不会覆盖原有授权。
                </span>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="rounded-lg border border-danger/30 bg-danger/5 p-4 flex flex-col gap-2">
          <span className="font-semibold text-xs text-danger flex items-center gap-1.5">
            <AlertTriangle className="size-3.5" />
            拒绝说明
          </span>
          <div className="rounded-md bg-[var(--bg-canvas)] border border-danger/20 px-3 py-2 text-xs leading-relaxed text-[var(--text-1)] whitespace-pre-wrap">
            {decisionReason || "未填写拒绝说明"}
          </div>
        </div>
      )}

      {/* 板块 3：审批说明（批准场景） */}
      {approve && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 flex flex-col gap-2 shadow-xs">
          <span className="text-[11px] font-medium text-[var(--text-3)]">审批说明</span>
          <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border)] px-3 py-2 text-xs leading-relaxed text-[var(--text-2)] whitespace-pre-wrap">
            {decisionReason || "未填写审批说明"}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 通用 ValueView：用于非项目创建的常规属性与 Diff 显示
 */
export function ValueView({ value }: { value: unknown }) {
  if (value == null) return <span className="wb-muted">未设置</span>;
  if (typeof value === "boolean")
    return <span>{value ? "允许" : "不允许"}</span>;

  if (Array.isArray(value)) {
    return (
      <div className="wb-values">
        {value.length ? (
          value.map((v, i) => (
            <span key={i}>
              <ValueView value={v} />
            </span>
          ))
        ) : (
          <span className="wb-muted">无</span>
        )}
      </div>
    );
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;

    // 智能处理 before / after 结构
    const hasBefore = "before" in record;
    const hasAfter = "after" in record;

    if (hasBefore && hasAfter) {
      const beforeVal = record.before;
      const afterVal = record.after;

      // 如果没有变更前（新建场景），不要生硬展示“变更前: 未设置”
      if (beforeVal == null || beforeVal === undefined) {
        return (
          <div className="flex flex-col gap-3 my-2">
            <div className="text-xs font-semibold text-[var(--text-2)] border-b border-[var(--border)] pb-1.5 flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-[var(--accent)]" />
              拟生效配置详情
            </div>
            <ValueView value={afterVal} />
            {/* 渲染额外的规则或成员如果存在 */}
            {Object.entries(record)
              .filter(([k]) => k !== "before" && k !== "after")
              .map(([key, v]) => (
                <div key={key} className="pt-2 border-t border-[var(--border)]">
                  <span className="text-[11px] font-medium text-[var(--text-3)] block mb-1">
                    {FIELD_LABELS[key] || key}
                  </span>
                  <ValueView value={v} />
                </div>
              ))}
          </div>
        );
      }

      // 如果有变更前也有变更后，分块清晰对比
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 my-2">
          <div className="rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-3 flex flex-col gap-2">
            <span className="font-semibold text-xs text-[var(--text-3)] flex items-center gap-1">
              变更前（当前值）
            </span>
            <div className="text-xs">
              <ValueView value={beforeVal} />
            </div>
          </div>
          <div className="rounded-md border border-[var(--accent)]/30 bg-[var(--accent-soft)]/20 p-3 flex flex-col gap-2">
            <span className="font-semibold text-xs text-[var(--accent)] flex items-center gap-1">
              变更后（拟调整为）
            </span>
            <div className="text-xs">
              <ValueView value={afterVal} />
            </div>
          </div>
        </div>
      );
    }

    // 规则对象友好格式化: { kind, value, ... }
    if ("kind" in record && "value" in record && typeof record.value === "string") {
      const meta = SCOPE_KIND_LABELS[String(record.kind)] || {
        label: String(record.kind),
        desc: "",
      };
      const ports = Array.isArray(record.ports) ? (record.ports as number[]) : [];
      return (
        <div className="inline-flex items-center gap-1.5 flex-wrap rounded bg-[var(--bg-canvas)] border border-[var(--border)] px-2 py-1 text-xs">
          <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.2 text-[10px] font-medium text-[var(--accent)]">
            {meta.label}
          </span>
          <span className="font-mono font-medium">{record.value}</span>
          {ports.length > 0 && (
            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono">
              (端口: {ports.join(",")})
            </span>
          )}
        </div>
      );
    }

    // 普通对象
    return (
      <dl className="wb-properties">
        {Object.entries(record).map(([key, v]) => {
          // 跳过空字段
          if (v === undefined) return null;
          return (
            <div key={key}>
              <dt>{FIELD_LABELS[key] || key}</dt>
              <dd>
                {key === "role" && typeof v === "string" && ACCOUNT_ROLE_LABELS[v] ? (
                  <span>{ACCOUNT_ROLE_LABELS[v]}</span>
                ) : (
                  <ValueView value={v} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }

  return (
    <span>
      {STATE_LABELS[String(value)] ||
        CAPABILITY_LABELS[String(value)] ||
        String(value)}
    </span>
  );
}

/**
 * 操作确认凭证看板（ActionPreview）
 */
export function ActionPreview({
  action: initialAction,
  onDone,
  onBusyChange,
}: {
  action: WorkAction;
  onDone?: (action: WorkAction) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [action, setAction] = useState(initialAction);
  useEffect(() => setAction(initialAction), [initialAction]);
  const [busy, setBusy] = useState(false);

  const decide = async (approve: boolean) => {
    setBusy(true);
    onBusyChange?.(true);
    try {
      const updated = await decideAction(action, approve);
      setAction({ ...action, ...updated });
      if (updated.status === "WAITING_APPROVAL")
        toast.warning("对象已变化，请查看新的差异后再次确认");
      else onDone?.({ ...action, ...updated });
    } catch (error) {
      toast.error(apiErrorMessage(error, "操作未完成"));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const isProjectProvision =
    action.operation === "project_create" || action.operation === "project_draft_create";
  const isRequestDecision = action.operation === "request_decide";
  const isRequestApprove = Boolean(
    (action.preview?.after as Record<string, unknown> | undefined)?.approve,
  );
  const useCustomSummary = isProjectProvision || isRequestDecision;

  return (
    <section className="wb-action-preview">
      {/* 顶部标题行（若为项目创建或审批决策，专有组件有更精致的头部，此处保留 b 标签以完全兼容测试） */}
      {!useCustomSummary && (
        <div className="wb-section-line">
          <b>变更确认</b>
          <Status value={action.status} />
        </div>
      )}

      {/* 内容区域：专用视图 vs 通用 ValueView */}
      {isProjectProvision ? (
        <>
          <span className="sr-only">
            <b>变更确认</b>
          </span>
          <ProjectProvisionSummary action={action} />
        </>
      ) : isRequestDecision ? (
        <>
          <span className="sr-only">
            <b>变更确认</b>
          </span>
          <RequestDecisionSummary action={action} />
        </>
      ) : (
        <ValueView value={action.preview} />
      )}

      {/* 操作按钮区 */}
      {action.status === "WAITING_APPROVAL" && (
        <div className="wb-actions">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void decide(false)}
          >
            {useCustomSummary ? "取消并返回编辑" : "取消变更"}
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void decide(true)}
          >
            {busy
              ? "正在确认执行…"
              : isProjectProvision
                ? "确认执行并启用项目"
                : isRequestDecision
                  ? isRequestApprove
                    ? "确认批准并生效"
                    : "确认拒绝申请"
                  : "确认执行"}
          </Button>
        </div>
      )}

      {action.status === "UNCERTAIN" && (
        <>
          <p className="wb-notice">
            此次操作的结果尚不确定，系统没有自动重放。请先核对实际业务结果。
          </p>
          <Button variant="secondary" disabled={busy} onClick={() => void decide(false)}>
            结束此操作，保留核对记录
          </Button>
        </>
      )}
    </section>
  );
}
