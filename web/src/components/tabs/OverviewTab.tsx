import { Task } from "../../api/types";
import { StatusPill, fmtTime, fmtNum } from "../../ui";

export default function OverviewTab({ task }: { task: Task }) {
  const u = task.token_usage;
  const prompt = u?.prompt ?? 0;
  const cachedPrompt = u?.cached_prompt ?? 0;
  const hasUsageBreakdown = u?.cached_prompt !== undefined;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] gap-6">
      <div className="min-w-0 rounded-lg border border-line bg-surface p-5 space-y-4">
        <div className="text-[14px] font-semibold text-ink pb-2 border-b border-line">任务信息</div>
        <Row label="目标" value={task.target} isMono />
        <section className="border-y border-line py-4">
          <h3 className="mb-2 text-xs text-ink-3">本轮执行目标</h3>
          <p className="whitespace-pre-wrap break-words text-sm leading-7 text-ink">{task.goal || "未填写执行目标"}</p>
        </section>
        <Row
          label="执行策略"
          value={
            task.stop_at_control
              ? "先突破·点到为止"
              : "常规深挖"
          }
        />
        <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-4 text-[13px]"><span className="text-ink-3">状态</span><span><StatusPill status={task.status} stopReason={task.stop_reason} /></span></div>
        <Row label="归属用户" value={task.owner_username ?? "— (CLI 创建)"} />
        <Row label="优先级" value={String(task.priority)} />
        <Row label="最大运行时长" value={task.max_runtime > 0 ? `${task.max_runtime} 秒` : "不限时"} />
        <Row label="子进程" value={task.is_running ? `运行中 (PID ${task.pid})` : "未运行"} />
      </div>
      <div className="min-w-0 rounded-lg border border-line bg-surface p-5 space-y-4">
        <div className="text-[14px] font-semibold text-ink pb-2 border-b border-line">运行统计</div>
        <Row label="创建时间" value={fmtTime(task.created_at)} />
        <Row label="启动时间" value={fmtTime(task.started_at)} />
        <Row label="完成时间" value={fmtTime(task.completed_at)} />
        <Row label="发现总数" value={String(task.findings_count)} />
        <Row label="待派意图" value={String(task.intents_pending)} />
        <Row label="Agent" value={String(task.agents_total)} />
        <Row label="活跃 Agent" value={String(task.agents_active)} />
        <div className="border-t border-line pt-3 mt-2">
          <div className="text-xs text-ink-3 mb-1">Token 处理量（非等价计费量）</div>
          {u ? (
            <div className="space-y-1.5 text-sm text-ink-2">
              <div>
                输入 {fmtNum(prompt)} / 输出 {fmtNum(u.completion)} / 总处理{" "}
                <span className="text-accent font-semibold">{fmtNum(u.total)}</span>（{u.calls}{" "}
                次调用）
              </div>
              {hasUsageBreakdown ? (
                <div className="text-xs text-ink-3">
                  Provider 报告的缓存命中 {fmtNum(cachedPrompt)} / 缓存写入{" "}
                  {fmtNum(u.cache_creation_prompt)} / 推理输出 {fmtNum(u.reasoning_completion)}
                </div>
              ) : (
                <div className="text-xs text-ink-3">历史任务未记录缓存与推理明细</div>
              )}
              {(u.legacy_prompt_without_breakdown ?? 0) > 0 && (
                <div className="text-xs text-ink-3">
                  其中 {fmtNum(u.legacy_prompt_without_breakdown)} 个历史输入 Token 无缓存拆分数据
                </div>
              )}
              {(u.provider_total_mismatch_calls ?? 0) > 0 && (
                <div className="text-xs text-warn">
                  {fmtNum(u.provider_total_mismatch_calls)} 次 provider 总数与分项不一致，已按输入 + 输出归一化
                </div>
              )}
            </div>
          ) : (
            <div className="text-sm text-ink-3">暂无</div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, isMono }: { label: string; value: string; isMono?: boolean }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-4 text-[13px]">
      <span className="text-ink-3 shrink-0">{label}</span>
      <span className={`break-words text-ink ${isMono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}
