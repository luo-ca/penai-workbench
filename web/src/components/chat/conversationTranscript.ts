import type {
  ConversationAuthorization,
  WorkMessage,
  WorkSnapshot,
  WorkState,
  WorkTask,
  WorkTimelineAgent,
  WorkTimelineFinding,
  WorkTimelineMilestone,
  WorkTimelineThinking,
  WorkTimelineToolCall,
} from "../../api/chat";
import { conversationDate, stageLabel } from "../../utils/conversationProgress";
import type { ResultRef } from "../../api/results";
import type { TaskSection } from "../tabs/taskNavigation";
import { resultIdentity } from "./turnResults";

export type TaskWorkspaceTab = TaskSection;

export type ReaderObject =
  | { kind: "turnResults"; turn: string }
  | { kind: "projectResults" | "activity" }
  | { kind: "work" | "request"; id: number }
  | { kind: "task"; id: number; initialTab?: TaskWorkspaceTab }
  | { kind: "result"; reference: ResultRef; title?: string; turn?: string }
  | { kind: "toolCall"; workId: number; call: WorkTimelineToolCall }
  | { kind: "thinking"; workId: number; item: WorkTimelineThinking }
  | {
      kind: "agent";
      workId: number;
      agent: WorkTimelineAgent;
      toolCalls: WorkTimelineToolCall[];
      findings: WorkTimelineFinding[];
    }
  | { kind: "finding"; workId: number; finding: WorkTimelineFinding }
  | { kind: "milestone"; workId: number; milestone: WorkTimelineMilestone };

export function readerObjectKey(object?: ReaderObject): string | undefined {
  if (!object) return undefined;
  switch (object.kind) {
    case "turnResults":
      return `turnResults:${object.turn}`;
    case "projectResults":
    case "activity":
      return object.kind;
    case "work":
    case "request":
      return `${object.kind}:${object.id}`;
    case "task":
      return object.initialTab ? `task:${object.id}:${object.initialTab}` : `task:${object.id}`;
    case "result":
      return `result:${resultIdentity(object.reference)}`;
    case "toolCall":
      return `toolCall:${object.workId}:${object.call.id}`;
    case "thinking":
      return `thinking:${object.workId}:${object.item.id}`;
    case "agent":
      return `agent:${object.workId}:${object.agent.id}`;
    case "finding":
      return `finding:${object.workId}:${object.finding.id}`;
    case "milestone":
      return `milestone:${object.workId}:${object.milestone.id}`;
  }
}

export const requestLabel = (request: ConversationAuthorization) => {
  if (request.admission_status === "NEEDS_INPUT") return "等待补充条件";
  return ({ PENDING: "等待管理员审批", APPROVED: "已批准", REJECTED: "已拒绝" })[request.status] ?? request.status;
};

export interface TurnRecords {
  key: string;
  title: string;
  works: WorkSnapshot[];
  requests: ConversationAuthorization[];
}

export function transcriptTurns(data: WorkState) {
  const turns = new Map<number | undefined, TurnRecords[]>();
  const rounds = new Map<string, TurnRecords>();
  const messageTurns = new Map<number, string>();
  const suppressed = new Set<number>();
  const requestIds = new Set((data.authorization_requests ?? []).map(r => r.id));
  const workIds = new Set((data.works ?? []).map(w => w.id));
  const decisions = new Map(data.decisions.map(d => [d.message_id, d]));
  const workAnchors = new Map<number, number>();
  const requestAnchors = new Map<number, number>();
  const messages = new Set(data.messages.map(m => m.id));
  const turnEnd = new Map<number, number>();
  let origin: number | undefined;
  for (const message of data.messages) {
    if (message.role === "user") origin = message.id;
    if (origin !== undefined) {
      turnEnd.set(origin, message.id);
      const replyTurn = message.metadata.reply_to && messageTurns.get(message.metadata.reply_to);
      messageTurns.set(message.id, replyTurn || `message-${origin}`);
    }
  }
  for (const decision of data.decisions) {
    const { work_id, request_id } = decision.resolution;
    if (work_id && (!workAnchors.has(work_id) || decision.resolution.status === "CREATED")) workAnchors.set(work_id, decision.message_id);
    if (request_id && !requestAnchors.has(request_id)) requestAnchors.set(request_id, decision.message_id);
  }
  const legacyReceipts = new Set<number>();
  for (const message of data.messages) {
    if (message.role !== "assistant") continue;
    const meta = message.metadata;
    const requestId = meta.authorization_notice?.request_id ??
      (meta.reply_to && !meta.streaming && !legacyReceipts.has(meta.reply_to) && decisions.get(meta.reply_to)?.resolution.status === "PENDING_AUTHORIZATION"
        ? decisions.get(meta.reply_to)?.resolution.request_id : undefined);
    if (requestId && requestIds.has(requestId)) {
      suppressed.add(message.id);
      if (meta.reply_to) legacyReceipts.add(meta.reply_to);
      if (!requestAnchors.has(requestId)) requestAnchors.set(requestId, meta.reply_to ?? message.id);
    }
    if (meta.system_notice && meta.work_id && workIds.has(meta.work_id)) {
      suppressed.add(message.id);
      if (!workAnchors.has(meta.work_id)) workAnchors.set(meta.work_id, message.id);
    }
  }
  function turn(id: number | undefined, fallback: string, title: string) {
    const key = id === undefined ? fallback : messageTurns.get(id) ?? `message-${id}`;
    let records = rounds.get(key);
    if (!records) {
      records = { key, title, requests: [], works: [] };
      rounds.set(key, records);
      const anchor = id && messages.has(id) ? (turnEnd.get(id) ?? id) : undefined;
      const bucket = turns.get(anchor) ?? [];
      bucket.push(records);
      turns.set(anchor, bucket);
    }
    return records;
  }
  for (const message of data.messages) {
    if (message.role === "user") turn(message.id, "", message.content);
  }
  const requestForWork = new Map<number, number>();
  for (const request of data.authorization_requests ?? []) {
    const anchor = requestAnchors.get(request.id);
    if (request.work_id) {
      requestForWork.set(request.work_id, request.id);
      if (anchor) workAnchors.set(request.work_id, anchor);
    }
    turn(anchor, `request-${request.id}`, request.brief?.name ?? `授权申请 #${request.id}`).requests.push(request);
  }
  for (const work of [...(data.works ?? [])].reverse()) {
    const request = requestForWork.get(work.id);
    turn(workAnchors.get(work.id) ?? (work.parent_id ? workAnchors.get(work.parent_id) : undefined),
      request ? `request-${request}` : `work-${work.id}`, work.spec.name).works.push(work);
  }
  for (const message of data.messages) {
    if (message.role !== "assistant" || message.metadata.work_id == null) continue;
    const anchor = workAnchors.get(message.metadata.work_id);
    const key = anchor === undefined ? undefined : messageTurns.get(anchor);
    if (key) messageTurns.set(message.id, key);
  }
  return { turns, rounds, messageTurns, suppressed, latestUserTurn: origin === undefined ? undefined : messageTurns.get(origin) };
}

export function requestMessages(data: WorkState, id: number) {
  const origin = data.decisions.find(d => d.resolution.request_id === id)?.message_id;
  return data.messages.filter(m => m.role === "assistant" &&
    (m.metadata.authorization_notice?.request_id === id || (origin != null && m.metadata.reply_to === origin)));
}

type Step = { key: string; at: string; title: string; detail?: string; task?: WorkTask };
const eventTitles: Record<string, string> = {
  "work.created": "任务已建立", "work.dispatched": "已开始执行", "work.paused": "执行暂停",
  "work.completed": "工作收口", "work.failed": "执行失败", "work.cancelled": "执行停止",
  "work.authorization_revoked": "授权已撤销", "work.revised": "任务要求已更新", "work.command": "已收到工作状态变更请求",
};
export function workSteps(work: WorkSnapshot, notices: WorkMessage[]): Step[] {
  const steps = new Map<string, Step>();
  for (const event of [...(work.earlier_events ?? []), ...(work.events ?? [])]) {
    const title = event.type === "work.stage_changed" && typeof event.data.stage === "string"
      ? stageLabel(event.data.stage) : eventTitles[event.type];
    if (!title) continue;
    const detail = typeof event.data.reason === "string" ? event.data.reason :
      typeof event.data.failed === "number" && typeof event.data.tasks === "number"
        ? `共 ${event.data.tasks} 次执行，${event.data.failed} 次失败` : undefined;
    steps.set(`event-${event.id}`, { key: `event-${event.id}`, at: event.created_at, title, detail });
  }
  if (!steps.size && work.created_at) steps.set("created", { key: "created", at: work.created_at, title: "任务已建立" });
  for (const task of work.tasks) {
    if (task.started_at) steps.set(`start-${task.id}`, { key: `start-${task.id}`, at: task.started_at, title: "开始执行", task });
    if (task.completed_at || !task.started_at) steps.set(`task-${task.id}`, {
      key: `task-${task.id}`, at: task.completed_at ?? "", title: task.completed_at ? "执行结束" : "关联执行", task,
    });
  }
  if (!work.events?.length) for (const notice of notices) steps.set(`notice-${notice.id}`, {
    key: `notice-${notice.id}`, at: notice.created_at, title: notice.content,
  });
  const sorted = Array.from(steps.values()).sort((a,b) =>
    (conversationDate(a.at)?.getTime() ?? Infinity) - (conversationDate(b.at)?.getTime() ?? Infinity));
  return sorted.filter((step, i) => !i || step.title !== sorted[i-1].title || step.detail !== sorted[i-1].detail ||
    step.task?.id !== sorted[i-1].task?.id);
}
