import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArchiveRestore,
  ArrowDown,
  Files,
  Trash2,
} from "lucide-react";
import { Spinner, toast, useConfirm } from "../../ui";
import api from "../../api/client";
import { apiErrorMessage } from "../../api/errors";
import {
  cancelQueuedMessage,
  controlWork,
  deleteConversation,
  executeQueuedMessage,
  newConversation,
  sendWorkMessage,
  stopConversationExecution,
  updateConversation,
  type ContextRef,
  type MessageExecutionMode,
  type WorkAttachment,
  type WorkBootstrap,
  type WorkState,
  type WorkTask,
} from "../../api/chat";
import {
  refreshConversation,
  removeConversationStore,
  useChatConversation,
} from "../../context/ChatStore";
import {
  clearChatDraft,
  draftGeneration,
  useChatDraft,
} from "../../context/ChatDrafts";
import { STATE_LABELS } from "./WorkPrimitives";
import ChatComposer from "./ChatComposer";
import ChatMessages from "./ChatMessages";
import ChatInspector, { type InspectorMode } from "./ChatInspector";
import PaneResizer from "./PaneResizer";
import { readerObjectKey, transcriptTurns, type ReaderObject, type TurnRecords } from "./conversationTranscript";
import { getTaskNavItems } from "../tabs/taskNavigation";
import useConversationScroll from "./useConversationScroll";
import ChatOutputContext from './ChatOutputContext';
import { useResizablePane } from "../../hooks/useResizablePane";
import type { ResultQuery, ResultRef, ResultScope, ResultView } from "../../api/results";
import { forWorks, resultIdentity, useResultCatalog } from "./turnResults";
import { conversationResults } from "../../utils/conversationResults";
import {
  hasMultipleConversationProjects,
  resolveConversationProject,
} from "../../utils/projectNavigation";
import ProjectLink from "./ProjectLink";

const WB_INSPECTOR_WIDTH_KEY = "penai_chat_inspector_width";

function resolvePrimaryShortcutTask(
  activeTurn?: TurnRecords,
  data?: WorkState,
): { task: WorkTask; hasProject: boolean } | undefined {
  if (!data) return undefined;
  if (activeTurn) {
    for (let i = activeTurn.works.length - 1; i >= 0; i -= 1) {
      const work = activeTurn.works[i];
      if (work.tasks.length > 0) {
        const task = work.tasks[work.tasks.length - 1];
        return { task, hasProject: Boolean(task.project_id ?? work.project_id) };
      }
    }
  }
  for (const work of data.works) {
    if (work.tasks.length > 0) {
      const task = work.tasks[work.tasks.length - 1];
      return { task, hasProject: Boolean(task.project_id ?? work.project_id) };
    }
  }
  const fallbackTask = data.tasks?.[0];
  if (!fallbackTask) return undefined;
  return {
    task: fallbackTask,
    hasProject: Boolean(fallbackTask.project_id ?? data.conversation.project_id),
  };
}
export {
  Status,
  STATE_LABELS,
  ActionPreview,
  ValueView,
} from "./WorkPrimitives";
interface Props {
  draftKey?: string;
  initialResultRef?: ResultRef;
  bootstrap: WorkBootstrap;
  conversationId?: number;
  initialProjectId?: number;
  initialAssessmentRoundId?: number;
  initialGoal?: string;
  context?: ContextRef[];
  onConversation: (id: number) => void;
  onDeleted?: (id: number) => void;
  onOpenRequest?: (requestId: number) => void;
}
export default function ChatWorkspace({
  draftKey,
  bootstrap,
  conversationId,
  initialProjectId,
  initialAssessmentRoundId,
  initialGoal = "",
  initialResultRef,
  context = [],
  onConversation,
  onDeleted,
  onOpenRequest,
}: Props) {
  const ownKey = useId();
  const key =
    draftKey ||
    (conversationId ? `conversation-${conversationId}` : `draft-${ownKey}`);
  const [draft, patch] = useChatDraft(key, {
    input: initialGoal,
    attachments: [],
    projectId: initialProjectId,
    assessmentRoundId: initialAssessmentRoundId,
    resultContext: initialResultRef,
  });
  const state = useChatConversation(conversationId);
  const confirm = useConfirm();
  const [reader, setReader] = useState<{ key: string; stack: ReaderObject[] }>();
  const stack = reader?.key === key ? reader.stack : [];
  const selected = stack[stack.length - 1];
  const details = !!selected;
  const activeSelectionKey = readerObjectKey(selected);
  const [inspectorModeOverride, setInspectorModeOverride] = useState<InspectorMode | null>(null);
  const inspectorMode: InspectorMode =
    inspectorModeOverride ?? (selected?.kind === "task" ? "modal" : "side");
  const toggleInspectorMode = () => {
    setInspectorModeOverride(inspectorMode === "modal" ? "side" : "modal");
  };
  const inspectorPane = useResizablePane({
    storageKey: WB_INSPECTOR_WIDTH_KEY,
    defaultWidth: 480,
    minWidth: 360,
    maxWidth: 920,
    side: "right",
    disabled: !details || inspectorMode === "modal",
  });
  const [result, setResult] = useState<ResultView & { contextKey: string }>();
  const [controlling, setControlling] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [postingMode, setPostingMode] = useState<MessageExecutionMode>();
  const [queuedBusyId, setQueuedBusyId] = useState<number | null>(null);
  const [deletingArchived, setDeletingArchived] = useState(false);
  const isAdmin = bootstrap.user.role === "admin" || !!bootstrap.user.is_default_admin;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const messageTrigger = useRef<HTMLButtonElement | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const readerScroll = useRef(0);
  const mounted = useRef(true);
  const submitting = useRef(false);
  const uploading = useRef(false);
  const creating = useRef<Promise<number>>();
  const run = state.data?.run;
  const active = !!run && !run.completed_at;
  const runExecuting =
    active &&
    ["QUEUED", "RUNNING", "WAITING_WORK", "PAUSING", "CANCELLING"].includes(run.status);
  const activeWorks = (state.data?.works ?? []).filter(
    (w) =>
      !w.completed_at &&
      (["QUEUED", "RUNNING", "PAUSING", "CANCELLING"].includes(w.status) ||
        (w.status === "WAITING_TIMER" && w.stage === "WAITING_CYCLE")),
  );
  const executing = runExecuting || activeWorks.length > 0;
  const cancelling =
    executing &&
    (!runExecuting || run?.status === "CANCELLING") &&
    activeWorks.every((w) => w.status === "CANCELLING");
  const canStop = runExecuting || activeWorks.some((w) => w.can_control !== false);
  const queuedMessages = state.data?.queued_messages ?? [];
  const archived = state.data?.conversation.status === "ARCHIVED";
  const disabled =
    !!state.revoked ||
    !!archived ||
    state.loading ||
    (!!conversationId && !state.data);
  const projectId = state.revoked ? undefined : state.data ? state.data.conversation.project_id ?? undefined : draft.projectId;
  const project = bootstrap.projects.find((item) => item.id === projectId);
  const headerProject = state.revoked
    ? undefined
    : resolveConversationProject(state.data, draft.projectId, bootstrap.projects);
  const assessmentRoundId = conversationId ? state.data?.conversation.assessment_round_id ?? undefined : draft.assessmentRoundId;
  const resultDecision = [...(state.data?.decisions || [])].reverse().find(
    (decision) => decision.resolution.status === "QUERIED_RESULTS",
  );
  const resultContextKey = `${key}:${projectId ?? ""}:${assessmentRoundId ?? ''}:${resultDecision?.message_id ?? ""}`;
  const defaultResult = state.loading || state.revoked ? undefined
    : !resultDecision && context.filter(ref => ref.kind === 'task').length === 1
      ? { scope: { project_id: projectId ?? undefined, task_id: Number(context.find(ref => ref.kind === 'task')!.id) } }
      : conversationResults(projectId, conversationId, resultDecision);
  const resultView = result?.contextKey === resultContextKey ? result : defaultResult;
  const empty = !state.data?.messages.length && !state.loading && !state.data?.works.length && !state.data?.authorization_requests?.length;
  const progressEntries: [string, string][] = [];
  for (const work of state.data?.works ?? []) {
    progressEntries.push([`transcript-work-${work.id}`, JSON.stringify([work.status, work.stage, work.reason,
      work.last_event_id, work.tasks.map(task => [task.id, task.status])])]);
  }
  for (const request of state.data?.authorization_requests ?? []) {
    progressEntries.push([`transcript-request-${request.id}`, JSON.stringify([request.status, request.admission_status])]);
  }
  const layout = useMemo(() => state.data && !state.revoked ? transcriptTurns(state.data) : undefined, [state.data, state.revoked]);
  const rounds = Array.from(layout?.rounds.values() ?? []);
  const [selection, setSelection] = useState<{ conversation: string; turn: string }>();
  const activeTurn = (selection?.conversation === key && layout?.rounds.get(selection.turn)) ||
    layout?.rounds.get(layout.latestUserTurn ?? "") || rounds[rounds.length - 1];
  const shortcutTarget = state.revoked
    ? undefined
    : resolvePrimaryShortcutTask(activeTurn, state.data);
  const catalog = useResultCatalog(state.data?.works.length && !state.revoked ? conversationId : undefined,
    assessmentRoundId, JSON.stringify(progressEntries));
  useEffect(() => {
    if (!draft.resultTurn || !draft.resultContext || !catalog.loaded) return;
    const ids = layout?.rounds.get(draft.resultTurn)?.works.map(work => work.id) ?? [];
    const ref = draft.resultContext;
    if (!forWorks(catalog.items, ids).some(item => resultIdentity(item.ref) === resultIdentity(ref))) {
      patch({ resultTurn: undefined, resultTitle: undefined, resultContext: undefined });
    }
  }, [catalog, draft.resultContext, draft.resultTurn, layout, patch]);
  const count = activeTurn ? forWorks(catalog.items, activeTurn.works.map(w => w.id)).length : 0;
  const deliveriesVersion = JSON.stringify(catalog.items.map(item => [resultIdentity(item.ref), item.title, item.verification, item.summary]));
  const version = JSON.stringify([state.streamVersion, state.data?.last_event_id, state.data?.messages.length,
    run?.status, progressEntries, deliveriesVersion, state.data?.tasks.map(task => [task.id, task.status])]);
  const { listRef, unread, loadingOlder, showUpdate, jumpToLatest, onScroll, loadOlder } = useConversationScroll(
    conversationId, state.data?.oldest_message_id ?? state.data?.messages[0]?.id, version, progressEntries,
  );
  useEffect(() => {
    mounted.current = true;
    const reset = () => {
      mounted.current = false;
    };
    window.addEventListener("chat:reset", reset);
    return () => {
      mounted.current = false;
      window.removeEventListener("chat:reset", reset);
    };
  }, []);
  useEffect(() => {
    if (state.revoked) {
      clearChatDraft(key);
      setReader(undefined);
      setResult(undefined);
      window.dispatchEvent(
        new CustomEvent("chat:revoked", { detail: conversationId }),
      );
    }
  }, [state.revoked, key]);
  useEffect(() => {
    if (
      state.data?.conversation.project_id != null &&
      state.data.conversation.project_id !== draft.projectId
    )
      patch({ projectId: state.data.conversation.project_id });
  }, [state.data?.conversation.project_id]);
  const refresh = () => {
    if (conversationId) void refreshConversation(conversationId);
  };
  const read = (object: ReaderObject, replaceRoot = false) => {
    if (!details) readerScroll.current = listRef.current?.scrollTop ?? 0;
    if (!details || replaceRoot) returnFocus.current = messageTrigger.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    messageTrigger.current = null;
    if (replaceRoot || object.kind === "task") setInspectorModeOverride(null);
    setReader(prev => ({
      key,
      stack: replaceRoot ? [object] : [...(prev?.key === key ? prev.stack : []), object],
    }));
  };
  const openFromTranscript = (object: ReaderObject) => read(object, true);
  const back = () => {
    if (stack.length > 1) setReader({ key, stack: stack.slice(0, -1) });
    else closeDetails();
  };
  const openResults = (scope: ResultScope, reference?: ResultRef, filters?: ResultQuery) => {
    setResult({ scope, reference, filters, contextKey: resultContextKey });
    if (reference) read({ kind: "result", reference });
    else if (selected?.kind !== "projectResults") read({ kind: "projectResults" });
  };
  const openWork = (id: number) => read({ kind: "work", id });
  const closeDetails = () => {
    setReader(undefined);
    setInspectorModeOverride(null);
    const target = returnFocus.current;
    window.requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = readerScroll.current;
      (target?.isConnected && target !== document.body ? target : detailTrigger.current)?.focus({ preventScroll: true });
    });
  };
  const getConversation = async () => {
    if (conversationId) return conversationId;
    if (draft.conversationId) return draft.conversationId;
    if (draft.creating) return draft.creating;
    if (creating.current) return creating.current;
    const generation = draftGeneration();
    const request = newConversation(draft.projectId, draft.assessmentRoundId).then((conv) => {
      if (draftGeneration() === generation) patch({ conversationId: conv.id });
      return conv.id;
    });
    creating.current = request;
    patch({ creating: request });
    try {
      return await request;
    } finally {
      creating.current = undefined;
      if (draftGeneration() === generation) patch({ creating: undefined });
    }
  };
  const submit = async (mode?: MessageExecutionMode) => {
    if (
      submitting.current ||
      uploading.current ||
      draft.posting ||
      draft.uploading ||
      !draft.input.trim() ||
      disabled ||
      !bootstrap.model_access
    )
      return;
    submitting.current = true;
    setPostingMode(mode);
    patch({ posting: true });
    const generation = draftGeneration();
    try {
      const id = await getConversation();
      if (draftGeneration() !== generation) return;
      const refs: ContextRef[] = [
        ...context,
        ...(resultView?.scope.task_id ? [{ kind: 'task' as const, id: resultView.scope.task_id }] : []),
        ...(draft.resultContext?.task_id ? [{ kind: 'task' as const, id: draft.resultContext.task_id }] : []),
        ...(draft.resultContext
          ? [{ kind: draft.resultContext.kind, id: Number(draft.resultContext.id) }]
          : []),
      ];
      const fingerprint = JSON.stringify([
        draft.input.trim(),
        draft.attachments.map((file) => file.id),
        refs,
        mode ?? "AUTO",
      ]);
      const pending =
        draft.pending?.fingerprint === fingerprint
          ? draft.pending
          : { fingerprint, id: crypto.randomUUID() };
      patch({ pending });
      const response = (await sendWorkMessage(
        id,
        draft.input.trim(),
        draft.attachments.map((file) => file.id),
        refs,
        pending.id,
        mode,
      )) as { queued?: boolean } | undefined;
      if (draftGeneration() !== generation) return;
      patch({
        input: "",
        attachments: [],
        resultContext: undefined,
        resultTitle: undefined,
        resultTurn: undefined,
        pending: undefined,
      });
      if (mode === "QUEUE" && response?.queued) {
        toast.success("已加入待执行队列");
      } else {
        jumpToLatest();
      }
      window.dispatchEvent(new Event("chat:usage"));
      if (!conversationId && mounted.current) onConversation(id);
      await refreshConversation(id);
      if (mounted.current) inputRef.current?.focus();
    } catch (error) {
      if (draftGeneration() === generation)
        toast.error(apiErrorMessage(error, "消息发送失败，内容已保留"));
    } finally {
      submitting.current = false;
      setPostingMode(undefined);
      if (draftGeneration() === generation) patch({ posting: false });
    }
  };
  const upload = async (files: FileList | null) => {
    if (
      !files?.length ||
      disabled ||
      submitting.current ||
      uploading.current ||
      draft.posting ||
      draft.uploading
    )
      return;
    if (files.length + draft.attachments.length > 10) {
      toast.warning("每条消息最多添加 10 个附件");
      return;
    }
    uploading.current = true;
    patch({ uploading: true });
    const generation = draftGeneration();
    try {
      const id = await getConversation();
      for (const file of Array.from(files)) {
        if (draftGeneration() !== generation) return;
        const body = new FormData();
        body.append("file", file);
        const { data } = await api.post<WorkAttachment>(
          `/api/copilot/conversations/${id}/attachments`,
          body,
        );
        if (draftGeneration() !== generation) return;
        patch((current) => ({ attachments: [...current.attachments, data] }));
        if (data.parse_status === "FAILED")
          toast.warning(`${data.filename} 解析失败，可移除后重新上传`);
      }
    } catch (error) {
      if (draftGeneration() === generation)
        toast.error(
          apiErrorMessage(error, "附件上传失败，已成功上传的附件已保留"),
        );
    } finally {
      uploading.current = false;
      if (draftGeneration() === generation) patch({ uploading: false });
    }
  };
  const control = async (command: string) => {
    if (!run || controlling || state.revoked) return;
    setControlling(true);
    try {
      await controlWork(run.id, command);
      refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, "控制指令未送达"));
    } finally {
      setControlling(false);
    }
  };
  const stopExecution = async () => {
    const targetId = conversationId ?? draft.conversationId;
    if (!targetId || stopping || state.revoked) return;
    setStopping(true);
    try {
      const res = await stopConversationExecution(targetId);
      await refreshConversation(targetId);
      if (res.paused_queue_count > 0) {
        toast.info(`已终止当前执行，${res.paused_queue_count} 条排队消息已暂停`);
      }
    } catch (error) {
      toast.error(apiErrorMessage(error, "终止任务失败"));
    } finally {
      setStopping(false);
    }
  };
  const handleExecuteQueued = async (queuedId: number) => {
    const targetId = conversationId ?? draft.conversationId;
    if (!targetId || queuedBusyId != null || state.revoked) return;
    setQueuedBusyId(queuedId);
    try {
      await executeQueuedMessage(targetId, queuedId);
      jumpToLatest();
      await refreshConversation(targetId);
    } catch (error) {
      toast.error(apiErrorMessage(error, "立即执行失败"));
    } finally {
      setQueuedBusyId(null);
    }
  };
  const handleCancelQueued = async (queuedId: number) => {
    const targetId = conversationId ?? draft.conversationId;
    if (!targetId || queuedBusyId != null || state.revoked) return;
    setQueuedBusyId(queuedId);
    try {
      await cancelQueuedMessage(targetId, queuedId);
      await refreshConversation(targetId);
    } catch (error) {
      toast.error(apiErrorMessage(error, "移除排队消息失败"));
    } finally {
      setQueuedBusyId(null);
    }
  };
  const publish = async (file: WorkAttachment) => {
    if (!project) return;
    if (
      !(await confirm({
        title: `将“${file.filename}”发布到项目？`,
        description: `“${project.name}”的全部成员将能读取完整文件。发布后，项目材料独立保留。`,
        confirmText: "发布到项目",
      }))
    )
      return;
    try {
      await api.post(`/api/copilot/projects/${project.id}/materials`, {
        attachment_id: file.id,
        confirmed: true,
      });
      toast.success("已发布为项目共享材料");
    } catch (error) {
      toast.error(apiErrorMessage(error, "材料发布失败"));
    }
  };
  return (
    <div
      className={`wb-chat-layout${empty && !conversationId ? " is-new-chat" : ""}${details ? " is-inspecting" : ""}`}
    >
      <section className="wb-chat" aria-label="Copilot 工作对话">
        <header className="wb-chat-header">
          <div className="ws-chat-heading">
            {headerProject && (
              <ProjectLink
                variant="header"
                className="ws-header-project"
                projectId={headerProject.id}
                projectName={headerProject.name}
              />
            )}
            <h2 title={state.data?.conversation.title}>{state.data?.conversation.title || "PenAI Copilot"}</h2>
          </div>
          <div className="wb-actions">
            {rounds.length > 1 && <select className="ws-turn-select" aria-label="选择对话轮次"
              value={activeTurn?.key} onChange={e => {
                const turn = e.currentTarget.value;
                setSelection({ conversation: key, turn });
                if (selected?.kind === "turnResults") setReader({ key, stack: [{ kind: "turnResults", turn }] });
              }}>
              {rounds.map((r,i) => <option key={r.key} value={r.key}>第 {i + 1} 轮 · {r.title}</option>)}
            </select>}
            <button ref={detailTrigger} aria-label="本轮成果" aria-expanded={selected?.kind === "turnResults"}
              disabled={!!state.revoked} onClick={event => {
                messageTrigger.current = event.currentTarget;
                if (selected?.kind === "turnResults") closeDetails();
                else read({ kind: "turnResults", turn: activeTurn?.key ?? "" });
              }}>
              <Files size={16} /><span>本轮成果</span>
              <small>{activeTurn?.works.length && !catalog.loaded ? "…" : count}</small>
            </button>
          </div>
        </header>
        {shortcutTarget && (
          <div className="ws-task-shortcuts-dock" data-task-id={shortcutTarget.task.id}>
            <div className="ws-task-shortcuts" role="navigation" aria-label="任务执行详情视图">
              {getTaskNavItems(shortcutTarget.hasProject).map(({ value: tab, label, icon: Icon }) => {
                const selected =
                  activeSelectionKey === `task:${shortcutTarget.task.id}:${tab}` ||
                  (tab === "overview" && activeSelectionKey === `task:${shortcutTarget.task.id}`);
                return (
                  <button
                    key={tab}
                    type="button"
                    className={`ws-task-shortcut-btn${selected ? " is-selected" : ""}`}
                    aria-current={selected ? "true" : undefined}
                    onClick={(event) => {
                      messageTrigger.current = event.currentTarget;
                      openFromTranscript({ kind: "task", id: shortcutTarget.task.id, initialTab: tab });
                    }}
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {state.error && (
          <div className="wb-notice is-error" role="alert">
            {state.error}
            {!state.revoked && conversationId && (
              <button onClick={refresh}>重新连接</button>
            )}
          </div>
        )}
        {archived && (
          <div className="ws-archived-banner">
            <span>此对话已归档，后台工作不受影响。</span>
            <button
              onClick={() => {
                if (conversationId)
                  void updateConversation(conversationId, { archived: false })
                    .then(() => {
                      refresh();
                      window.dispatchEvent(new Event("chat:usage"));
                    })
                    .catch((error) =>
                      toast.error(apiErrorMessage(error, "恢复失败")),
                    );
              }}
            >
              <ArchiveRestore size={15} />
              恢复对话
            </button>
            {isAdmin && conversationId && (
              <button
                className="is-danger"
                disabled={deletingArchived}
                onClick={async () => {
                  const ok = await confirm({
                    title: "删除归档对话",
                    description:
                      "删除后将永久清除该归档对话的消息记录与未共享附件，已生成的项目任务与成果不受影响。此操作不可恢复。",
                    confirmText: "确认删除",
                    danger: true,
                  });
                  if (!ok) return;
                  setDeletingArchived(true);
                  try {
                    await deleteConversation(conversationId);
                    removeConversationStore(conversationId);
                    window.dispatchEvent(
                      new CustomEvent("chat:revoked", { detail: conversationId }),
                    );
                    toast.success("已删除归档对话");
                    onDeleted?.(conversationId);
                  } catch (error) {
                    toast.error(apiErrorMessage(error, "删除归档对话失败"));
                  } finally {
                    setDeletingArchived(false);
                  }
                }}
              >
                <Trash2 size={15} />
                {deletingArchived ? "正在删除…" : "删除对话"}
              </button>
            )}
          </div>
        )}
        <div
          ref={listRef}
          className="wb-messages"
          onClickCapture={event => {
            const element = event.target instanceof Element ? event.target : undefined;
            messageTrigger.current = element?.closest("button") ?? null;
            const turn = element?.closest<HTMLElement>("[data-turn-key]")?.dataset.turnKey;
            if (turn) {
              setSelection({ conversation: key, turn });
              if (selected?.kind === "turnResults" && selected.turn !== turn) setReader({ key, stack: [{ kind: "turnResults", turn }] });
            }
          }}
          onScroll={onScroll}
        >
          {state.loading && (
            <div className="wb-loading" role="status">
              <Spinner />
              正在恢复工作记录
            </div>
          )}
          {empty && !state.revoked && (
            <div className="wb-empty-chat">
              <span className="wb-mark">P</span>
              <h1>今天想完成什么工作？</h1>
              <p>分析授权目标、跟进工作进展，或查看已验证的成果。</p>
            </div>
          )}
          {state.data && !state.revoked && (
            <>
              {state.data.has_more && conversationId && (
                <div className="mb-3 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink-2 transition-colors hover:border-line-strong hover:text-ink disabled:opacity-60"
                    onClick={() => void loadOlder()}
                  >
                    {loadingOlder ? "正在加载…" : "加载更早消息"}
                  </button>
                </div>
              )}
              <ChatMessages
                data={state.data}
                projects={bootstrap.projects}
                layout={layout}
                catalog={catalog}
                activeSelectionKey={activeSelectionKey}
                read={openFromTranscript}
                onWork={openWork}
                onResults={openResults}
                onPublish={(file) => void publish(file)}
                canPublish={
                  !!project &&
                  bootstrap.operations.some(
                    (op) => op.name === "project_material_publish",
                  )
                }
                canDecideRequests={bootstrap.operations.some(
                  (op) => op.name === "request_decide",
                )}
                onOpenRequest={onOpenRequest}
                onRefresh={refresh}
              />
            </>
          )}
          {!!run?.plan.length && !state.revoked && <section className="ws-run-plan" tabIndex={-1} id="transcript-plan">
            <h3>对话处理计划</h3><ol>{run.plan.map((step, index) => <li key={index}>{step}</li>)}</ol>
          </section>}
          {run?.error_message && <p role="status" className="wb-notice">{run.error_message}</p>}
          {state.reconnecting && !state.revoked && <div role="status" className="wb-run-line">正在重新连接，显示上次同步的记录。</div>}
          {active && (
            <div className="wb-run-line" role="status">
              <span className="wb-live-dot" />
              <span>{STATE_LABELS[run.status] || run.status}</span>
              <span className="wb-muted">可继续交流，进展会自动更新</span>
            </div>
          )}
        </div>
        {unread && (
          <button
            className="wb-unread"
            onClick={showUpdate}
          >
            <ArrowDown size={15} />
            查看最新进展
          </button>
        )}
        {(run?.status === "FAILED" ||
          (!active && Boolean(state.data?.messages.slice().reverse().find((m) => m.role === "assistant")?.metadata?.interrupted))) && (
          <button
            className="wb-retry"
            disabled={controlling || !!state.revoked}
            onClick={() => void control("retry")}
          >
            {run?.status === "FAILED" ? "从保留的对话记录重试" : "回复曾被中断 · 点击重新生成"}
          </button>
        )}
        <ChatComposer
          draft={draft}
          bootstrap={bootstrap}
          fixedProject={
            conversationId && state.data && !state.revoked
              ? headerProject
                ? { id: headerProject.id, name: headerProject.name }
                : hasMultipleConversationProjects(state.data)
                  ? { name: "多项目对话" }
                  : { name: "通用咨询与申请" }
              : undefined
          }
          inputRef={inputRef}
          locked={
            !!conversationId || !!draft.conversationId || !!draft.creating || context.length > 0
          }
          disabled={disabled}
          active={active}
          executing={executing}
          cancelling={cancelling}
          stopping={stopping}
          canStop={canStop}
          postingMode={postingMode}
          queuedMessages={queuedMessages}
          queuedBusyId={queuedBusyId}
          contextCount={context.length}
          onChange={patch}
          onSubmit={(mode) => void submit(mode)}
          onStop={() => void stopExecution()}
          onExecuteQueued={(queuedId) => void handleExecuteQueued(queuedId)}
          onCancelQueued={(queuedId) => void handleCancelQueued(queuedId)}
          onUpload={(files) => void upload(files)}
        />
        {empty && !state.revoked && (
          <div className="wb-suggestions">
            {[
              "对当前项目做一次渗透测试",
              "对这些授权目标开展 SRC 漏洞挖掘，优先快速摸排取得首个高价值突破口",
            ].map((text) => (
              <button
                key={text}
                disabled={disabled || draft.posting}
                onClick={() => {
                  patch({ input: text });
                  inputRef.current?.focus();
                }}
              >
                {text}
              </button>
            ))}
            {!bootstrap.projects.length && (
              <p className="wb-muted">
                {bootstrap.can_administer
                  ? "请先创建项目并核定授权范围。"
                  : "尚无获授权项目，可先前往项目提交申请。"}
              </p>
            )}
          </div>
        )}
      </section>
      {details && !state.revoked && (
        <ChatInspector
          data={state.data}
          bootstrap={bootstrap}
          object={selected}
          rounds={layout?.rounds}
          catalog={catalog}
          read={(obj) => read(obj, false)}
          back={back}
          width={inspectorPane.width}
          mode={inspectorMode}
          canGoBack={stack.length > 1}
          onToggleMode={toggleInspectorMode}
          draftProjectId={draft.projectId}
          resizer={
            <PaneResizer
              label="调节右侧详情栏宽度"
              value={inspectorPane.width}
              min={inspectorPane.minWidth}
              max={inspectorPane.maxWidth}
              resizing={inspectorPane.resizing}
              {...inspectorPane.resizerProps}
            />
          }
          onOpenRequest={onOpenRequest}
          result={resultView}
          projectOutputContext={projectId && resultView?.scope.project_id === projectId && !resultView.scope.conversation_id ? (
            <ChatOutputContext projectId={projectId} actorId={bootstrap.user.id} taskId={resultView.scope.task_id}
              onChange={(id) => openResults({ project_id: projectId, task_id: id })} />
          ) : undefined}
          onResultTask={id => openResults({ project_id: projectId ?? undefined, ...(id ? { task_id: id } : {}) })}
          onRefresh={refresh}
          onClose={closeDetails}
          onAsk={(ref, title) => {
            if (
              projectId != null &&
              ref.project_id != null &&
              projectId !== ref.project_id
            ) {
              toast.error("此成果不属于当前对话项目，请新建对话");
              return;
            }
            patch({
              projectId: projectId ?? ref.project_id ?? undefined,
              resultContext: ref,
              resultTitle: title,
              resultTurn: selected?.kind === "result" ? selected.turn : undefined,
              input: draft.input || `请基于“${title}”解释已验证结论与证据。`,
            });
            if (inspectorMode === "modal" || window.matchMedia?.("(max-width: 1100px)")?.matches) {
              setReader(undefined);
              setInspectorModeOverride(null);
            }
            window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          }}
        />
      )}
    </div>
  );
}
