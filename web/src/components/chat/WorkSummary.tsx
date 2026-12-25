import { type ReactNode } from "react";
import { ArrowUpRight, Award, ShieldAlert } from "lucide-react";
import type {
  ConversationAuthorization,
  WorkProject,
  WorkState,
  WorkSnapshot,
  WorkTask,
  WorkTimeline,
} from "../../api/chat";
import type { ResultItem } from "../../api/results";
import { useWorkTimeline } from "../../hooks/useWorkTimeline";
import { CopyButton } from "../../ui";
import { formatConversationTime, workProgressStage } from "../../utils/conversationProgress";
import CopilotMarkdown from "../copilot/CopilotMarkdown";
import { STATE_LABELS } from "./WorkPrimitives";
import { ResultLinks } from "./ConversationResults";
import { forWorks, resultIdentity, type Catalog } from "./turnResults";
import { requestLabel, workSteps, type ReaderObject, type TurnRecords } from "./conversationTranscript";
import WorkActivityStream, { FindingSummaryCard } from "./WorkActivityStream";
import { parseObjectiveSummary } from "./objectiveSummary";
import { collectFinishedVulnerabilities, type FinishedVulnerabilityCard } from "./findingPresentation";

type Read = (object: ReaderObject) => void;
export function TaskLink({
  task,
  read,
  activeSelectionKey,
}: {
  task: WorkTask;
  read: Read;
  activeSelectionKey?: string;
}) {
  const selected =
    activeSelectionKey === `task:${task.id}` ||
    activeSelectionKey?.startsWith(`task:${task.id}:`);
  return (
    <button
      type="button"
      aria-current={selected ? "true" : undefined}
      className={`ws-text-link${selected ? " ws-node-selected" : ""}`}
      onClick={() => read({ kind: "task", id: task.id })}
    >
      {task.name || `执行 #${task.id}`} <ArrowUpRight size={13} />
    </button>
  );
}
function RequestLink({
  request,
  read,
  activeSelectionKey,
}: {
  request: ConversationAuthorization;
  read: Read;
  activeSelectionKey?: string;
}) {
  const selected = activeSelectionKey === `request:${request.id}`;
  return (
    <button
      type="button"
      aria-current={selected ? "true" : undefined}
      className={`ws-text-link${selected ? " ws-node-selected" : ""}`}
      onClick={() => read({ kind: "request", id: request.id })}
    >
      授权申请 #{request.id}
      <ArrowUpRight size={13} />
    </button>
  );
}

function formatResultValueText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 2);
}

function ArchiveSummary({
  items,
  work,
  loaded,
  hasConclusion,
  timeline,
  vulnCards,
  read,
  recordsKey,
  activeSelectionKey,
}: {
  items: ResultItem[];
  work: WorkSnapshot;
  loaded: boolean;
  hasConclusion: boolean;
  timeline?: WorkTimeline;
  vulnCards: FinishedVulnerabilityCard[];
  read: Read;
  recordsKey: string;
  activeSelectionKey?: string;
}) {
  const report = items.find((i) => i.ref.kind === "report" && i.summary);
  const achievedObjectives = (timeline?.objectives ?? []).filter(
    (obj) => obj.status === "ACHIEVED" && (obj.result_summary || obj.result_value != null),
  );
  const confirmed = items.filter(
    (i) => i.verification === "VERIFIED" && (i.ref.kind === "objective" || i.ref.kind === "case"),
  );
  const confirmedCases = items.filter(
    (i) => i.verification === "VERIFIED" && i.ref.kind === "case",
  );
  const pending = items.filter(
    (i) =>
      (i.ref.kind === "objective" && i.verification === "PENDING") ||
      (i.ref.kind === "case" && i.verification === "PENDING"),
  );
  const failedTasks = work.tasks.filter((t) =>
    ["FAILED", "CANCELLED", "TIMEOUT", "INTERRUPTED"].includes(t.status),
  );

  // 严禁回退倾倒几千字的 SecurityCase.summary 原始 Markdown；仅取精炼报告摘要或简短概括句。
  const briefSummary = report?.summary
    ? report.summary
    : confirmedCases.length > 0
      ? `已完成验证并确认 ${confirmedCases.length} 项安全漏洞（${confirmedCases.slice(0, 2).map((c) => c.title).join("；")}），点击下方成果卡片查看完整漏洞细节与复现过程。`
      : confirmed.length > 0
        ? `已达成并确认：${confirmed.slice(0, 2).map((i) => i.title).join("；")}。`
        : `「${work.spec.name}」执行已结束。`;

  return (
    <>
      {vulnCards.length > 0 && (
        <section className="ws-conclusion-vulns" aria-label="已发现漏洞">
          <div className="ws-conclusion-vulns-head">
            <ShieldAlert size={14} className="shrink-0 text-danger" />
            <strong>发现漏洞</strong>
            <span className="ws-conclusion-vulns-count">{vulnCards.length} 项</span>
          </div>
          <div className="ws-conclusion-vulns-list">
            {vulnCards.slice(0, 6).map((card) => (
              <FindingSummaryCard
                key={card.key}
                severity={card.severity}
                title={card.title}
                vulnType={card.vulnType}
                proofStateLabel={card.proofStateLabel}
                summary={card.summary}
                entrypoint={card.entrypoint}
                parameter={card.parameter}
                hasTechnicalDetails={card.hasTechnicalDetails}
                selected={activeSelectionKey === card.selectionKey}
                onOpen={() => {
                  if (card.resultItem) {
                    read({
                      kind: "result",
                      reference: card.resultItem.ref,
                      title: card.title,
                      turn: recordsKey,
                    });
                  } else if (card.finding) {
                    read({
                      kind: "finding",
                      workId: work.id,
                      finding: card.finding,
                    });
                  }
                }}
              />
            ))}
          </div>
          {vulnCards.length > 6 && (
            <button
              type="button"
              className="ws-text-link"
              onClick={() => read({ kind: "turnResults", turn: recordsKey })}
            >
              查看全部漏洞与成果（{vulnCards.length}） <ArrowUpRight size={13} />
            </button>
          )}
        </section>
      )}
      {achievedObjectives.map((obj) => {
        const valueText =
          obj.result_value != null && obj.result_value !== ""
            ? formatResultValueText(obj.result_value)
            : undefined;
        const parsedSummary = obj.result_summary
          ? parseObjectiveSummary(obj.result_summary)
          : undefined;
        return (
          <div key={obj.id} className="ws-objective-card" aria-label="目标达成结果">
            <div className="ws-objective-card-head">
              <Award size={15} className="mt-0.5 shrink-0 text-ok" />
              <span className="ws-objective-badge">目标达成</span>
              <strong className="ws-objective-title">{obj.title}</strong>
            </div>
            {valueText && (
              <div className="ws-objective-result-value">
                <span className="ws-objective-result-label">目标结果</span>
                <code>{valueText}</code>
                <CopyButton text={valueText} label="结果" />
              </div>
            )}
            {parsedSummary && (
              <div className="ws-objective-card-body">
                {parsedSummary.mode === "structured" ? (
                  <>
                    {parsedSummary.lead && (
                      <div className="ws-objective-lead">
                        <CopilotMarkdown className="cp-markdown">
                          {parsedSummary.lead}
                        </CopilotMarkdown>
                      </div>
                    )}
                    {parsedSummary.sectionLabel && (
                      <div className="ws-objective-steps-label">
                        {parsedSummary.sectionLabel}
                      </div>
                    )}
                    <ol className="ws-objective-steps">
                      {parsedSummary.steps.map((step) => (
                        <li key={step.index} className="ws-objective-step">
                          <span className="ws-objective-step-num" aria-hidden="true">
                            {step.index}
                          </span>
                          <div className="ws-objective-step-content">
                            {step.headline && (
                              <div
                                className={`ws-objective-step-headline${
                                  step.isCodeHeadline ? " is-code" : ""
                                }`}
                              >
                                {step.headline}
                              </div>
                            )}
                            <CopilotMarkdown className="cp-markdown ws-objective-step-detail">
                              {step.detail}
                            </CopilotMarkdown>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <CopilotMarkdown className="cp-markdown ws-objective-card-summary">
                    {parsedSummary.markdown}
                  </CopilotMarkdown>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!hasConclusion && !achievedObjectives.length && !vulnCards.length && (
        <CopilotMarkdown className="cp-markdown ws-turn-lead-md">
          {briefSummary}
        </CopilotMarkdown>
      )}
      {confirmed.length > 0 && (
        <p className="ws-summary-line">
          已确认：{confirmed.slice(0, 2).map((i) => i.title).join("；")}
          {confirmed.length > 2 && `（共 ${confirmed.length} 项）`}
        </p>
      )}
      {pending.length > 0 && (
        <p className="ws-open-issue">
          <strong>待核实</strong> {pending.map((i) => i.title).join("、")}
        </p>
      )}
      {failedTasks.length > 0 && (
        <p className="ws-open-issue">
          <strong>未完成</strong> {failedTasks.map((t) => t.name).join("、")}
        </p>
      )}
      {items
        .filter((i) => i.ref.kind === "objective" && i.verification === "INVALIDATED")
        .map((i) => (
          <p key={i.ref.id} className="ws-open-issue">
            <strong>已失效</strong> {i.title}
          </p>
        ))}
      {work.reason && <p>{work.reason}</p>}
      {loaded && !items.length && !achievedObjectives.length && !vulnCards.length && (
        <p className="ws-record-note">当前可见范围暂无归档成果。</p>
      )}
    </>
  );
}

function WorkReply({
  work,
  data,
  projects,
  catalog,
  records,
  read,
  conclusion,
  activeSelectionKey,
}: {
  work: WorkSnapshot;
  data: WorkState;
  projects?: WorkProject[];
  catalog: Catalog;
  records: TurnRecords;
  read: Read;
  conclusion?: ReactNode;
  activeSelectionKey?: string;
}) {
  const { timeline } = useWorkTimeline(work);
  const items = forWorks(catalog.items, [work.id]);
  const notices = data.messages.filter(
    (m) => m.metadata.system_notice && m.metadata.work_id === work.id,
  );
  const steps = workSteps(work, notices);
  const requests = records.requests.filter((r) => r.work_id === work.id);
  const wait = requests.find(
    (r) => r.status === "PENDING" || r.admission_status === "NEEDS_INPUT",
  );
  const finished =
    !!work.completed_at ||
    ["COMPLETED", "FAILED", "CANCELLED", "REVOKED", "PARTIAL"].includes(work.status);
  const blocked =
    !!wait ||
    [
      "BLOCKED",
      "PAUSED",
      "PAUSED_QUOTA",
      "PAUSED_LIMIT",
      "WAITING_INPUT",
      "NEEDS_INPUT",
      "WAITING_APPROVAL",
      "WAITING_TIMER",
    ].includes(work.status);
  const done = work.tasks.filter((t) => t.completed_at).length;
  const latest = steps[steps.length - 1];
  const running = work.tasks.filter((task) => task.started_at && !task.completed_at);
  const lastCompleted = steps
    .filter((step) => step.task?.completed_at && step.at === step.task.completed_at)
    .pop();

  const vulnCards = finished
    ? collectFinishedVulnerabilities(items, timeline?.findings ?? [], work.id)
    : [];
  const shownCaseKeys = new Set(
    vulnCards.flatMap((c) => (c.resultItem ? [resultIdentity(c.resultItem.ref)] : [])),
  );
  const bottomItems =
    finished && shownCaseKeys.size > 0
      ? items.filter((i) => !shownCaseKeys.has(resultIdentity(i.ref)))
      : items;

  const prioritized = [
    ...bottomItems.filter((i) => i.ref.kind === "report"),
    ...bottomItems.filter((i) => i.ref.kind === "objective"),
    ...bottomItems.filter((i) => i.ref.kind === "case"),
  ];
  const visible = prioritized.slice(0, 4);
  if (!visible.length && bottomItems.length) {
    visible.push(...bottomItems.slice(0, 2));
  }

  return (
    <section id={`transcript-work-${work.id}`} className="ws-task-answer" aria-label={work.spec.name}>
      {finished && work.status !== "COMPLETED" && (
        <strong>{STATE_LABELS[work.status] || work.status}</strong>
      )}

      <WorkActivityStream
        work={work}
        projects={projects}
        timeline={timeline}
        notices={notices}
        finished={finished}
        activeSelectionKey={activeSelectionKey}
        read={read}
        requestLinks={requests.map((r) => (
          <p key={r.id} id={`transcript-request-${r.id}`}>
            <RequestLink request={r} read={read} activeSelectionKey={activeSelectionKey} />　
            <span>{requestLabel(r)}</span>　{formatConversationTime(r.decided_at ?? r.created_at, true)}
          </p>
        ))}
        taskLinkRenderer={(task) => (
          <TaskLink task={task} read={read} activeSelectionKey={activeSelectionKey} />
        )}
      />

      <div className="ws-conclusion-section">
        {finished && conclusion}
        {finished ? (
          <ArchiveSummary
            work={work}
            items={items}
            loaded={catalog.loaded}
            hasConclusion={!!conclusion}
            timeline={timeline}
            vulnCards={vulnCards}
            read={read}
            recordsKey={records.key}
            activeSelectionKey={activeSelectionKey}
          />
        ) : blocked ? (
          <>
            <p className="ws-turn-lead">
              {work.reason ||
                wait?.decision_note ||
                (wait
                  ? requestLabel(wait)
                  : `${STATE_LABELS[work.status] || work.status}，尚无具体原因记录。`)}
            </p>
            {wait && (
              <RequestLink request={wait} read={read} activeSelectionKey={activeSelectionKey} />
            )}
          </>
        ) : (
          <>
            <p className="ws-turn-lead">
              {running.length ? running.map((task) => task.name).join("、") : work.spec.name} ·{" "}
              {workProgressStage(work)}
            </p>
            {lastCompleted && lastCompleted !== latest && (
              <p>最近结束：{lastCompleted.task?.name}</p>
            )}
            {latest && (
              <p>
                {latest.title}
                {latest.task && ` · ${latest.task.name}`}
                {latest.detail && `。 ${latest.detail}`}
              </p>
            )}
            {work.reason && <p>{work.reason}</p>}
          </>
        )}
        {!finished && work.tasks.length > 0 && (
          <small>
            已结束 {done} / {work.tasks.length} 次执行
          </small>
        )}
        {work.next_run_at && !finished && (
          <p>下次计划时间　{formatConversationTime(work.next_run_at, true)}</p>
        )}
        {catalog.error && <p role="alert">{catalog.error}</p>}
        {catalog.reportRestricted && <small>报告阅读受限</small>}
        {visible.length > 0 && (
          <ResultLinks
            items={visible}
            activeSelectionKey={activeSelectionKey}
            onRead={(i) =>
              read({ kind: "result", reference: i.ref, title: i.title, turn: records.key })
            }
          />
        )}
        {bottomItems.length > visible.length && (
          <button
            className="ws-text-link"
            onClick={() => read({ kind: "turnResults", turn: records.key })}
          >
            查看本轮全部成果（{items.length}） <ArrowUpRight size={13} />
          </button>
        )}
      </div>
    </section>
  );
}

export default function WorkSummary({
  data,
  projects,
  records,
  read,
  catalog,
  previousReplies,
  conclusions,
  activeSelectionKey,
}: {
  data: WorkState;
  projects?: WorkProject[];
  records: TurnRecords;
  read: Read;
  catalog: Catalog;
  previousReplies?: ReactNode;
  conclusions: Map<number, ReactNode>;
  activeSelectionKey?: string;
}) {
  return (
    <article className="ws-work-reply" data-turn-key={records.key}>
      <header>
        <span className="ws-assistant-mark">P</span>
        <strong>PenAI</strong>
      </header>
      {records.requests
        .filter((r) => !records.works.some((w) => w.id === r.work_id))
        .map((r) => (
          <section key={r.id} className="ws-task-answer" id={`transcript-request-${r.id}`}>
            <p className="ws-turn-lead">
              {requestLabel(r)}
              {r.brief?.name && ` · ${r.brief.name}`}
            </p>
            {r.decision_note ? (
              <p>{r.decision_note}</p>
            ) : (
              r.status === "PENDING" && <p>管理员核定申请后，才能开始这项工作。</p>
            )}
            <RequestLink request={r} read={read} activeSelectionKey={activeSelectionKey} />
            {r.brief?.goal && (
              <details className="ws-turn-trace">
                <summary>任务要求</summary>
                <p>{r.brief.goal}</p>
                {r.brief.acceptance?.map((a, i) => (
                  <p key={i}>{a}</p>
                ))}
              </details>
            )}
          </section>
        ))}
      {records.works.map((work) => (
        <WorkReply
          key={work.id}
          work={work}
          conclusion={conclusions.get(work.id)}
          records={records}
          data={data}
          projects={projects}
          read={read}
          catalog={catalog}
          activeSelectionKey={activeSelectionKey}
        />
      ))}
      {previousReplies && (
        <details className="ws-turn-trace">
          <summary>此前回复</summary>
          {previousReplies}
        </details>
      )}
    </article>
  );
}
