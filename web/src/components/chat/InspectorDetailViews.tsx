import { ArrowUpRight, ChevronRight, Terminal } from "lucide-react";
import type {
  WorkTimelineAgent,
  WorkTimelineFinding,
  WorkTimelineMilestone,
  WorkTimelineThinking,
  WorkTimelineToolCall,
} from "../../api/chat";
import { useTaskTimeline } from "../../hooks/useWorkTimeline";
import { CopyButton, JsonView, SeverityBadge, Spinner } from "../../ui";
import { formatConversationTime } from "../../utils/conversationProgress";
import CopilotMarkdown from "../copilot/CopilotMarkdown";
import { Status } from "./WorkPrimitives";
import type { ReaderObject } from "./conversationTranscript";
import { StructuredValue } from "./ResultReader";
import { extractFindingPresentation } from "./findingPresentation";

function formatDurationMs(ms?: number | null) {
  if (ms == null || ms < 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(2)} 秒`;
  return `${Math.floor(ms / 60000)} 分 ${Math.round((ms % 60000) / 1000)} 秒`;
}

export function ToolCallDetailView({
  workId,
  call,
}: {
  workId: number;
  call: WorkTimelineToolCall;
}) {
  const argsText =
    call.arguments != null
      ? typeof call.arguments === "string"
        ? call.arguments
        : JSON.stringify(call.arguments, null, 2)
      : "";
  const outputText = call.result_output || call.result_summary || "";

  return (
    <div className="text-xs leading-relaxed">
      <dl className="ws-reader-facts">
        <dt>工具名称</dt>
        <dd className="font-mono font-semibold">{call.tool}</dd>
        <dt>执行状态</dt>
        <dd>
          <Status value={call.status} />
        </dd>
        {call.tool_category && (
          <>
            <dt>分类 / 用途</dt>
            <dd>{call.tool_category}</dd>
          </>
        )}
        {call.outcome && (
          <>
            <dt>动作回执</dt>
            <dd>{call.outcome}</dd>
          </>
        )}
        <dt>耗时</dt>
        <dd className="tabular-nums">{formatDurationMs(call.duration_ms)}</dd>
        <dt>开始时间</dt>
        <dd>{formatConversationTime(call.started_at, true) ?? "—"}</dd>
        {call.completed_at && (
          <>
            <dt>结束时间</dt>
            <dd>{formatConversationTime(call.completed_at, true)}</dd>
          </>
        )}
        {call.action_ledger_id != null && (
          <>
            <dt>审计编号</dt>
            <dd className="font-mono">#{call.action_ledger_id} (工作 #{workId})</dd>
          </>
        )}
      </dl>

      {call.arguments != null && (
        <section className="ws-inspector-section">
          <h3>
            <span>调用参数</span>
            {argsText && <CopyButton text={argsText} label="参数" />}
          </h3>
          {typeof call.arguments === "object" ? (
            <JsonView value={call.arguments} />
          ) : (
            <pre className="ws-inspector-pre">{String(call.arguments)}</pre>
          )}
        </section>
      )}

      {call.result_summary && (
        <section className="ws-inspector-section">
          <h3>结果摘要</h3>
          <p className="whitespace-pre-wrap text-ink">{call.result_summary}</p>
        </section>
      )}

      {outputText && (
        <section className="ws-inspector-section">
          <h3>
            <span>执行输出</span>
            <CopyButton text={outputText} label="输出" />
          </h3>
          <pre className="ws-inspector-pre">{outputText}</pre>
        </section>
      )}

      {call.result_payload != null && (
        <section className="ws-inspector-section">
          <h3>结构化载荷</h3>
          <StructuredValue value={call.result_payload} />
        </section>
      )}
    </div>
  );
}

export function AgentDetailView({
  workId,
  agent,
  toolCalls,
  findings,
  onSelect,
}: {
  workId: number;
  agent: WorkTimelineAgent;
  toolCalls: WorkTimelineToolCall[];
  findings: WorkTimelineFinding[];
  onSelect: (object: ReaderObject) => void;
}) {
  const handoffTargetId = agent.handoff?.to_agent_id ?? agent.handed_off_to_agent_id;
  const hasHandoffSummary = Boolean(
    agent.handoff &&
      (agent.handoff.next_action ||
        agent.handoff.confirmed_facts?.length ||
        agent.handoff.excluded_paths?.length ||
        agent.handoff.blockers?.length),
  );
  const directionText = agent.intent_direction?.trim() ?? "";
  const isLongDirection =
    directionText.length > 240 || directionText.split("\n").length > 4;

  return (
    <div className="text-xs leading-relaxed">
      <dl className="ws-reader-facts">
        <dt>Agent 类型</dt>
        <dd className="font-mono font-semibold">
          {agent.agent_type} #{agent.id}
        </dd>
        <dt>运行状态</dt>
        <dd>
          <Status value={agent.status} />
        </dd>
        {agent.execution_mode && (
          <>
            <dt>执行模式</dt>
            <dd>{agent.execution_mode}</dd>
          </>
        )}
        {agent.intent_lane && (
          <>
            <dt>所属泳道</dt>
            <dd>{agent.intent_lane}</dd>
          </>
        )}
        {handoffTargetId != null && (
          <>
            <dt>交接去向</dt>
            <dd className="font-mono">
              {agent.handoff?.to_agent_type
                ? `${agent.handoff.to_agent_type} #${handoffTargetId}`
                : `班次 #${handoffTargetId}`}
            </dd>
          </>
        )}
        <dt>开始时间</dt>
        <dd>{formatConversationTime(agent.started_at, true) ?? "—"}</dd>
        <dt>完成时间</dt>
        <dd>{formatConversationTime(agent.completed_at, true) ?? "执行中"}</dd>
      </dl>

      {hasHandoffSummary && agent.handoff && (
        <section className="ws-inspector-section">
          <h3>交接摘要</h3>
          <div className="space-y-2 text-xs text-ink">
            {agent.handoff.next_action && (
              <div>
                <div className="mb-1 text-[11px] font-medium text-ink-3">下一步计划</div>
                <CopilotMarkdown className="cp-markdown">
                  {agent.handoff.next_action}
                </CopilotMarkdown>
              </div>
            )}
            {agent.handoff.confirmed_facts && agent.handoff.confirmed_facts.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] font-medium text-ink-3">已确认事实</div>
                <ul className="list-disc space-y-1 pl-4 text-ink-2">
                  {agent.handoff.confirmed_facts.map((fact, idx) => (
                    <li key={idx}>{fact}</li>
                  ))}
                </ul>
              </div>
            )}
            {agent.handoff.excluded_paths && agent.handoff.excluded_paths.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] font-medium text-ink-3">已排除路径</div>
                <ul className="list-disc space-y-1 pl-4 text-ink-2">
                  {agent.handoff.excluded_paths.map((path, idx) => (
                    <li key={idx}>{path}</li>
                  ))}
                </ul>
              </div>
            )}
            {agent.handoff.blockers && agent.handoff.blockers.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] font-medium text-ink-3">阻塞项</div>
                <ul className="list-disc space-y-1 pl-4 text-ink-2">
                  {agent.handoff.blockers.map((blocker, idx) => (
                    <li key={idx}>{blocker}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {agent.result_summary && (
        <section className="ws-inspector-section">
          <h3>执行总结</h3>
          <CopilotMarkdown className="cp-markdown">{agent.result_summary}</CopilotMarkdown>
        </section>
      )}

      {agent.error_message && (
        <section className="ws-inspector-section">
          <h3>异常信息</h3>
          <p className="wb-notice is-error m-0">{agent.error_message}</p>
        </section>
      )}

      {directionText &&
        (isLongDirection ? (
          <details className="ws-inspector-disclosure">
            <summary>
              <ChevronRight size={13} className="ws-milestone-chevron" />
              <span>完整任务意图</span>
              <span className="ws-inspector-disclosure-hint">默认折叠</span>
            </summary>
            <div className="ws-inspector-disclosure-body">
              <CopilotMarkdown className="cp-markdown">{directionText}</CopilotMarkdown>
            </div>
          </details>
        ) : (
          <section className="ws-inspector-section">
            <h3>任务意图</h3>
            <CopilotMarkdown className="cp-markdown">{directionText}</CopilotMarkdown>
          </section>
        ))}

      <section className="ws-inspector-section">
        <h3>工具调用 ({toolCalls.length})</h3>
        {toolCalls.length > 0 ? (
          <div className="ws-inspector-list">
            {toolCalls.map((call) => (
              <button
                key={call.id}
                type="button"
                className="ws-inspector-item-btn"
                onClick={() => onSelect({ kind: "toolCall", workId, call })}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Terminal size={13} className="shrink-0 text-ink-3" />
                  <span className="font-mono font-semibold">{call.tool}</span>
                  <span className="truncate text-ink-2">{call.arguments_preview || ""}</span>
                </span>
                <small>{formatDurationMs(call.duration_ms)}</small>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-ink-3">此班次暂无工具调用记录。</p>
        )}
      </section>

      {findings.length > 0 && (
        <section className="ws-inspector-section">
          <h3>产出发现 ({findings.length})</h3>
          <div className="ws-inspector-list">
            {findings.map((finding) => (
              <button
                key={finding.id}
                type="button"
                className="ws-inspector-item-btn"
                onClick={() => onSelect({ kind: "finding", workId, finding })}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SeverityBadge severity={finding.severity} />
                  <span className="truncate">{extractFindingPresentation(finding).title}</span>
                </span>
                <ArrowUpRight size={13} className="shrink-0 text-ink-3" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function FindingDetailView({
  finding,
  workId,
  projectId,
  onSelect,
}: {
  finding: WorkTimelineFinding;
  workId?: number;
  projectId?: number;
  onSelect?: (object: ReaderObject) => void;
}) {
  const presentation = extractFindingPresentation(finding);
  const typeDisplay =
    presentation.vulnType && presentation.vulnType !== finding.type
      ? `${presentation.vulnType} (${finding.type})`
      : finding.type;
  const stateDisplay = presentation.proofStateLabel
    ? `${presentation.proofStateLabel} · ${finding.status}`
    : finding.is_dead_end
      ? `${finding.status} · 已判定死路`
      : finding.status;
  const hasTechSection = Boolean(
    presentation.technicalDetailsMd || presentation.exploitContract !== undefined,
  );
  const techCopyText =
    presentation.technicalDetailsMd ||
    (presentation.exploitContract !== undefined
      ? typeof presentation.exploitContract === "string"
        ? presentation.exploitContract
        : JSON.stringify(presentation.exploitContract, null, 2)
      : "");

  return (
    <div className="text-xs leading-relaxed">
      <dl className="ws-reader-facts">
        <dt>严重程度</dt>
        <dd>
          <SeverityBadge severity={finding.severity} />
        </dd>
        <dt>发现类型</dt>
        <dd className="font-mono">{typeDisplay}</dd>
        <dt>验证状态</dt>
        <dd>{stateDisplay}</dd>
        {presentation.entrypoint && (
          <>
            <dt>入口位置</dt>
            <dd className="font-mono break-all">{presentation.entrypoint}</dd>
          </>
        )}
        {presentation.parameter && (
          <>
            <dt>参数</dt>
            <dd className="font-mono">{presentation.parameter}</dd>
          </>
        )}
        <dt>记录时间</dt>
        <dd>{formatConversationTime(finding.created_at, true) ?? "—"}</dd>
      </dl>

      {presentation.caseId !== undefined && onSelect && (
        <div className="mt-3">
          <button
            type="button"
            className="ws-inspector-case-link"
            onClick={() =>
              onSelect({
                kind: "result",
                reference: {
                  kind: "case",
                  id: String(presentation.caseId),
                  project_id: projectId,
                  work_id: workId,
                },
                title: presentation.title,
              })
            }
          >
            <span>查看完整漏洞报告与复现证据</span>
            <ArrowUpRight size={13} />
          </button>
        </div>
      )}

      <section className="ws-inspector-section">
        <h3>发现详情</h3>
        {presentation.title && (
          <h4 className="mb-2 text-[13px] font-semibold text-ink">{presentation.title}</h4>
        )}
        <CopilotMarkdown className="cp-markdown">
          {presentation.bodyWithoutTech || finding.content}
        </CopilotMarkdown>
      </section>

      {finding.thinking_preview && (
        <section className="ws-inspector-section">
          <h3>分析推理摘要</h3>
          <p className="whitespace-pre-wrap text-ink-2">{finding.thinking_preview}</p>
        </section>
      )}

      {hasTechSection && (
        <details className="ws-inspector-disclosure">
          <summary>
            <ChevronRight size={13} className="ws-milestone-chevron" />
            <span>技术细节与利用契约</span>
            <span className="ws-inspector-disclosure-hint">默认折叠</span>
          </summary>
          <div className="ws-inspector-disclosure-body">
            {techCopyText && (
              <div className="mb-2 flex justify-end">
                <CopyButton text={techCopyText} label="技术细节" />
              </div>
            )}
            {presentation.technicalDetailsMd ? (
              <CopilotMarkdown className="cp-markdown">
                {presentation.technicalDetailsMd}
              </CopilotMarkdown>
            ) : (
              <StructuredValue value={presentation.exploitContract} />
            )}
          </div>
        </details>
      )}

      {finding.metadata && Object.keys(finding.metadata).length > 0 && (
        <details className="ws-inspector-disclosure">
          <summary>
            <ChevronRight size={13} className="ws-milestone-chevron" />
            <span>原始结构化元数据</span>
          </summary>
          <div className="ws-inspector-disclosure-body">
            <StructuredValue value={finding.metadata} />
          </div>
        </details>
      )}
    </div>
  );
}

export function MilestoneDetailView({ milestone }: { milestone: WorkTimelineMilestone }) {
  return (
    <div className="text-xs leading-relaxed">
      <dl className="ws-reader-facts">
        <dt>事件类型</dt>
        <dd className="font-mono">{milestone.event_type}</dd>
        <dt>所属模块</dt>
        <dd>{milestone.module}</dd>
        <dt>来源</dt>
        <dd>{milestone.source === "work" ? "工作状态机" : "执行任务日志"}</dd>
        <dt>发生时间</dt>
        <dd>{formatConversationTime(milestone.created_at, true) ?? "—"}</dd>
      </dl>

      <section className="ws-inspector-section">
        <h3>事件说明</h3>
        <p className="whitespace-pre-wrap text-ink">{milestone.message}</p>
      </section>

      {milestone.extra && Object.keys(milestone.extra).length > 0 && (
        <section className="ws-inspector-section">
          <h3>原始事件载荷</h3>
          <JsonView value={milestone.extra} />
        </section>
      )}
    </div>
  );
}

export function ThinkingDetailView({ item }: { item: WorkTimelineThinking }) {
  return (
    <div className="text-xs leading-relaxed">
      <dl className="ws-reader-facts">
        {item.agent_id != null && (
          <>
            <dt>所属 Agent</dt>
            <dd className="font-mono">#{item.agent_id}</dd>
          </>
        )}
        {item.react_iteration != null && (
          <>
            <dt>推演轮次</dt>
            <dd className="font-mono">第 {item.react_iteration} 轮</dd>
          </>
        )}
        <dt>记录时间</dt>
        <dd>{formatConversationTime(item.created_at, true) ?? "—"}</dd>
      </dl>

      <section className="ws-inspector-section">
        <h3>
          <span>模型思考过程</span>
          <CopyButton text={item.content} label="思考内容" />
        </h3>
        <CopilotMarkdown className="cp-markdown">{item.content}</CopilotMarkdown>
      </section>
    </div>
  );
}

export function TaskTimelineSection({
  taskId,
  workId,
  onSelect,
}: {
  taskId: number;
  workId: number;
  onSelect: (object: ReaderObject) => void;
}) {
  const { timeline, loading, error } = useTaskTimeline(taskId, true);

  if (loading) {
    return (
      <div className="ws-inspector-section flex items-center gap-2 text-xs text-ink-3">
        <Spinner />
        正在加载执行时间线…
      </div>
    );
  }
  if (error) {
    return (
      <div className="ws-inspector-section">
        <p className="wb-notice is-error m-0">{error}</p>
      </div>
    );
  }
  if (!timeline) return null;

  return (
    <>
      {timeline.agents.length > 0 && (
        <section className="ws-inspector-section">
          <h3>Agent 班次 ({timeline.agents.length})</h3>
          <div className="ws-inspector-list">
            {timeline.agents.map((agent) => {
              const agentCalls = timeline.tool_calls.filter((c) => c.agent_id === agent.id);
              const agentFindings = timeline.findings.filter((f) => f.agent_id === agent.id);
              return (
                <button
                  key={agent.id}
                  type="button"
                  className="ws-inspector-item-btn"
                  onClick={() =>
                    onSelect({
                      kind: "agent",
                      workId,
                      agent,
                      toolCalls: agentCalls,
                      findings: agentFindings,
                    })
                  }
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="font-mono font-semibold">{agent.agent_type}</span>
                    <Status value={agent.status} />
                  </span>
                  <small>{agent.tool_call_count} 次调用</small>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {timeline.tool_calls.length > 0 && (
        <section className="ws-inspector-section">
          <h3>工具调用 ({timeline.tool_calls.length})</h3>
          <div className="ws-inspector-list">
            {timeline.tool_calls.slice(0, 30).map((call) => (
              <button
                key={call.id}
                type="button"
                className="ws-inspector-item-btn"
                onClick={() => onSelect({ kind: "toolCall", workId, call })}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Terminal size={13} className="shrink-0 text-ink-3" />
                  <span className="font-mono font-semibold">{call.tool}</span>
                  <span className="truncate text-ink-2">{call.arguments_preview || ""}</span>
                </span>
                <small>{formatDurationMs(call.duration_ms)}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {timeline.findings.length > 0 && (
        <section className="ws-inspector-section">
          <h3>关键发现 ({timeline.findings.length})</h3>
          <div className="ws-inspector-list">
            {timeline.findings.map((finding) => (
              <button
                key={finding.id}
                type="button"
                className="ws-inspector-item-btn"
                onClick={() => onSelect({ kind: "finding", workId, finding })}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SeverityBadge severity={finding.severity} />
                  <span className="truncate">{extractFindingPresentation(finding).title}</span>
                </span>
                <ArrowUpRight size={13} className="shrink-0 text-ink-3" />
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
