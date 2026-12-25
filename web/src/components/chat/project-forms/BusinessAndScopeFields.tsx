import { useState, type ReactNode } from "react";
import { AlertCircle, Info } from "lucide-react";
import { DateTimeInput, Input, Textarea, cn } from "../../../ui";

export const targetLines = (value?: string) =>
  (value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export const parseUtcDate = (value?: string | null): Date | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed) ? trimmed : `${trimmed}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const addMonthsIso = (value?: string | null, months = 6): string | null => {
  const base = parseUtcDate(value);
  if (!base) return null;
  const targetMonthIndex = base.getUTCMonth() + months;
  const targetYear = base.getUTCFullYear() + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(base.getUTCDate(), daysInTargetMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      targetDay,
      base.getUTCHours(),
      base.getUTCMinutes(),
      base.getUTCSeconds(),
      base.getUTCMilliseconds(),
    ),
  ).toISOString();
};

export const isoDate = (value?: string) => (value ? new Date(value).toISOString() : null);

export const localDate = (value?: string | null) => {
  const parsed = parseUtcDate(value);
  if (!parsed) return undefined;
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

export function FieldWrap({
  label,
  required,
  error,
  extra,
  badge,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  error?: string;
  extra?: string;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("group flex flex-col gap-1.5 text-left", className)}>
      <span className="flex items-center justify-between text-xs font-medium text-[var(--text-2)]">
        <span className="flex items-center gap-1">
          {label}
          {required && <span className="ml-0.5 font-semibold text-danger">*</span>}
        </span>
        {badge}
      </span>
      {children}
      {error ? (
        <span className="flex items-center gap-1 text-[11.5px] leading-snug text-danger animate-fadeInUp">
          <AlertCircle className="size-3 shrink-0" />
          {error}
        </span>
      ) : extra ? (
        <span className="text-[11.5px] leading-relaxed text-[var(--text-3)]">{extra}</span>
      ) : null}
    </label>
  );
}

export function TargetSyntaxGuide() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--hover)] px-3 py-2 text-xs transition-colors">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-medium text-[var(--text-2)]">
          <Info className="size-3.5 text-[var(--accent)]" />
          目标语法指南与示例
        </span>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="text-[11px] text-[var(--accent)] hover:underline"
        >
          {open ? "收起说明" : "查看格式示例"}
        </button>
      </div>
      {open && (
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-[var(--border)] pt-2.5 font-mono text-[11px] text-[var(--text-2)] sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <span className="font-sans text-[var(--text-3)]">域名授权匹配：</span>
            <div>
              <code className="text-[var(--text-1)]">example.com</code>{" "}
              <span className="font-sans text-[10.5px] text-[var(--text-3)]">匹配自身及子域</span>
            </div>
            <div>
              <code className="text-[var(--text-1)]">=api.example.com</code>{" "}
              <span className="font-sans text-[10.5px] text-[var(--text-3)]">精确主机匹配</span>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-sans text-[var(--text-3)]">网段与端口限定：</span>
            <div>
              <code className="text-[var(--text-1)]">192.168.1.0/24</code>{" "}
              <span className="font-sans text-[10.5px] text-[var(--text-3)]">CIDR 网段</span>
            </div>
            <div>
              <code className="text-[var(--text-1)]">target | 80,443</code>{" "}
              <span className="font-sans text-[10.5px] text-[var(--text-3)]">限定探测端口</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export interface BusinessValue {
  name: string;
  description: string;
  business_owner: string;
  starts_at: string;
  ends_at: string;
}

export function BusinessFields({
  value,
  onChange,
  purpose = "业务用途",
  requiredOwner = false,
  ownerExtra,
  startReadOnly = false,
  startExtra,
  endExtra,
  errors = {},
}: {
  value: Partial<BusinessValue>;
  onChange: (value: Partial<BusinessValue>) => void;
  purpose?: string;
  requiredOwner?: boolean;
  ownerExtra?: string;
  startReadOnly?: boolean;
  startExtra?: string;
  endExtra?: string;
  errors?: Partial<Record<keyof BusinessValue, string>>;
}) {
  const set = (key: keyof BusinessValue, v: string) => onChange({ ...value, [key]: v });
  return (
    <>
      <FieldWrap label="项目名称" required error={errors.name}>
        <Input
          placeholder="例如：统一身份认证平台 (SSO) 或 核心结算服务"
          maxLength={200}
          value={value.name ?? ""}
          onChange={(e) => set("name", e.target.value)}
          invalid={!!errors.name}
        />
      </FieldWrap>

      <FieldWrap label={purpose} required error={errors.description}>
        <Textarea
          rows={3}
          placeholder="描述业务系统边界、验证目标与预期安全成果"
          maxLength={5000}
          value={value.description ?? ""}
          onChange={(e) => set("description", e.target.value)}
          invalid={!!errors.description}
        />
      </FieldWrap>

      <FieldWrap label="业务负责人" required={requiredOwner} error={errors.business_owner} extra={ownerExtra}>
        <Input
          placeholder="负责该系统安全授权与沟通对接的人员或业务接口人"
          maxLength={200}
          value={value.business_owner ?? ""}
          onChange={(e) => set("business_owner", e.target.value)}
          invalid={!!errors.business_owner}
        />
      </FieldWrap>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FieldWrap label="授权开始时间" extra={startExtra}>
          <DateTimeInput
            value={value.starts_at ?? ""}
            disabled={startReadOnly}
            clearable={!startReadOnly}
            onValueChange={(v) => set("starts_at", v)}
          />
        </FieldWrap>
        <FieldWrap label="授权结束时间" extra={endExtra} error={errors.ends_at}>
          <DateTimeInput
            value={value.ends_at ?? ""}
            onValueChange={(v) => set("ends_at", v)}
            invalid={!!errors.ends_at}
          />
        </FieldWrap>
      </div>
    </>
  );
}

export function validateBusiness(
  values: Partial<BusinessValue>,
  draft = false,
  requireOwner = true,
) {
  const errors: Partial<Record<keyof BusinessValue, string>> = {};
  if (!values.name?.trim()) errors.name = "请输入项目名称";
  if (!draft && !values.description?.trim()) errors.description = "请描述业务用途";
  if (!draft && requireOwner && !values.business_owner?.trim())
    errors.business_owner = "请输入业务负责人";
  if (
    values.starts_at &&
    values.ends_at &&
    new Date(values.ends_at) <= new Date(values.starts_at)
  ) {
    errors.ends_at = "结束时间必须晚于开始时间";
  }
  return errors;
}

export function projectFormPayload(values: Record<string, any>) {
  const { targets, denied_targets, starts_at, ends_at, member_roles, ...business } = values;
  const roles = Object.fromEntries(
    Object.entries(member_roles || {}).filter(([id]) =>
      (values.member_ids || []).includes(Number(id)),
    ),
  );
  return {
    ...business,
    member_roles: roles,
    targets: targetLines(targets),
    denied_targets: targetLines(denied_targets),
    starts_at: isoDate(starts_at),
    ends_at: isoDate(ends_at),
  };
}

export function ScopeFields({
  value,
  onChange,
  optional = false,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
  error?: string;
}) {
  const count = targetLines(value).length;
  return (
    <div className="flex flex-col gap-2">
      <FieldWrap
        label={optional ? "已知目标(可暂不填写)" : "最终授权目标"}
        required={!optional}
        error={error}
        badge={
          count > 0 ? (
            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
              已输入 {count} 项目标
            </span>
          ) : undefined
        }
        extra={
          optional
            ? "每行填写一个域名、IP、网段或 URL。不清楚时可先描述业务系统，由管理员补齐。"
            : "每行一个域名、IP、网段或 URL；精确域名加 = 前缀，可用“目标 | 443,8443”限定端口。"
        }
      >
        <Textarea
          className="font-mono text-xs leading-relaxed"
          rows={4}
          placeholder="https://service.example.com"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          invalid={!!error}
        />
      </FieldWrap>
      <TargetSyntaxGuide />
    </div>
  );
}
