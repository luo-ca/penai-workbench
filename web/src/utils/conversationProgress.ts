import type { WorkSnapshot } from "../api/chat";

const timeFormatter = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });
const dateFormatter = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function conversationDate(value?: string | number | null) {
  if (!value) return undefined;
  const suffix = typeof value === "string" ? value.slice(10).toUpperCase() : "";
  const isUtcWithoutSuffix = typeof value === "string" && suffix !== "" &&
    !suffix.endsWith("Z") && !suffix.includes("+") && !suffix.includes("-");
  const date = new Date(isUtcWithoutSuffix ? `${value}Z` : value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function formatConversationTime(value?: string | number | null, dateIncluded = false) {
  const date = conversationDate(value);
  return date && (dateIncluded ? dateFormatter : timeFormatter).format(date);
}

export function stageLabel(stage: string) {
  const stages: Record<string, string> = {
    EXECUTING: "执行中", VALIDATING: "验证中", BATCH_SCAN: "批量检查", SCHEDULE_PAUSED: "计划已暂停",
    CLOSED: "已收口", ADMISSION: "授权核对",
    DISPATCH: "准备执行",
    SCHEDULED: "等待计划时间",
    WAITING_CYCLE: "等待当前轮次",
  };
  return stages[stage] ?? stage;
}

export function workProgressStage(work: WorkSnapshot) {
  return work.completed_at ? "已收口" : stageLabel(work.stage);
}
