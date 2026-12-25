import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, Clock3, GitBranch } from "lucide-react";
import api from "../../api/client";
import { apiErrorMessage } from "../../api/errors";
import type { AgentRec } from "../../api/types";
import { Pager, StatusPill } from "../../ui";
import { statusLabel } from "../../ui/StatusPill";
import { fmtTime } from "../../ui/format";
import { DetailField, DetailText, ExpandableRecord, RecordHeading, RecordState } from "./ExecutionRecordLayout";

const PAGE_SIZE = 12;

function displayAgentStatus(agent: AgentRec): string {
  return String(agent.closure_kind || "").toUpperCase() === "HANDED_OFF"
    ? "HANDED_OFF"
    : agent.status;
}

function recoveryText(agent: AgentRec): string | null {
  if (!agent.recovery_source) return null;
  if (agent.recovered_by_agent_id) {
    const source =
      agent.recovery_source === "same_intent"
        ? "同一意图"
        : agent.recovery_source === "handoff_lineage"
          ? "交接后继意图"
          : "同一驻留节点";
    return `${source}已由 Agent #${agent.recovered_by_agent_id} 接续完成`;
  }
  if (agent.recovery_source === "task_terminal") return "任务已达成；该失败为历史班次记录";
  return null;
}

export default function AgentsTab({ taskId, search = "", searchControl, terminal = false }: { taskId: number; search?: string; searchControl?: ReactNode; terminal?: boolean }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const { data, isPending, error, refetch } = useQuery<AgentRec[]>({
    queryKey: ["task-agents", taskId],
    queryFn: ({ signal }) => api.get(`/api/tasks/${taskId}/agents`, { signal }).then((r) => r.data.items ?? []),
    refetchInterval: terminal ? false : 4000,
  });
  useEffect(() => { setPage(1); }, [taskId, search, status]);
  const statuses = [...new Set((data ?? []).map((agent) => displayAgentStatus(agent)))];
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return (data ?? []).filter((agent) => (!status || displayAgentStatus(agent) === status) && (!q ||
      [agent.id, agent.agent_type, agent.status, agent.closure_kind, agent.result_summary, agent.error_message, agent.intent_id]
        .some((value) => String(value ?? "").toLowerCase().includes(q))));
  }, [data, search, status]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return <div>
    <RecordHeading tools={searchControl} title="Agent 记录" description="按执行班次查看进展与产出，展开记录查看完整结果及异常。" count={filtered.length} />
    <div className="execution-record-toolbar">
      <div className="flex flex-wrap gap-1.5" aria-label="Agent 状态筛选">
        {["", ...statuses].map((value) => <button type="button" key={value} aria-pressed={status === value} onClick={() => setStatus(value)} className="execution-filter">
          {value ? statusLabel(value) : "全部"}<span className="ml-2 tabular-nums opacity-70">{(data ?? []).filter((agent) => !value || displayAgentStatus(agent) === value).length}</span>
        </button>)}
      </div>
      <span className="text-xs text-ink-3">{terminal ? "任务已结束" : "每 4 秒更新"}</span>
    </div>
    <RecordState
      loading={isPending && !data}
      error={error ? apiErrorMessage(error, "加载 Agent 记录失败") : null}
      empty={!filtered.length}
      emptyText={search || status ? "没有匹配的 Agent 记录" : "暂无 Agent 执行记录"}
      onRetry={() => void refetch()}
    />
    {paged.length > 0 && <div className="execution-records">
      <div className="execution-agent-columns" aria-hidden="true"><span>执行者 / 状态</span><span>执行进展与产出</span><span>执行时间</span><span /></div>
      {paged.map((agent) => <ExpandableRecord key={agent.id} label={`Agent #${agent.id}`} summary={
        <div className="execution-agent-row">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><Bot className="size-4 shrink-0 text-accent" /><h3 className="break-words text-sm font-semibold text-ink">{agent.agent_type}</h3><span className="text-xs text-ink-3">#{agent.id}</span></div>
            <div className="mt-2"><StatusPill status={displayAgentStatus(agent)} /></div>
          </div>
          <div className="min-w-0">
            <p className={`line-clamp-3 whitespace-pre-wrap break-words text-sm leading-6 ${agent.error_message && !agent.result_summary ? "text-danger" : "text-ink-2"}`}>{agent.result_summary || agent.error_message || "尚无执行结果"}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1"><GitBranch className="size-3" />{agent.intent_id != null ? `来源意图 #${agent.intent_id}` : "无来源意图"}</span>
              {agent.current_finding != null && <span>驻留节点 #{agent.current_finding}</span>}
            </div>
            {recoveryText(agent) && <p className="mt-2 text-xs leading-5 text-ok">{recoveryText(agent)}</p>}
          </div>
          <div className="text-xs leading-6 text-ink-3"><span className="inline-flex items-center gap-1"><Clock3 className="size-3" />开始</span><p className="tabular-nums text-ink-2">{fmtTime(agent.started_at)}</p><p className="mt-1">{agent.completed_at ? `完成 ${fmtTime(agent.completed_at)}` : "尚未完成"}</p></div>
        </div>
      }>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <DetailField label="来源意图">{agent.intent_id != null ? `#${agent.intent_id}` : "无来源意图"}</DetailField>
          <DetailField label="驻留节点">{agent.current_finding != null ? `#${agent.current_finding}` : "未关联"}</DetailField>
          <DetailField label="开始时间">{fmtTime(agent.started_at)}</DetailField>
          <DetailField label="完成时间">{agent.completed_at ? fmtTime(agent.completed_at) : "尚未完成"}</DetailField>
        </dl>
        <DetailText title="完整执行结果">{agent.result_summary || "尚无结果摘要，执行结束后将在此展示。"}</DetailText>
        {agent.error_message && <DetailText title="异常信息" danger>{agent.error_message}</DetailText>}
      </ExpandableRecord>)}
    </div>}
    {totalPages > 1 && <Pager page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />}
  </div>;
}
