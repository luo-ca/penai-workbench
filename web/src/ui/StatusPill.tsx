import { forwardRef, type ReactNode } from "react";
import { cn } from "./cn";

// 全站唯一状态 → 颜色 + 文案映射(替代旧 StatusTag/StateTag/Badge 等五套并存实现)。
// 键与后端状态字符串保持一致;新增状态只改这里。
export type StatusTone = "run" | "queue" | "ok" | "wait" | "fail" | "idle";

const TONE_CLS: Record<StatusTone, string> = {
  run: "bg-accent-soft text-accent",
  queue: "bg-idle/12 text-idle",
  ok: "bg-ok/12 text-ok",
  wait: "bg-warn/13 text-warn",
  fail: "bg-sev-critical/13 text-danger",
  idle: "bg-idle/10 text-ink-3",
};

const STATUS_MAP: Record<string, { label: string; tone: StatusTone }> = {
  // 任务 / Agent / Intent 状态
  PENDING: { label: "待运行", tone: "queue" },
  IN_PROGRESS: { label: "推演中", tone: "run" },
  RUNNING: { label: "运行中", tone: "run" },
  WAITING: { label: "等待接力", tone: "wait" },
  YIELDED: { label: "已让位", tone: "wait" },
  STARVED: { label: "进展停滞", tone: "idle" },
  BLOCKED: { label: "受阻待接管", tone: "wait" },
  PARKED: { label: "已挂起让位", tone: "wait" },
  MONITORING: { label: "战役监控中", tone: "run" },
  RETRYING: { label: "等待恢复", tone: "wait" },
  STALE: { label: "待恢复", tone: "wait" },
  GOAL_REACHED: { label: "目标达成", tone: "ok" },
  HANDED_OFF: { label: "已交接", tone: "ok" },
  DONE: { label: "已结束", tone: "ok" },
  EXHAUSTED: { label: "线索穷尽", tone: "idle" },
  TIMEOUT: { label: "超时", tone: "wait" },
  FAILED: { label: "失败", tone: "fail" },
  CANCELLED: { label: "已取消", tone: "fail" },
  // 项目与共享工作
  DRAFT: { label: "草稿", tone: "idle" },
  ACTIVE: { label: "已启用", tone: "ok" },
  CLOSED: { label: "已关闭", tone: "idle" },
  ARCHIVED: { label: "已归档", tone: "idle" },
  QUEUED: { label: "排队中", tone: "queue" },
  COMPLETED: { label: "已完成", tone: "ok" },
  WAITING_WORK: { label: "任务执行中", tone: "run" },
  WAITING_INPUT: { label: "等待补充信息", tone: "wait" },
  WAITING_APPROVAL: { label: "等待确认", tone: "wait" },
  PAUSING: { label: "正在暂停", tone: "wait" },
  PAUSED: { label: "已暂停", tone: "wait" },
  PAUSED_QUOTA: { label: "额度不足，已暂停", tone: "wait" },
  PAUSED_LIMIT: { label: "达到时长额度", tone: "wait" },
  CANCELLING: { label: "正在停止", tone: "wait" },
  INTERRUPTED: { label: "执行中断", tone: "wait" },
  UNCERTAIN: { label: "结果待核对", tone: "wait" },
  WAITING_TIMER: { label: "等待下一轮", tone: "wait" },
  WAITING_RECONCILIATION: { label: "等待核对", tone: "wait" },
  PREPARED: { label: "已准备", tone: "queue" },
  READY: { label: "已就绪", tone: "ok" },
  STARTING: { label: "正在启动", tone: "run" },
  STOPPING: { label: "正在释放", tone: "wait" },
  DELIVERED: { label: "平台已接受", tone: "ok" },
  LOCAL_ONLY: { label: "仅本地保存", tone: "idle" },
  INCORRECT: { label: "平台未接受", tone: "fail" },
  NO_RESULT: { label: "无已验证结果", tone: "idle" },
  NOT_STARTED: { label: "未开始", tone: "idle" },
  TIMED_OUT: { label: "已超时", tone: "wait" },
  NO_PROGRESS: { label: "无进展", tone: "idle" },
  OBSERVED: { label: "已观察", tone: "idle" },
  UNTESTED: { label: "未验证", tone: "idle" },
  IMPACT_PROVEN: { label: "影响已证明", tone: "ok" },
  REFUTED: { label: "已证伪", tone: "fail" },
  // 验证 / 漏洞生命周期
  CANDIDATE: { label: "候选", tone: "idle" },
  EVIDENCE_READY: { label: "证据就绪", tone: "run" },
  REPLAYING: { label: "验证中", tone: "run" },
  REPRODUCED: { label: "可复现", tone: "run" },
  IMPACT_CONFIRMED: { label: "影响已证", tone: "run" },
  REPORTABLE: { label: "可交付", tone: "ok" },
  REJECTED: { label: "已否决", tone: "fail" },
  MANUAL_REVIEW: { label: "待人工复核", tone: "wait" },
  NEEDS_ASSERTION: { label: "缺断言", tone: "wait" },
  EXECUTION_ERROR: { label: "验证异常", tone: "fail" },
  // Agent / Worker
  IDLE: { label: "空闲", tone: "idle" },
  pending: { label: "待派发", tone: "queue" },
  running: { label: "执行中", tone: "run" },
  done: { label: "完成", tone: "ok" },
  failed: { label: "失败", tone: "fail" },
  dead: { label: "已剪枝", tone: "idle" },
  // 审批 / 开关
  PENDING_APPROVAL: { label: "等待审批", tone: "wait" },
  APPROVED: { label: "已批准", tone: "ok" },
  DECLINED: { label: "已拒绝", tone: "fail" },
  EXPIRED: { label: "已过期", tone: "idle" },
  ENABLED: { label: "已启用", tone: "ok" },
  DISABLED: { label: "已停用", tone: "idle" },
};

export function resolveTaskStatusMeta(
  status?: string,
  stopReason?: string | null,
): { label: string; tone: StatusTone } | undefined {
  if (!status) return undefined;
  const normalizedReason = String(stopReason ?? "").trim().toUpperCase();
  if (status === "EXHAUSTED") {
    if (normalizedReason === "TOKEN_ROI_STOP_LOSS") {
      return { label: "ROI 止损终止", tone: "wait" };
    }
    if (normalizedReason === "TOKEN_BUDGET") {
      return { label: "预算耗尽", tone: "wait" };
    }
    return { label: "线索穷尽", tone: "idle" };
  }
  return STATUS_MAP[status];
}

export function statusLabel(status: string, stopReason?: string | null): string {
  return resolveTaskStatusMeta(status, stopReason)?.label ?? status;
}

export interface StatusPillProps {
  status?: string;
  stopReason?: string | null;
  tone?: StatusTone;
  label?: ReactNode;
  /** 运行态圆点呼吸,默认 run 呼吸 */
  pulse?: boolean;
  className?: string;
  title?: string;
}

export const StatusPill = forwardRef<HTMLSpanElement, StatusPillProps>(function StatusPill(
  {
    status,
    stopReason,
    tone,
    label,
    pulse,
    className,
    title,
  },
  ref,
) {
  const mapped = resolveTaskStatusMeta(status, stopReason);
  const resolvedTone = tone ?? mapped?.tone ?? "idle";
  const text = label ?? mapped?.label ?? status ?? "";
  return (
    <span
      ref={ref}
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium",
        TONE_CLS[resolvedTone],
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full bg-current", (pulse ?? resolvedTone === "run") && "animate-pulse")} />
      <span>{text}</span>
    </span>
  );
});
