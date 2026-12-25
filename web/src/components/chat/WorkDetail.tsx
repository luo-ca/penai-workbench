import { useEffect, useRef, useState } from "react";
import { Table, THead, TBody, TH, TD, TR, Button, Spinner, toast } from "../../ui";
import { commandSharedWork, getWork, getProject, type ProjectDetail, type WorkProject, type WorkSnapshot } from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import { ProjectStatus } from "./projectUi";
import ProjectLink from "./ProjectLink";
import WorkObjective from "./WorkObjective";
import ProjectExecutionDialog from "./ProjectExecutionDialog";
import ExecutionRecordLink from "./ExecutionRecordLink";
import ResultsPanel from "./ResultsPanel";
import type { ResultRef } from "../../api/results";

const kindName: Record<string, string> = { PENTEST: "渗透测试", SRC: "SRC 漏洞挖掘" };
const stageName: Record<string, string> = { ADMISSION: "授权核对", ORCHESTRATING: "AI 编排中", DISPATCH: "任务派发", EXECUTING: "执行中", REPORTING: "报告生成", CLOSED: "已收口", SCHEDULED: "等待下次运行", WAITING_CYCLE: "等待当前轮次", PAUSED: "已暂停" };
export const workStage = (stage: string) => stageName[stage] || stage;
const eventName: Record<string, string> = { "work.created": "工作已创建", "work.revised": "要求已更新", "work.dispatched": "执行任务已派发", "work.command": "收到控制指令", "work.completed": "本次工作已收口", "work.cancelled": "工作已停止", "work.failed": "执行异常", "work.paused": "工作已暂停", "work.authorization_revoked": "执行授权已撤销" };
const date = (value?: string | null) => value ? new Date(value).toLocaleString("zh-CN") : "—";

export default function WorkDetail({ id, initial, projects, onBack, onChange, onAsk, expectedProjectId, syncResultsUrl = false }: { syncResultsUrl?: boolean; expectedProjectId?: number; projects?: WorkProject[]; onAsk?: (ref: ResultRef, title: string) => void; id: number; initial?: WorkSnapshot; onBack?: () => void; onChange?: (work: WorkSnapshot) => void }) {
  const [work, setWork] = useState<WorkSnapshot | undefined>(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("results");
  const [editing, setEditing] = useState<ProjectDetail>();
  const edit = async () => { if (!work) return; setBusy(true); try { setEditing(await getProject(work.project_id)); } catch (cause) { toast.error(apiErrorMessage(cause, "工作要求读取失败")); } finally { setBusy(false); } };
  const sequence = useRef(0);
  const refresh = async () => {
    const generation = ++sequence.current;
    try { const next = await getWork(id); if (generation !== sequence.current) return;
      if (expectedProjectId !== undefined && next.project_id !== expectedProjectId) { setWork(undefined); setError("此工作不属于当前项目，请返回项目工作列表。"); return; }
      setWork(next); setError("");
    }
    catch (cause) { if (generation !== sequence.current) return; setError(apiErrorMessage(cause, "工作状态读取失败"));
      if ([401, 403, 404].includes((cause as { response?: { status?: number } }).response?.status || 0)) setWork(undefined);
    }
  };
  useEffect(() => { setWork(initial); void refresh(); const timer = window.setInterval(() => void refresh(), 4000); return () => { sequence.current++; window.clearInterval(timer); }; }, [id]);
  const command = async (value: "pause" | "resume" | "stop" | "retry") => {
    setBusy(true);
    try { const updated = await commandSharedWork(work!.id, value); setWork(updated); onChange?.(updated); }
    catch (cause) { toast.error(apiErrorMessage(cause, "工作控制失败")); }
    finally { setBusy(false); }
  };
  const openRelated = async (workId: number) => { setBusy(true); try { const next = await getWork(workId); setWork(next); onChange?.(next); } catch (cause) { toast.error(apiErrorMessage(cause, "关联工作读取失败")); } finally { setBusy(false); } };
  if (!work) return <div className="wb-loading">{error ? <p role="alert">{error}<Button onClick={() => void refresh()}>重试</Button>{onBack && <Button onClick={onBack}>返回工作列表</Button>}</p> : <Spinner />}</div>;
  return <div className="wb-work-detail">
    <header className="wb-work-detail-head"><div>{onBack && <Button className="wb-text-button" onClick={onBack}>← 返回工作列表</Button>}<p className="wb-kicker">工作 #{work.id} · 第 {work.revision} 版</p><h2>{work.spec.name}</h2><p>{kindName[work.spec.kind]}{work.spec.stop_at_control ? " · 点到为止" : ""} · {work.spec.cadence.mode === "ONCE" ? "仅本次" : "周期运行"}</p></div>
      <div className="wb-actions"><ProjectStatus value={work.status} />{work.can_control && <>{!work.completed_at && <Button disabled={busy || work.desired_state === "CANCELLED"} onClick={() => void edit()}>调整要求</Button>}{work.status === "PAUSED" ? <Button disabled={busy} aria-label={`继续工作 #${work.id}`} onClick={() => void command("resume")}>继续</Button> : work.status === "FAILED" ? <Button disabled={busy} aria-label={`重试工作 #${work.id}`} onClick={() => void command("retry")}>重试</Button> : !work.completed_at && <Button disabled={busy} aria-label={`暂停工作 #${work.id}`} onClick={() => void command("pause")}>暂停</Button>}{!work.completed_at && <Button disabled={busy} aria-label={`停止工作 #${work.id}`} onClick={() => void command("stop")}>停止</Button>}</>}</div></header>
    {error && <p className="wb-notice is-error" role="alert">{error}<Button onClick={() => void refresh()}>重试</Button></p>}
    {work.reason && <p className="wb-notice">{work.reason}</p>}
    <dl className="wb-work-facts"><div><dt>当前阶段</dt><dd>{stageName[work.stage] || work.stage}</dd></div><div><dt>授权项目</dt><dd><ProjectLink variant="inline" projectId={work.project_id} projectName={work.project_name} projects={projects} /></dd></div><div><dt>发起时间</dt><dd>{date(work.created_at)}</dd></div><div><dt>已用模型资源</dt><dd>{work.tokens.toLocaleString()} Tokens</dd></div></dl>
    <WorkObjective work={work} />
    <nav className="wb-tabs wb-work-detail-tabs" aria-label="工作内容">{[["results", "成果"], ["execution", "执行"], ["records", "记录"]].map(([key, label]) => <Button key={key} className={tab === key ? "is-active" : ""} onClick={() => setTab(key)}>{label}</Button>)}</nav>
    {tab === "results" && <ResultsPanel scope={{ work_id: work.id, project_id: work.project_id }} initialReference={new URLSearchParams(window.location.search).get("kind") && new URLSearchParams(window.location.search).get("id") ? { kind: new URLSearchParams(window.location.search).get("kind") as ResultRef["kind"], id: new URLSearchParams(window.location.search).get("id")!, project_id: work.project_id } : undefined} syncUrl={syncResultsUrl} onAsk={onAsk} />}
    {tab === "execution" && <>
    {!!work.cycles?.length && <section className="wb-work-section"><h3>{work.spec.cadence.mode === "ONCE" ? "关联重试" : "运行轮次"}</h3><Table className="overflow-x-auto"><THead><TR><TH>工作</TH><TH>阶段</TH><TH>状态</TH></TR></THead><TBody>{work.cycles.map((cycle) => <TR key={cycle.id}><TD><Button disabled={busy} className="wb-row-link" onClick={() => void openRelated(cycle.id)}>#{cycle.id} · {cycle.name}</Button></TD><TD>{workStage(cycle.stage)}</TD><TD><ProjectStatus value={cycle.status} /></TD></TR>)}</TBody></Table></section>}
    {work.collection && <section className="wb-work-section"><h3>批量扫描</h3><p><ProjectStatus value={work.collection.status} />{work.collection.error_summary && ` · ${work.collection.error_summary}`}</p><dl className="wb-work-facts">{Object.entries(work.collection.stats || {}).filter(([, value]) => typeof value === "number" || typeof value === "string").map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}</dl></section>}
    <section className="wb-work-section"><h3>执行记录 <small>{work.tasks.length}</small></h3>{work.tasks.length ? <Table className="overflow-x-auto"><THead><TR><TH>执行记录</TH><TH>目标</TH><TH>状态</TH></TR></THead><TBody>{work.tasks.map((task) => <TR key={task.id}><TD><ExecutionRecordLink className="wb-row-link" taskId={task.id}>#{task.id} · {task.name}</ExecutionRecordLink></TD><TD><code>{task.target}</code></TD><TD><ProjectStatus value={task.status} /></TD></TR>)}</TBody></Table> : <p className="wb-empty-row">执行单元将在授权和资源核对后出现。</p>}</section>
    </>}
    {tab === "records" && <>
    <section className="wb-work-section"><h3>工作记录</h3>{work.events.length ? <ol className="wb-work-events">{work.events.map((event) => <li key={event.id}><time>{date(event.created_at)}</time><span>{eventName[event.type] || event.type}{event.data.version ? ` · 第 ${event.data.version} 版` : ""}</span></li>)}</ol> : <p className="wb-empty-row">暂无阶段记录</p>}</section>
    </>}
    {editing && <ProjectExecutionDialog project={editing.project} materials={editing.materials || []} work={work} onClose={() => setEditing(undefined)} onStarted={(updated) => { setWork(updated); onChange?.(updated); }} />}
  </div>;
}
