import { Fragment, type ReactNode } from "react";
import WorkSummary, { TaskLink } from "./WorkSummary";
import { transcriptTurns, type ReaderObject } from "./conversationTranscript";
import type { Catalog } from "./turnResults";
import { Copy, Paperclip } from "lucide-react";
import CopilotMarkdown from "../copilot/CopilotMarkdown";
import { copyToClipboard } from "../../utils/clipboard";
import { ActionPreview, Status } from "./WorkPrimitives";
import ConversationNotice, { conversationNotice } from "./ConversationNotice";
import { formatConversationTime } from "../../utils/conversationProgress";
import type { WorkAttachment, WorkProject, WorkState } from "../../api/chat";
import type { ResultKind, ResultRef, ResultScope } from "../../api/results";
import ProjectLink from "./ProjectLink";
export default function ChatMessages({
  data, projects, read, layout, catalog, activeSelectionKey,
  onWork,
  onResults,
  onPublish,
  canPublish,
  onRefresh,
  canDecideRequests = false,
  onOpenRequest,
}: {
  data: WorkState;
  projects?: WorkProject[];
  layout?: ReturnType<typeof transcriptTurns>;
  catalog?: Catalog;
  activeSelectionKey?: string;
  read?: (object: ReaderObject) => void;
  onWork: (id: number) => void;
  onResults: (scope: ResultScope, reference?: ResultRef) => void;
  onPublish: (file: WorkAttachment) => void;
  canPublish: boolean;
  onRefresh: () => void;
  canDecideRequests?: boolean;
  onOpenRequest?: (requestId: number) => void;
}) {
  const decisions = new Map(data.decisions?.map((decision) => [decision.message_id, decision]));
  const attachments = new Map(data.attachments.map((attachment) => [attachment.id, attachment]));
  const { turns, rounds, messageTurns, suppressed } = layout ?? transcriptTurns(data);
  const messages = data.messages.map(item => ({
    item, notice: conversationNotice(item, !read || suppressed.has(item.id) ? decisions.get(item.metadata.reply_to ?? 0) : undefined),
  }));
  const requestsInTimeline = new Set(messages.flatMap(({ item, notice }) => notice?.status === "SUBMITTED" ? [item.metadata.reply_to] : []));
  const linkedTasks = new Set((data.works ?? []).flatMap(work => work.tasks.map(task => task.id)));
  const otherTasks = (data.tasks ?? []).filter(task => !linkedTasks.has(task.id));
  function messageContent({ item, notice }: typeof messages[number], nested = false) {
        if (notice) return <ConversationNotice key={item.id} notice={notice} message={item} onOpenRequest={onOpenRequest} canDecideRequests={canDecideRequests} />;
        const decision = decisions.get(item.id);
        const hasRecord = read && decision && ((decision.resolution.status === "CREATED" && data.works.some(work => work.id === decision.resolution.work_id)) ||
          data.authorization_requests?.some(request => request.id === decision.resolution.request_id));
        const intent = hasRecord || requestsInTimeline.has(item.id) ? undefined : decision;
        const streaming = item.metadata.streaming && item.metadata.run_id === data.run?.id &&
          data.run?.status === "RUNNING" && data.run.desired_state === "RUNNING" && !data.run.completed_at;
        if (
          !streaming &&
          item.role === "assistant" &&
          !item.content.trim() &&
          !intent &&
          !item.metadata.attachment_ids?.length &&
          !item.metadata.interrupted
        ) {
          return null;
        }
        const time = formatConversationTime(item.created_at);
        return (
          <article key={item.id} id={`transcript-message-${item.id}`} data-turn-key={messageTurns.get(item.id)} tabIndex={-1} className={`wb-message is-${item.role}`}>
            {!nested && <div className="wb-message-author">
              {item.role === "user" ? (
                "你"
              ) : (
                <>
                  <span className="ws-assistant-mark">P</span>PenAI
                </>
              )}
              {item.role === "user" && item.metadata.delivery && (
                <small>
                  {item.metadata.delivery === "APPLIED" ? "已解析" : "已接收"}
                </small>
              )}
              {time && <time className="ws-message-time" dateTime={item.created_at}>{time}</time>}
            </div>}
            <CopilotMarkdown
              className="cp-markdown wb-chat-prose"
              onResultLink={(href) => {
                const url = new URL(href);
                const ref: ResultRef = {
                  kind: url.searchParams.get("kind") as ResultKind,
                  id: url.searchParams.get("id") || "",
                  project_id:
                    Number(url.searchParams.get("project_id")) || undefined,
                  work_id: Number(url.searchParams.get("work_id")) || undefined,
                };
                onResults({ project_id: ref.project_id ?? undefined, work_id: ref.work_id ?? undefined }, ref);
              }}
            >
              {item.content}
            </CopilotMarkdown>
            {streaming && <span className="wb-response-streaming" role="status"><span className="wb-live-dot" />正在回复</span>}
            {!streaming && item.metadata.interrupted && (
              <span className="mt-1 inline-flex items-center rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                回复已中断
              </span>
            )}
            {intent && (
              <div className="wb-intent-result">
                <span>{intent.decision.summary}</span>
                {intent.resolution.work_id && (
                  <button onClick={() => onWork(intent.resolution.work_id!)}>
                    查看工作 #{intent.resolution.work_id} →
                  </button>
                )}
                {intent.resolution.request_id && (
                  onOpenRequest ? (
                    <button
                      type="button"
                      onClick={() => onOpenRequest(intent.resolution.request_id!)}
                    >
                      授权申请 #{intent.resolution.request_id} ·{" "}
                      {canDecideRequests ? "前往核定 →" : "查看申请 →"}
                    </button>
                  ) : (
                    <small>
                      授权申请 #{intent.resolution.request_id}
                    </small>
                  )
                )}
                {intent.resolution.status === "CLARIFY" && (
                  <small>需要补充条件</small>
                )}
              </div>
            )}
            {item.metadata.attachment_ids?.map((id) => {
              const file = attachments.get(id);
              return file ? (
                <span className="wb-file" key={id}>
                  <a href={`/api/copilot/attachments/${id}/download`}>
                    <Paperclip size={13} />
                    {file.filename}
                  </a>
                  {canPublish && (
                    <button onClick={() => onPublish(file)}>发布到项目</button>
                  )}
                </span>
              ) : null;
            })}
            {!streaming && item.content && <div className="ws-message-tools">
              <button
                className="ws-icon"
                aria-label={`复制${item.role === "user" ? "消息" : "回复"}`}
                onClick={() => {
                  void copyToClipboard(item.content);
                }}
              >
                <Copy size={15} />
              </button>
            </div>}
          </article>
        );
  }
  const previous = new Map<string, ReactNode[]>();
  const conclusions = new Map<number, ReactNode>();
  const nestedIds = new Set<number>();
  for (const entry of [...messages].reverse()) {
    const { item, notice } = entry;
    const round = rounds.get(messageTurns.get(item.id) ?? "");
    if (!read || !round || item.role !== "assistant" || suppressed.has(item.id) || notice || item.metadata.streaming ||
        !(round.requests.length || round.works.length)) continue;
    nestedIds.add(item.id);
    const work = item.metadata.work_id
      ? round.works.find(work => work.id === item.metadata.work_id)
      : item.metadata.reply_to && round.works.length === 1 ? round.works[0] : undefined;
    const isConclusion = work && !item.metadata.interrupted && (item.metadata.work_status === "COMPLETED" ||
      (work.completed_at && Date.parse(item.created_at) >= Date.parse(work.completed_at)));
    if (isConclusion && !conclusions.has(work.id)) {
      conclusions.set(work.id, messageContent(entry, true));
    } else {
      const replies = previous.get(round.key) ?? [];
      replies.unshift(messageContent(entry, true));
      previous.set(round.key, replies);
    }
  }
  function recordsFor(anchor?: number) {
    return read && catalog && turns.get(anchor)?.filter(r => r.works.length || r.requests.length).map(records =>
      <WorkSummary key={records.key} records={records} data={data} projects={projects} read={read} catalog={catalog}
        activeSelectionKey={activeSelectionKey}
        previousReplies={previous.get(records.key)} conclusions={conclusions} />);
  }
  return <>
      {messages.map(entry => <Fragment key={entry.item.id}>
        {!(read && suppressed.has(entry.item.id)) && !nestedIds.has(entry.item.id) && messageContent(entry)}
        {recordsFor(entry.item.id)}
      </Fragment>)}
      {recordsFor()}
      {read && otherTasks.length > 0 && <section className="ws-loose-records" id="transcript-executions" tabIndex={-1}><h3>关联执行</h3>
        {otherTasks.map(task => (
          <p key={task.id} className="flex flex-wrap items-center gap-2">
            <TaskLink task={task} read={read} activeSelectionKey={activeSelectionKey} />
            <Status value={task.status} />
            {task.project_id != null && (
              <ProjectLink
                variant="pill"
                projectId={task.project_id}
                projectName={task.project_name}
                projects={projects}
              />
            )}
          </p>
        ))}</section>}
      {data.actions
        .filter((action) =>
          ["WAITING_APPROVAL", "UNCERTAIN"].includes(action.status),
        )
        .map((action) => (
          <ActionPreview key={action.id} action={action} onDone={onRefresh} />
        ))}
    </>;
}
