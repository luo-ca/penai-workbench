// 数字与时间格式化工具(全站统一,原 components/ui.ts 的函数部分)。
export function fmtNum(n?: number): string {
  if (n == null) return "0";
  return n.toLocaleString();
}

// 大数值紧凑显示:过十亿用 B、过百万用 M、过万用 K,去掉多余的 .0;
// 用于 Token 这类量级极大的指标,避免占满卡片。small 数值仍走千分位。
export function fmtCompact(n?: number): string {
  if (n == null) return "0";
  const abs = Math.abs(n);
  const trim = (s: string) => s.replace(/\.0+$/, "");
  if (abs >= 1e9) return trim((n / 1e9).toFixed(2)) + "B";
  if (abs >= 1e6) return trim((n / 1e6).toFixed(1)) + "M";
  if (abs >= 1e4) return trim((n / 1e3).toFixed(1)) + "K";
  return n.toLocaleString();
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
  } catch {
    return "Asia/Shanghai";
  }
}

/**
 * 统一解析服务端时间字符串：
 * 若已含时区后缀（Z / +08:00 / -0500）直接解析；无时区后缀则按约定 naive UTC 补 "Z"，
 * 避免 `+08:00` 再拼接 `Z` 变成 `Invalid Date`。
 */
export function parseServerTime(s?: string | null): Date | null {
  if (!s) return null;
  const trimmed = String(s).trim();
  if (!trimmed) return null;
  const hasTz = /([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed);
  const d = new Date(hasTz ? trimmed : `${trimmed}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtTime(s?: string | null): string {
  if (!s) return "-";
  const d = parseServerTime(s);
  if (!d) return String(s);
  return d.toLocaleString("zh-CN", { hour12: false });
}

export function fmtShortTime(s?: string | null): string {
  if (!s) return "—";
  const d = parseServerTime(s);
  if (!d) return s || "—";
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${m}-${day} ${h}:${min}`;
}
