import { useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock3,
  Cpu,
  Sparkles,
  Terminal,
  XCircle,
} from "lucide-react";
import type {
  WorkMessage,
  WorkProject,
  WorkSnapshot,
  WorkTask,
  WorkTimeline,
  WorkTimelineAgent,
  WorkTimelineFinding,
  WorkTimelineThinking,
  WorkTimelineToolCall,
} from "../../api/chat";
import { formatConversationTime, workProgressStage } from "../../utils/conversationProgress";
import { SafeMarkdown } from "../../ui";
import ProjectLink from "./ProjectLink";
import { Status } from "./WorkPrimitives";
import { workSteps, type ReaderObject } from "./conversationTranscript";
import { extractFindingPresentation } from "./findingPresentation";

type Read = (object: ReaderObject) => void;

const SEVERITY_LABEL: Record<string, string> = {
  CRITICAL: "严重",
  HIGH: "高危",
  MEDIUM: "中危",
  LOW: "低危",
  INFO: "信息",
};

const MILESTONE_LABELS: Record<string, string> = {
  "work.created": "任务已建立",
  "work.dispatched": "已开始执行",
  "work.paused": "执行已暂停",
  "work.completed": "工作已收口",
  "work.failed": "执行异常",
  "work.cancelled": "执行已停止",
  "work.stage_changed": "阶段切换",
  OBJECTIVE_CONTRACT_ESTABLISHED: "目标契约已建立",
  INITIAL_INTELLIGENCE_GATE_CREATED: "初始情报探查门已建立",
  INTENT_DISPATCH: "派发推演意图",
  WORKER_START: "Agent 开始执行",
  WORKER_DONE: "Agent 完成班次",
  WORKER_FAIL: "Agent 班次异常",
  PROGRESS_CHECKPOINT: "进展检查点",
  REASON_CYCLE: "战略推演循环",
  TASK_TERMINAL_STATE_RECONCILED: "任务终态确认",
  REPORT_AGENT_START: "开始生成评估报告",
};

function formatDurationSeconds(seconds?: number | null) {
  if (seconds == null || seconds < 0) return undefined;
  if (seconds < 60) return `${seconds} 秒`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `${mins} 分 ${secs} 秒` : `${mins} 分钟`;
}

function formatDurationMs(ms?: number | null) {
  if (ms == null || ms < 0) return undefined;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 60000)}m`;
}

function agentDurationMs(agent: WorkTimelineAgent): number | null {
  if (!agent.started_at || !agent.completed_at) return null;
  const start = Date.parse(agent.started_at);
  const end = Date.parse(agent.completed_at);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return end - start;
}

function toolStatusClass(call: WorkTimelineToolCall) {
  if (call.is_error || ["FAILED", "ERROR", "DENIED"].includes(String(call.status).toUpperCase())) {
    return "is-error";
  }
  if (call.completed_at === null || String(call.status).toUpperCase() === "RUNNING") {
    return "is-running";
  }
  return "";
}

function agentStatusClass(agent: WorkTimelineAgent) {
  const status = String(agent.status).toUpperCase();
  if (["FAILED", "BLOCKED", "STARVED"].includes(status)) return "is-error";
  if (["RUNNING", "WAITING", "RETRYING", "IDLE"].includes(status)) return "is-running";
  return "";
}

function milestoneTitle(eventType: string, fallback: string) {
  return MILESTONE_LABELS[eventType] || fallback || eventType;
}

function handleInteractiveKeyDown(event: KeyboardEvent<HTMLDivElement>, action: () => void) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    action();
  }
}

function ActivityMarkdown({
  content,
  className,
}: {
  content?: string | null;
  className?: string;
}) {
  if (!content) return null;
  return (
    <SafeMarkdown
      className={className ? `ws-activity-md ${className}` : "ws-activity-md"}
      components={{
        a: ({ node, ...props }) => {
          const href = props.href ?? "";
          const isExternal = href.startsWith("http://") || href.startsWith("https://");
          return (
            <a
              {...props}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              onClick={(event) => {
                event.stopPropagation();
                props.onClick?.(event);
              }}
            />
          );
        },
        pre: ({ node, ...props }) => <pre {...props} />,
      }}
    >
      {content}
    </SafeMarkdown>
  );
}

function ThinkingRow({
  workId,
  item,
  selected,
  showIteration,
  read,
}: {
  workId: number;
  item: WorkTimelineThinking;
  selected: boolean;
  showIteration?: boolean;
  read: Read;
}) {
  const open = () => read({ kind: "thinking", workId, item });
  return (
    <div
      role="button"
      tabIndex={0}
      className={`ws-thinking-row${selected ? " is-selected" : ""}`}
      aria-current={selected ? "true" : undefined}
      onClick={open}
      onKeyDown={(event) => handleInteractiveKeyDown(event, open)}
    >
      <Sparkles size={12} className="mt-0.5 shrink-0 text-accent" />
      <ActivityMarkdown className="ws-thinking-preview" content={item.content} />
      {showIteration && item.react_iteration != null && (
        <span className="ws-tool-duration">#{item.react_iteration}</span>
      )}
    </div>
  );
}

export function FindingSummaryCard({
  severity,
  title,
  vulnType,
  proofStateLabel,
  summary,
  entrypoint,
  parameter,
  hasTechnicalDetails,
  selected,
  onOpen,
}: {
  severity: string;
  title: string;
  vulnType?: string;
  proofStateLabel?: string;
  summary?: string;
  entrypoint?: string;
  parameter?: string;
  hasTechnicalDetails?: boolean;
  selected: boolean;
  onOpen: () => void;
}) {
  const sev = String(severity || "INFO").toLowerCase();
  const sevLabel = SEVERITY_LABEL[String(severity || "").toUpperCase()] ?? severity;
  const hasMeta = Boolean(entrypoint || parameter || hasTechnicalDetails);

  return (
    <div
      role="button"
      tabIndex={0}
      className={`ws-finding-card${selected ? " is-selected" : ""}`}
      aria-current={selected ? "true" : undefined}
      onClick={onOpen}
      onKeyDown={(event) => handleInteractiveKeyDown(event, onOpen)}
    >
      <div className="ws-finding-card-head">
        <div className="ws-finding-card-head-main">
          <span className={`ws-finding-sev is-${sev}`}>{sevLabel}</span>
          <span className="ws-finding-card-title">{title}</span>
          {vulnType && (
            <span className="ws-finding-tag font-mono">{vulnType}</span>
          )}
          {proofStateLabel && (
            <span className="ws-finding-tag is-state">{proofStateLabel}</span>
          )}
        </div>
        <span className="ws-finding-card-cta">
          <span>详情</span>
          <ArrowUpRight size={12} />
        </span>
      </div>
      {summary && <p className="ws-finding-card-summary">{summary}</p>}
      {hasMeta && (
        <div className="ws-finding-card-meta">
          {entrypoint && (
            <span className="ws-finding-meta-path font-mono" title={entrypoint}>
              {entrypoint}
            </span>
          )}
          {parameter && (
            <span className="ws-finding-meta-param">参数：{parameter}</span>
          )}
          {hasTechnicalDetails && (
            <span className="ws-finding-meta-tech">含技术细节</span>
          )}
        </div>
      )}
    </div>
  );
}

function FindingRow({
  workId,
  finding,
  selected,
  read,
}: {
  workId: number;
  finding: WorkTimelineFinding;
  selected: boolean;
  read: Read;
}) {
  const presentation = extractFindingPresentation(finding);
  return (
    <FindingSummaryCard
      severity={finding.severity}
      title={presentation.title}
      vulnType={presentation.vulnType}
      proofStateLabel={presentation.proofStateLabel}
      summary={presentation.summary}
      entrypoint={presentation.entrypoint}
      parameter={presentation.parameter}
      hasTechnicalDetails={presentation.hasTechnicalDetails}
      selected={selected}
      onOpen={() => read({ kind: "finding", workId, finding })}
    />
  );
}

const ACTIVE_AGENT_STATUSES = new Set([
  "RUNNING",
  "STARTING",
  "WAITING",
  "RETRYING",
  "IDLE",
]);

const SETTLED_AGENT_STATUSES = new Set([
  "DONE",
  "COMPLETED",
  "FAILED",
  "BLOCKED",
  "STARVED",
  "CANCELLED",
  "STOPPED",
  "TIMEOUT",
]);

/** 判断单个 Agent 班次是否已结束或退出执行。 */
export function isAgentSettled(agent: WorkTimelineAgent): boolean {
  const status = String(agent.status || "").toUpperCase();
  if (SETTLED_AGENT_STATUSES.has(status)) return true;
  if (ACTIVE_AGENT_STATUSES.has(status)) return false;
  return Boolean(agent.completed_at);
}

const NON_HANDOFF_TERMINAL_STATUSES = new Set([
  "CANCELLED",
  "FAILED",
  "ERROR",
  "BLOCKED",
  "STARVED",
  "STOPPED",
  "TIMEOUT",
]);

const HANDOFF_STATUS_BADGES: Record<string, { label: string; className: string }> = {
  CANCELLED: { label: "已取消", className: "is-cancelled" },
  STOPPED: { label: "已停止", className: "is-cancelled" },
  FAILED: { label: "失败", className: "is-error" },
  ERROR: { label: "失败", className: "is-error" },
  BLOCKED: { label: "受阻待接管", className: "is-warning" },
  STARVED: { label: "进展停滞", className: "is-warning" },
  TIMEOUT: { label: "已超时", className: "is-warning" },
};

/** 判断时间线中指定位置的 Agent 班次是否已交接给后续角色。
 * 取消、失败、受阻、停滞等异常终态绝不误标为「已交接」。
 */
export function isAgentShiftHandedOff(
  agents: WorkTimelineAgent[],
  index: number,
): boolean {
  const agent = agents[index];
  if (!agent) return false;
  const status = String(agent.status || "").toUpperCase();
  if (NON_HANDOFF_TERMINAL_STATUSES.has(status)) return false;
  if (String(agent.closure_kind || "").toUpperCase() === "HANDED_OFF") return true;
  if (
    agent.handed_off_to_agent_id != null &&
    agent.handed_off_to_agent_id !== agent.id &&
    agents.some((other) => other.id === agent.handed_off_to_agent_id)
  ) {
    return true;
  }
  if (!isAgentSettled(agent)) return false;
  return index < agents.length - 1;
}

/** 提取正文首个非空自然段并合并换行，用于卡片头部的紧凑预览。 */
export function extractSummaryParagraph(text?: string | null): string | undefined {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.replace(/\r\n/g, "\n");
  const firstBlock = normalized
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find(Boolean);
  if (!firstBlock) return undefined;
  return firstBlock
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}

/**
 * 为 Agent 班次头部生成摘要预览与完整原文。
 * 已交接班次优先展示执行总结/交接进展，未交接班次优先展示当前意图方向。
 */
export function resolveAgentShiftSummary(
  agent: WorkTimelineAgent,
  handedOff: boolean,
): { preview: string; full: string } {
  const candidates = handedOff
    ? [
        agent.result_summary,
        agent.handoff?.next_action,
        agent.error_message,
        agent.intent_direction,
      ]
    : [agent.intent_direction, agent.result_summary, agent.error_message];

  const raw =
    candidates
      .map((item) => String(item ?? "").trim())
      .find(Boolean) || `班次 #${agent.id}`;

  return {
    preview: extractSummaryParagraph(raw) || raw,
    full: raw,
  };
}

export interface AgentBriefItem {
  kind: "finding" | "fact" | "handoff" | "actions" | "error" | "summary" | "thinking";
  label: string;
  text: string;
  title?: string;
  severity?: string;
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function summarizeAgentToolCalls(
  calls: WorkTimelineToolCall[],
): { text: string; title: string } | undefined {
  if (!calls.length) return undefined;
  if (calls.length <= 3) {
    const compactParts: string[] = [];
    const fullParts: string[] = [];
    for (const call of calls) {
      const arg = String(call.arguments_preview || "").trim();
      const outcome = String(call.outcome || "").trim();
      const statusSuffix = outcome
        ? ` → ${outcome}`
        : call.is_error
          ? " → 失败"
          : "";
      compactParts.push(
        `${call.tool}${arg ? `(${truncateText(arg, 44)})` : ""}${statusSuffix}`,
      );
      fullParts.push(`${call.tool}${arg ? `(${arg})` : ""}${statusSuffix}`);
    }
    return {
      text: compactParts.join(" · "),
      title: fullParts.join("\n"),
    };
  }

  const counts = new Map<string, number>();
  let errorCount = 0;
  for (const call of calls) {
    counts.set(call.tool, (counts.get(call.tool) ?? 0) + 1);
    if (
      call.is_error ||
      ["FAILED", "ERROR", "DENIED"].includes(String(call.status).toUpperCase())
    ) {
      errorCount += 1;
    }
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  const topFormatted = sorted
    .slice(0, 4)
    .map(([tool, count]) => (count > 1 ? `${tool} ×${count}` : tool));
  const tail = sorted.length > 4 ? ` 等 ${sorted.length} 类工具` : "";
  const errTail = errorCount > 0 ? `（含 ${errorCount} 次失败）` : "";
  return {
    text: `${topFormatted.join(" · ")}${tail}${errTail}`,
    title: sorted.map(([tool, count]) => `${tool}: ${count} 次`).join("\n"),
  };
}

const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 5,
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  INFO: 1,
};

/**
 * 为已折叠的 Agent 班次生成结构化工作简报（最多 3 条），
 * 基于真实的 findings、confirmed_facts、next_action、tool_calls 与 error/summary 聚合，
 * 避免折叠态头部只出现调度样板文字。
 */
export function buildAgentShiftBrief({
  agent,
  findings,
  calls,
  thinkings,
  handedOff,
}: {
  agent: WorkTimelineAgent;
  findings: WorkTimelineFinding[];
  calls: WorkTimelineToolCall[];
  thinkings: WorkTimelineThinking[];
  handedOff: boolean;
}): AgentBriefItem[] {
  const candidates: AgentBriefItem[] = [];

  if (findings.length > 0) {
    const titles = findings.map((f) => {
      const p = extractFindingPresentation(f);
      return p.title || f.type || "发现";
    });
    const topTitles = titles.slice(0, 2).join("；");
    const extra = titles.length > 2 ? ` 等 ${titles.length} 项` : "";
    const topSeverity = findings
      .map((f) => String(f.severity || "").toUpperCase())
      .sort((a, b) => (SEVERITY_ORDER[b] ?? 0) - (SEVERITY_ORDER[a] ?? 0))[0];
    candidates.push({
      kind: "finding",
      label: "发现",
      text: `${topTitles}${extra}`,
      title: titles.join("\n"),
      severity: topSeverity || undefined,
    });
  }

  const facts = (agent.handoff?.confirmed_facts ?? [])
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  if (facts.length > 0) {
    const extra = facts.length > 2 ? ` 等 ${facts.length} 条` : "";
    candidates.push({
      kind: "fact",
      label: "确认",
      text: `${facts.slice(0, 2).join("；")}${extra}`,
      title: facts.join("\n"),
    });
  }

  const nextAction = extractSummaryParagraph(agent.handoff?.next_action);
  if (nextAction) {
    candidates.push({
      kind: "handoff",
      label: "交接",
      text: nextAction,
      title: String(agent.handoff?.next_action || "").trim(),
    });
  }

  const actionSummary = summarizeAgentToolCalls(calls);
  if (actionSummary) {
    candidates.push({
      kind: "actions",
      label: "执行",
      text: actionSummary.text,
      title: actionSummary.title,
    });
  }

  const errText = extractSummaryParagraph(agent.error_message);
  if (errText) {
    candidates.push({
      kind: "error",
      label: "异常",
      text: errText,
      title: String(agent.error_message || "").trim(),
    });
  }

  const hasSubstantiveOutcome = candidates.some((item) =>
    ["finding", "fact", "handoff", "error"].includes(item.kind),
  );
  if (!hasSubstantiveOutcome) {
    const resultText = extractSummaryParagraph(agent.result_summary);
    if (resultText) {
      candidates.push({
        kind: "summary",
        label: "结论",
        text: resultText,
        title: String(agent.result_summary || "").trim(),
      });
    } else if (!calls.length && thinkings.length > 0) {
      const latestThinking = thinkings[thinkings.length - 1];
      const thinkingText = extractSummaryParagraph(latestThinking?.content);
      if (thinkingText) {
        candidates.push({
          kind: "thinking",
          label: "思考",
          text: thinkingText,
          title: latestThinking.content,
        });
      }
    }
  }

  if (!candidates.length) {
    const fallback = resolveAgentShiftSummary(agent, handedOff);
    candidates.push({
      kind: "summary",
      label: "摘要",
      text: fallback.preview,
      title: fallback.full,
    });
  }

  if (candidates.length <= 3) {
    return candidates;
  }

  const priorityOrder: AgentBriefItem["kind"][] = [
    "finding",
    "error",
    "fact",
    "actions",
    "handoff",
    "summary",
    "thinking",
  ];
  const picked = new Set<AgentBriefItem>();
  for (const kind of priorityOrder) {
    const match = candidates.find((item) => item.kind === kind && !picked.has(item));
    if (match) {
      picked.add(match);
      if (picked.size >= 3) break;
    }
  }
  return candidates.filter((item) => picked.has(item)).slice(0, 3);
}

function resolveHandoffTargetLabel(
  agents: WorkTimelineAgent[],
  index: number,
  handedOff: boolean,
): string | undefined {
  const agent = agents[index];
  if (!agent) return undefined;
  const targetId = agent.handoff?.to_agent_id ?? agent.handed_off_to_agent_id;
  if (targetId != null) {
    const matched = agents.find((other) => other.id === targetId);
    if (matched) return `${matched.agent_type} #${matched.id}`;
    return `${agent.handoff?.to_agent_type || "班次"} #${targetId}`;
  }
  if (handedOff && index < agents.length - 1) {
    const next = agents[index + 1];
    return `${next.agent_type} #${next.id}`;
  }
  return undefined;
}

type ShiftEntry =
  | { kind: "thinking"; sortIter: number; sortTime: string; item: WorkTimelineThinking }
  | { kind: "tool"; sortIter: number; sortTime: string; call: WorkTimelineToolCall };

function ShiftToolList({
  workId,
  agent,
  thinkings,
  calls,
  findings,
  finished,
  handedOff,
  handoffTargetLabel,
  activeSelectionKey,
  read,
}: {
  workId: number;
  agent: WorkTimelineAgent;
  thinkings: WorkTimelineThinking[];
  calls: WorkTimelineToolCall[];
  findings: WorkTimelineFinding[];
  finished: boolean;
  handedOff: boolean;
  handoffTargetLabel?: string;
  activeSelectionKey?: string;
  read: Read;
}) {
  const [showAll, setShowAll] = useState(false);
  const [prevHandedOff, setPrevHandedOff] = useState(handedOff);
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  if (handedOff !== prevHandedOff) {
    setPrevHandedOff(handedOff);
    if (handedOff) {
      setManualExpanded(null);
    }
  }

  const entries: ShiftEntry[] = [
    ...thinkings.map((item) => ({
      kind: "thinking" as const,
      sortIter: item.react_iteration ?? 999999,
      sortTime: item.created_at ?? "",
      item,
    })),
    ...calls.map((call) => ({
      kind: "tool" as const,
      sortIter: call.react_iteration ?? 999999,
      sortTime: call.started_at ?? "",
      call,
    })),
  ].sort((a, b) => {
    if (a.sortIter !== b.sortIter) return a.sortIter - b.sortIter;
    if (a.sortTime !== b.sortTime) return a.sortTime.localeCompare(b.sortTime);
    if (a.kind !== b.kind) return a.kind === "thinking" ? -1 : 1;
    return 0;
  });

  const running = !isAgentSettled(agent);
  const previewLimit = running || !finished ? entries.length : 8;
  const hiddenCount = !showAll && entries.length > previewLimit ? entries.length - previewLimit : 0;
  const visibleEntries = hiddenCount > 0 ? entries.slice(-previewLimit) : entries;

  const hasBody = entries.length > 0 || findings.length > 0;
  const isCollapsed = hasBody && (manualExpanded !== null ? !manualExpanded : handedOff);
  const bodyId = `ws-agent-shift-body-${workId}-${agent.id}`;

  const agentKey = `agent:${workId}:${agent.id}`;
  const agentSelected = activeSelectionKey === agentKey;
  const duration = formatDurationMs(agentDurationMs(agent));
  const summary = resolveAgentShiftSummary(agent, handedOff);
  const briefItems = isCollapsed
    ? buildAgentShiftBrief({ agent, findings, calls, thinkings, handedOff })
    : undefined;
  const openAgent = () =>
    read({
      kind: "agent",
      workId,
      agent,
      toolCalls: calls,
      findings,
    });

  return (
    <div
      className={`ws-agent-shift${isCollapsed ? " is-collapsed" : ""}${handedOff ? " is-handed-off" : ""}`}
      data-agent-id={agent.id}
      data-collapsed={isCollapsed ? "true" : "false"}
    >
      <div className={`ws-agent-shift-header${agentSelected ? " is-selected" : ""}`}>
        {hasBody && (
          <button
            type="button"
            className="ws-agent-shift-toggle"
            aria-expanded={!isCollapsed}
            aria-controls={bodyId}
            aria-label={isCollapsed ? "展开角色输出内容" : "折叠角色输出内容"}
            title={isCollapsed ? "展开输出内容" : "折叠输出内容"}
            onClick={() => setManualExpanded(isCollapsed)}
          >
            <ChevronRight size={13} className="ws-agent-shift-chevron" />
          </button>
        )}
        <div
          role="button"
          tabIndex={0}
          className={`ws-agent-shift-head${agentSelected ? " is-selected" : ""}${hasBody ? " has-toggle" : ""}`}
          aria-current={agentSelected ? "true" : undefined}
          onClick={openAgent}
          onKeyDown={(event) => handleInteractiveKeyDown(event, openAgent)}
        >
          <div className="ws-agent-shift-top">
            <span className={`ws-tool-status-dot ${agentStatusClass(agent)}`} />
            <span className="ws-agent-shift-name">{agent.agent_type}</span>
            {handedOff ? (
              <span
                className="ws-agent-shift-handoff-tag"
                title={handoffTargetLabel ? `已交接至 ${handoffTargetLabel}` : "已交接给后续角色"}
              >
                已交接
              </span>
            ) : (() => {
              const badge = HANDOFF_STATUS_BADGES[String(agent.status || "").toUpperCase()];
              if (!badge) return null;
              return (
                <span className={`ws-agent-shift-handoff-tag ${badge.className}`}>
                  {badge.label}
                </span>
              );
            })()}
            <span className="ws-agent-shift-meta">
              {thinkings.length > 0 && `${thinkings.length} 次思考`}
              {thinkings.length > 0 && calls.length > 0 && " · "}
              {calls.length > 0 && `${calls.length} 次调用`}
              {findings.length > 0 && ` · ${findings.length} 条发现`}
              {duration && ` · ${duration}`}
            </span>
            <ArrowUpRight size={13} className="ws-agent-shift-open-icon" />
          </div>
          {isCollapsed && briefItems ? (
            <div className="ws-agent-shift-brief">
              {briefItems.map((item) => (
                <div key={item.kind} className="ws-agent-shift-brief-row" title={item.title || item.text}>
                  <span
                    className={`ws-agent-shift-brief-label${item.kind === "finding" ? " is-finding" : ""}${item.kind === "error" ? " is-error" : ""}`}
                  >
                    {item.label}
                  </span>
                  <span
                    className={`ws-agent-shift-brief-text${item.kind === "actions" ? " is-actions" : ""}`}
                  >
                    {item.text}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="ws-agent-shift-summary-wrap" title={summary.full}>
              <ActivityMarkdown className="ws-agent-shift-intent" content={summary.preview} />
            </div>
          )}
        </div>
      </div>

      {hasBody && !isCollapsed && (
        <div id={bodyId} className="ws-agent-shift-items">
          {hiddenCount > 0 && (
            <button
              type="button"
              className="ws-activity-more"
              onClick={() => setShowAll(true)}
            >
              展开此前 {hiddenCount} 条思考与调用
            </button>
          )}
          {visibleEntries.map((entry) => {
            if (entry.kind === "thinking") {
              const key = `thinking:${workId}:${entry.item.id}`;
              return (
                <ThinkingRow
                  key={entry.item.id}
                  workId={workId}
                  item={entry.item}
                  selected={activeSelectionKey === key}
                  showIteration
                  read={read}
                />
              );
            }
            const call = entry.call;
            const key = `toolCall:${workId}:${call.id}`;
            const selected = activeSelectionKey === key;
            const dur = formatDurationMs(call.duration_ms);
            return (
              <button
                key={call.id}
                type="button"
                className={`ws-tool-row${selected ? " is-selected" : ""}`}
                aria-current={selected ? "true" : undefined}
                onClick={() => read({ kind: "toolCall", workId, call })}
              >
                <span className={`ws-tool-status-dot ${toolStatusClass(call)}`} />
                <Terminal size={12} className="shrink-0 text-ink-3" />
                <span className="ws-tool-name">{call.tool}</span>
                <span className="ws-tool-args">
                  {call.arguments_preview || call.result_summary || ""}
                </span>
                {dur && <span className="ws-tool-duration">{dur}</span>}
              </button>
            );
          })}
          {findings.map((finding) => (
            <FindingRow
              key={finding.id}
              workId={workId}
              finding={finding}
              selected={activeSelectionKey === `finding:${workId}:${finding.id}`}
              read={read}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function WorkActivityStream({
  work,
  projects,
  timeline,
  notices,
  finished,
  activeSelectionKey,
  read,
  requestLinks,
  taskLinkRenderer,
}: {
  work: WorkSnapshot;
  projects?: WorkProject[];
  timeline?: WorkTimeline;
  notices: WorkMessage[];
  finished: boolean;
  activeSelectionKey?: string;
  read: Read;
  requestLinks?: ReactNode;
  taskLinkRenderer: (task: WorkTask) => ReactNode;
}) {
  const steps = workSteps(work, notices);

  const summary = timeline?.summary;
  const elapsedText =
    summary?.elapsed_seconds != null
      ? formatDurationSeconds(summary.elapsed_seconds)
      : undefined;
  const tokens = summary?.tokens ?? work.tokens;
  const workKey = `work:${work.id}`;
  const workSelected = activeSelectionKey === workKey;

  const objectives = timeline?.objectives ?? [];
  const findings = timeline?.findings ?? [];
  const agents = timeline?.agents ?? [];
  const toolCalls = timeline?.tool_calls ?? [];
  const thinkings = timeline?.thinking ?? [];
  const milestones = timeline?.milestones ?? [];

  const hasRichTimeline =
    Boolean(timeline) &&
    (agents.length > 0 ||
      toolCalls.length > 0 ||
      thinkings.length > 0 ||
      milestones.length > 0 ||
      findings.length > 0);

  const callsByAgent = new Map<number, WorkTimelineToolCall[]>();
  const orphanCalls: WorkTimelineToolCall[] = [];
  for (const call of toolCalls) {
    if (call.agent_id != null) {
      const list = callsByAgent.get(call.agent_id) ?? [];
      list.push(call);
      callsByAgent.set(call.agent_id, list);
    } else {
      orphanCalls.push(call);
    }
  }

  const thinkingsByAgent = new Map<number, WorkTimelineThinking[]>();
  const orphanThinkings: WorkTimelineThinking[] = [];
  for (const item of thinkings) {
    if (item.agent_id != null) {
      const list = thinkingsByAgent.get(item.agent_id) ?? [];
      list.push(item);
      thinkingsByAgent.set(item.agent_id, list);
    } else {
      orphanThinkings.push(item);
    }
  }

  const findingsByAgent = new Map<number, WorkTimelineFinding[]>();
  const orphanFindings: WorkTimelineFinding[] = [];
  for (const finding of findings) {
    if (finding.agent_id != null) {
      const list = findingsByAgent.get(finding.agent_id) ?? [];
      list.push(finding);
      findingsByAgent.set(finding.agent_id, list);
    } else {
      orphanFindings.push(finding);
    }
  }

  const visibleMilestones = milestones.filter(
    (m) => !["TOOL_CALL", "MOMENTUM_GRANT", "PHEROMONE_DECAY", "AGENT_THINKING"].includes(m.event_type),
  );

  const disclosureStats = [
    agents.length > 0 ? `${agents.length} 个 Agent` : null,
    thinkings.length > 0 ? `${thinkings.length} 次思考` : null,
    toolCalls.length > 0 ? `${toolCalls.length} 次工具调用` : null,
    findings.length > 0 ? `${findings.length} 条发现` : null,
    elapsedText || null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="ws-activity-shell">
      <div className="ws-activity-bar">
        <div className="ws-activity-title">
          <button
            type="button"
            className={`ws-activity-title-btn${workSelected ? " is-selected" : ""}`}
            aria-current={workSelected ? "true" : undefined}
            onClick={() => read({ kind: "work", id: work.id })}
          >
            <Activity size={13} className="shrink-0 text-accent" />
            <span>{work.spec.name}</span>
            <ArrowUpRight size={13} />
          </button>
          <Status value={work.status} />
          <span className="ws-activity-stage">{workProgressStage(work)}</span>
          {work.project_id != null && (
            <ProjectLink
              variant="pill"
              className="ws-activity-project"
              projectId={work.project_id}
              projectName={work.project_name}
              projects={projects}
            />
          )}
        </div>
        <div className="ws-activity-metrics">
          {summary && summary.objective_total > 0 && (
            <span>
              目标 {summary.objective_achieved}/{summary.objective_total}
            </span>
          )}
          {summary && summary.finding_count > 0 && (
            <span>发现 {summary.finding_count}</span>
          )}
          {summary && (summary.thinking_count ?? 0) > 0 && (
            <span>
              <Sparkles size={11} />
              {summary.thinking_count} 思考
            </span>
          )}
          {summary && summary.tool_call_count > 0 && (
            <span>
              <Terminal size={11} />
              {summary.tool_call_count} 步
            </span>
          )}
          {summary && summary.agent_count > 0 && (
            <span>
              <Cpu size={11} />
              {summary.active_agent_count > 0
                ? `${summary.active_agent_count}/${summary.agent_count} 活跃`
                : `${summary.agent_count} 班次`}
            </span>
          )}
          {elapsedText && (
            <span>
              <Clock3 size={11} />
              {elapsedText}
            </span>
          )}
          {tokens > 0 && <span>{tokens.toLocaleString()} Tokens</span>}
        </div>
      </div>

      {objectives.length > 0 && (
        <ul className="ws-objective-list" aria-label="任务目标进度">
          {objectives.map((obj) => {
            const achieved = obj.status === "ACHIEVED";
            const invalidated = obj.status === "INVALIDATED";
            return (
              <li key={obj.id}>
                {achieved ? (
                  <CheckCircle2 size={14} className="ws-objective-icon is-achieved" />
                ) : invalidated ? (
                  <XCircle size={14} className="ws-objective-icon is-invalidated" />
                ) : (
                  <CircleDot size={14} className="ws-objective-icon is-open" />
                )}
                <span>{obj.title}</span>
              </li>
            );
          })}
        </ul>
      )}

      <details className="ws-turn-trace ws-activity-disclosure" open={!finished}>
        <summary>
          <ChevronRight size={14} />
          <span>{hasRichTimeline ? "执行过程" : "执行记录"}</span>
          {disclosureStats && (
            <span className="ws-activity-disclosure-stats">{disclosureStats}</span>
          )}
        </summary>

        <div className="ws-activity-body">
          {hasRichTimeline ? (
            <>
              {work.spec.goal && (
                <ActivityMarkdown className="ws-activity-goal" content={work.spec.goal} />
              )}
              {!objectives.length && !!work.spec.acceptance?.length && (
                <div>
                  <h4 className="mb-1 text-xs font-semibold text-ink-2">完成条件</h4>
                  <ul className="list-disc pl-5 text-xs text-ink-2">
                    {work.spec.acceptance.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {requestLinks}

              {visibleMilestones.length > 0 && (() => {
                const latest = visibleMilestones[visibleMilestones.length - 1];
                return (
                  <details className="ws-milestone-disclosure">
                    <summary>
                      <ChevronRight size={13} className="ws-milestone-chevron" />
                      <span className="ws-milestone-summary-title">
                        调度与关键节点（{visibleMilestones.length}）
                      </span>
                      <span className="ws-milestone-summary-latest">
                        {milestoneTitle(latest.event_type, latest.message)}
                      </span>
                      <time>{formatConversationTime(latest.created_at, true) ?? "—"}</time>
                    </summary>
                    <div className="ws-milestone-list" aria-label="关键节点">
                      {visibleMilestones.map((ms) => {
                        const key = `milestone:${work.id}:${ms.id}`;
                        const selected = activeSelectionKey === key;
                        return (
                          <button
                            key={ms.id}
                            type="button"
                            className={`ws-milestone-row${selected ? " is-selected" : ""}`}
                            aria-current={selected ? "true" : undefined}
                            onClick={() => read({ kind: "milestone", workId: work.id, milestone: ms })}
                          >
                            <time>{formatConversationTime(ms.created_at, true) ?? "—"}</time>
                            <span>{milestoneTitle(ms.event_type, ms.message)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </details>
                );
              })()}

              {agents.map((agent, index) => {
                const handedOff = isAgentShiftHandedOff(agents, index);
                return (
                  <ShiftToolList
                    key={agent.id}
                    workId={work.id}
                    agent={agent}
                    thinkings={thinkingsByAgent.get(agent.id) ?? []}
                    calls={callsByAgent.get(agent.id) ?? []}
                    findings={findingsByAgent.get(agent.id) ?? []}
                    finished={finished}
                    handedOff={handedOff}
                    handoffTargetLabel={resolveHandoffTargetLabel(agents, index, handedOff)}
                    activeSelectionKey={activeSelectionKey}
                    read={read}
                  />
                );
              })}

              {(orphanThinkings.length > 0 || orphanCalls.length > 0 || orphanFindings.length > 0) && (
                <div className="ws-agent-shift-items">
                  {orphanThinkings.map((item) => (
                    <ThinkingRow
                      key={item.id}
                      workId={work.id}
                      item={item}
                      selected={activeSelectionKey === `thinking:${work.id}:${item.id}`}
                      read={read}
                    />
                  ))}
                  {orphanCalls.map((call) => {
                    const key = `toolCall:${work.id}:${call.id}`;
                    const selected = activeSelectionKey === key;
                    return (
                      <button
                        key={call.id}
                        type="button"
                        className={`ws-tool-row${selected ? " is-selected" : ""}`}
                        aria-current={selected ? "true" : undefined}
                        onClick={() => read({ kind: "toolCall", workId: work.id, call })}
                      >
                        <span className={`ws-tool-status-dot ${toolStatusClass(call)}`} />
                        <Terminal size={12} className="shrink-0 text-ink-3" />
                        <span className="ws-tool-name">{call.tool}</span>
                        <span className="ws-tool-args">
                          {call.arguments_preview || call.result_summary || ""}
                        </span>
                      </button>
                    );
                  })}
                  {orphanFindings.map((finding) => (
                    <FindingRow
                      key={finding.id}
                      workId={work.id}
                      finding={finding}
                      selected={activeSelectionKey === `finding:${work.id}:${finding.id}`}
                      read={read}
                    />
                  ))}
                </div>
              )}

              <div className="ws-activity-footer">
                {work.tasks.map((task) => (
                  <span key={task.id}>{taskLinkRenderer(task)}</span>
                ))}
                <button
                  type="button"
                  className="ws-text-link"
                  onClick={() => read({ kind: "work", id: work.id })}
                >
                  工作 #{work.id}
                  <ArrowUpRight size={13} />
                </button>
              </div>
            </>
          ) : (
            <div className="ws-trace-content">
              <strong>{work.spec.name}</strong> <Status value={work.status} />
              {work.spec.goal && <p>{work.spec.goal}</p>}
              {!!work.spec.acceptance?.length && (
                <>
                  <h4>完成条件</h4>
                  <ul>
                    {work.spec.acceptance.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </>
              )}
              {requestLinks}
              <ol className="ws-work-steps">
                {steps.map((s) => (
                  <li key={s.key}>
                    <time>{formatConversationTime(s.at, true)}</time>
                    <div>
                      {s.title}{" "}
                      {s.task && (
                        <>
                          {taskLinkRenderer(s.task)} <Status value={s.task.status} />
                        </>
                      )}
                      {s.detail && <p>{s.detail}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              {notices.map((m) => (
                <p key={m.id}>{m.content}</p>
              ))}
              <button
                type="button"
                className="ws-text-link"
                onClick={() => read({ kind: "work", id: work.id })}
              >
                工作 #{work.id}
                <ArrowUpRight size={13} />
              </button>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
