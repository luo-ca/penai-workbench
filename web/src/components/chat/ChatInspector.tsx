import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, Files, Maximize2, PanelRight, X } from "lucide-react";
import type { WorkBootstrap, WorkState } from "../../api/chat";
import type { ResultRef, ResultView } from "../../api/results";
import { formatConversationTime, workProgressStage } from "../../utils/conversationProgress";
import { requestLabel, requestMessages, type ReaderObject, type TurnRecords } from "./conversationTranscript";
import WorkDetail from "./WorkDetail";
import ResultReader from "./ResultReader";
import ResultsPanel from "./ResultsPanel";
import ProjectOutputs from "./ProjectOutputs";
import OperationHistory from "./OperationHistory";
import { forWorks, resultIdentity, type Catalog } from "./turnResults";
import ConversationResults, { GroupedResults } from "./ConversationResults";
import { Status } from "./WorkPrimitives";
import {
  AgentDetailView,
  FindingDetailView,
  MilestoneDetailView,
  ThinkingDetailView,
  ToolCallDetailView,
} from "./InspectorDetailViews";
import EmbeddedTaskWorkspace from "./EmbeddedTaskWorkspace";
import ProjectLink from "./ProjectLink";
import { resolveTurnProjects } from "../../utils/projectNavigation";
import "../../project-outputs.css";

export type InspectorMode = "side" | "modal";

interface Props {
  data?: WorkState; bootstrap: WorkBootstrap; object: ReaderObject; rounds?: Map<string, TurnRecords>; catalog: Catalog;
  read: (object: ReaderObject) => void; back: () => void;
  result?: ResultView; projectOutputContext?: ReactNode; onAsk: (ref: ResultRef, title: string) => void;
  onResultTask: (id?: number) => void; onRefresh: () => void; onClose: () => void;
  onOpenRequest?: (id: number) => void;
  width?: number;
  resizer?: ReactNode;
  mode?: InspectorMode;
  canGoBack?: boolean;
  onToggleMode?: () => void;
  draftProjectId?: number;
}

export default function ChatInspector({ data, bootstrap, object, rounds, catalog, read, back, result,
  projectOutputContext, onAsk, onResultTask, onRefresh, onClose, onOpenRequest, width, resizer,
  mode = "side", canGoBack = false, onToggleMode, draftProjectId }: Props) {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.("(max-width: 1100px)")?.matches ?? false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 1100px)");
    if (!media) return;
    const change = () => setNarrow(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [object]);
  useEffect(() => {
    if (narrow || mode === "modal") return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"][data-state="open"]')) onClose();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [narrow, mode, onClose]);

  const isTask = object.kind === "task";
  const modeToggleButton = !narrow && onToggleMode ? (
    <button
      type="button"
      className="ws-icon"
      aria-label={mode === "modal" ? "停靠右侧" : "弹窗宽屏"}
      title={mode === "modal" ? "停靠右侧" : "弹窗宽屏"}
      onClick={onToggleMode}
    >
      {mode === "modal" ? <PanelRight size={16} /> : <Maximize2 size={16} />}
    </button>
  ) : null;
  const closeButton = (
    <button type="button" className="ws-icon" aria-label="关闭阅读器" title="关闭阅读器" onClick={onClose}>
      <X size={17} />
    </button>
  );

  let title: string;
  let body: ReactNode;
  switch (object.kind) {
    case "turnResults": {
      const round = rounds?.get(object.turn);
      const works = round?.works.map(work => work.id) ?? [];
      const turnProjects = resolveTurnProjects(round, data, draftProjectId, bootstrap.projects);
      title = "本轮成果";
      body = <>
        {turnProjects.length > 0 && (
          <section className="ws-turn-projects" aria-label="当前项目">
            {turnProjects.map((project) => (
              <ProjectLink
                key={project.id}
                variant="banner"
                badge={turnProjects.length > 1 ? "关联项目" : "当前项目"}
                projectId={project.id}
                projectName={project.name}
                projects={bootstrap.projects}
              />
            ))}
          </section>
        )}
        <GroupedResults catalog={works.length ? { ...catalog, items: forWorks(catalog.items, works) } : { loaded: true, items: [] }}
          onRead={item => read({ kind: "result", reference: item.ref, title: item.title, turn: object.turn })} />
        <div className="ws-reader-resources">
          <button disabled={!result} onClick={() => read({ kind: "projectResults" })}>项目成果</button>
          {!!data?.activity?.length && <button onClick={() => read({ kind: "activity" })}>对话操作回执（{data.activity.length}）</button>}
        </div></>;
      break;
    }
    case "work": {
      const work = data?.works.find(w => w.id === object.id);
      title = work?.spec.name ?? "工作详情";
      body = work && <WorkDetail key={work.id} id={work.id} initial={work} projects={bootstrap.projects} onAsk={onAsk} onBack={back} onChange={onRefresh} />;
      break;
    }
    case "task": {
      const work = data?.works.find(w => w.tasks.some(t => t.id === object.id));
      const task = work?.tasks.find(t => t.id === object.id) ?? data?.tasks.find(t => t.id === object.id);
      const taskProjectId = task?.project_id ?? work?.project_id;
      const taskProjectName = task?.project_name ?? work?.project_name;
      title = task?.name || `执行 #${object.id}`;
      const fallbackHeader = task && (
        <dl className="ws-reader-facts">
          <dt>执行记录</dt><dd>#{task.id}</dd><dt>执行状态</dt><dd><Status value={task.status} /></dd>
          {taskProjectId != null && (
            <>
              <dt>所属项目</dt>
              <dd>
                <ProjectLink
                  variant="inline"
                  projectId={taskProjectId}
                  projectName={taskProjectName}
                  projects={bootstrap.projects}
                />
              </dd>
            </>
          )}
          {work && <><dt>所属工作</dt><dd>{work.spec.name}</dd><dt>工作阶段</dt><dd>{workProgressStage(work)}</dd></>}
          <dt>开始时间</dt><dd>{formatConversationTime(task.started_at, true) ?? "尚无记录"}</dd>
          <dt>结束时间</dt><dd>{formatConversationTime(task.completed_at, true) ?? "尚无记录"}</dd>
        </dl>
      );
      const fallbackResults = data && work && (
        <ConversationResults
          id={data.conversation.id}
          workId={work.id}
          taskId={task?.id ?? object.id}
          assessmentRoundId={data.conversation.assessment_round_id ?? undefined}
          onRead={item => read({ kind: "result", reference: item.ref, title: item.title,
            turn: rounds && [...rounds.values()].find(r => r.works.some(w => w.id === work.id))?.key })}
        />
      );
      body = (
        <EmbeddedTaskWorkspace
          taskId={object.id}
          workId={work?.id}
          projects={bootstrap.projects}
          initialTab={object.initialTab}
          presentationMode={narrow ? "modal" : mode}
          fallbackTitle={title}
          headingRef={heading}
          headerLeading={
            canGoBack ? (
              <button type="button" className="ws-icon" aria-label="返回" title="返回" onClick={back}>
                <ArrowLeft size={17} />
              </button>
            ) : undefined
          }
          headerTrailing={
            <>
              {modeToggleButton}
              {closeButton}
            </>
          }
          fallbackHeader={fallbackHeader}
          fallbackResults={fallbackResults}
          onSelect={read}
          onAsk={onAsk}
        />
      );
      break;
    }
    case "toolCall":
      title = `工具调用 · ${object.call.tool}`;
      body = <ToolCallDetailView workId={object.workId} call={object.call} />;
      break;
    case "thinking":
      title = object.item.react_iteration != null ? `模型思考 · 第 ${object.item.react_iteration} 轮` : "模型思考过程";
      body = <ThinkingDetailView item={object.item} />;
      break;
    case "agent":
      title = `${object.agent.agent_type} #${object.agent.id}`;
      body = (
        <AgentDetailView
          workId={object.workId}
          agent={object.agent}
          toolCalls={object.toolCalls}
          findings={object.findings}
          onSelect={read}
        />
      );
      break;
    case "finding": {
      const work = data?.works.find((w) => w.id === object.workId);
      title = "关键发现详情";
      body = (
        <FindingDetailView
          finding={object.finding}
          workId={object.workId}
          projectId={work?.project_id ?? data?.conversation.project_id ?? undefined}
          onSelect={read}
        />
      );
      break;
    }
    case "milestone":
      title = `关键节点 · ${object.milestone.event_type}`;
      body = <MilestoneDetailView milestone={object.milestone} />;
      break;
    case "request": {
      const request = data?.authorization_requests?.find(r => r.id === object.id);
      title = `授权申请 #${object.id}`;
      body = request && data && <><dl className="ws-reader-facts">
        <dt>当前状态</dt><dd>{requestLabel(request)}</dd><dt>申请时间</dt><dd>{formatConversationTime(request.created_at, true)}</dd>
        {request.decided_at && <><dt>核定时间</dt><dd>{formatConversationTime(request.decided_at, true)}</dd></>}
        </dl>{request.decision_note && <p>{request.decision_note}</p>}<h3>历史回执</h3>{requestMessages(data, request.id).map(m =>
          <section key={m.id}><time>{formatConversationTime(m.created_at, true)}</time><p>{m.content}</p></section>)}
        {onOpenRequest && <button onClick={() => onOpenRequest(request.id)}>查看申请单</button>}</>;
      break;
    }
    case "activity":
      title = "历史操作回执"; body = <OperationHistory entries={data?.activity ?? []} />; break;
    case "result": {
      if (object.turn && !forWorks(catalog.items, rounds?.get(object.turn)?.works.map(work => work.id) ?? [])
        .some(item => resultIdentity(item.ref) === resultIdentity(object.reference))) {
        title = "成果详情";
        body = <p>{catalog.error || "当前轮次已无此项可见成果。"}</p>;
        break;
      }
      title = object.title ?? "成果详情";
      body = <ResultReader key={JSON.stringify(object.reference)} reference={object.reference} titledByPanel={!!object.title}
        onSelect={reference => read({ kind: "result", reference })} onAsk={onAsk} />; break;
    }
    case "projectResults":
      title = "项目成果";
      body = <>{projectOutputContext}{result && (result.reference || result.filters || result.scope.work_id || result.scope.conversation_id || !result.scope.project_id)
        ? <ResultsPanel compact key={JSON.stringify(result)} scope={result.scope} projects={bootstrap.projects}
          initialReference={result.reference} initialFilters={result.filters} onAsk={onAsk} />
        : result?.scope.project_id ? <ProjectOutputs projectId={result.scope.project_id} actorId={bootstrap.user.id} taskId={result.scope.task_id} onTask={onResultTask} compact />
        : <p>选择项目后查看项目成果。</p>}</>; break;
  }
  const content = isTask ? (
    <div className="wb-inspector-content is-task-workspace" key={`task-${object.id}`}>
      {body}
    </div>
  ) : (
    <>
      <header className="ws-reader-head">
        {object.kind === "turnResults" ? (
          <Files size={18} />
        ) : (
          <button type="button" className="ws-icon" aria-label="返回" onClick={back}>
            <ArrowLeft size={17} />
          </button>
        )}
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        {modeToggleButton}
        {closeButton}
      </header>
      <div className="wb-inspector-content" key={`${object.kind}-${title}`}>
        {body ?? <p>当前记录不可用。</p>}
      </div>
    </>
  );
  if (narrow) {
    return (
      <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="ws-dialog-overlay" />
          <Dialog.Content
            className={`wb-inspector ws-narrow-inspector ws-popover${isTask ? " is-task-workspace" : ""}`}
            onOpenAutoFocus={(e) => { e.preventDefault(); heading.current?.focus(); }}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => {
              if (document.querySelector(".target-chain-shell.is-fullscreen")) e.preventDefault();
            }}
          >
            <Dialog.Title className="sr-only">上下文阅读器</Dialog.Title>
            <Dialog.Description className="sr-only">查看当前所选记录</Dialog.Description>
            {content}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  if (mode === "modal") {
    return (
      <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="ws-inspector-modal-overlay" />
          <Dialog.Content
            className={`wb-inspector ws-inspector-modal ws-popover${isTask ? " is-task-workspace" : ""}`}
            aria-label="上下文阅读器"
            onOpenAutoFocus={(e) => { e.preventDefault(); heading.current?.focus(); }}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => {
              if (document.querySelector(".target-chain-shell.is-fullscreen")) e.preventDefault();
            }}
          >
            <Dialog.Title className="sr-only">上下文阅读器</Dialog.Title>
            <Dialog.Description className="sr-only">查看当前所选记录</Dialog.Description>
            {content}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <>
      {resizer}
      <aside
        className={`wb-inspector${isTask ? " is-task-workspace" : ""}`}
        style={width ? { width } : undefined}
        aria-label="上下文阅读器"
      >
        {content}
      </aside>
    </>
  );
}
