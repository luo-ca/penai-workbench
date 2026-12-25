import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, Pager, Spinner } from '../../ui';
import { fmtTime } from '../../ui/format';
import { getProjectOutputs, type OutputExecution } from '../../api/projectOutputs';
import { getResults, type ResultRef } from '../../api/results';
import ExecutionRecordLink from './ExecutionRecordLink';
import { addressLabel } from '../../utils/evidencePresentation';
import { apiErrorMessage } from '../../api/errors';
import { isProjectAccessError } from './projectUi';
import ResultsPanel from './ResultsPanel';
import ResultReader from './ResultReader';
import '../../project-outputs.css';

const categories = [['overview', '成果概览'], ['case', '安全发现'], ['objective', '目标验收'], ['capability', '权限能力'], ['artifact', '利用产物'], ['evidence', '证据材料'], ['report', '报告']];
const methodLabels: Record<string, string> = { CODE_AUDIT: '代码审计', PENTEST: '渗透测试', SRC: '漏洞挖掘', GENERAL: '综合评估', RECON: '侦察' };
const date = (value?: string | null) => value ? fmtTime(value) : '时间未记录';

export default function ProjectOutputs({ projectId, actorId, compact = false, taskId: fixedTaskId, onTask }: {
  projectId: number; actorId: number; compact?: boolean; taskId?: number; onTask?: (id?: number) => void;
}) {
  const nav = useNavigate(); const [params, setParams] = useSearchParams();
  const [localTask, setLocalTask] = useState<number>(); const [page, setPage] = useState(1);
  const taskId = fixedTaskId ?? (compact ? localTask : Number(params.get('task_id')) || undefined);
  const [localCategory, setLocalCategory] = useState('overview');
  const category = compact ? localCategory : params.get('output_view') || 'overview';
  const [cycle, setCycle] = useState<number>(); const [reading, setReading] = useState<ResultRef>();
  const [compare, setCompare] = useState<number>();
  const query = useQuery({ queryKey: ['project-outputs', actorId, projectId, page], queryFn: () => getProjectOutputs(projectId, page), refetchInterval: 15000 });
  const data = isProjectAccessError(query.error) ? undefined : query.data;
  const source = data?.items.flatMap(group => group.executions).find(task => task.id === taskId);
  const scope = { project_id: projectId, task_id: taskId, ...(cycle ? { execution_cycle: cycle } : {}) };
  const overview = useQuery({ queryKey: ['output-overview', actorId, projectId, taskId, cycle],
    queryFn: () => getResults({ ...scope, kind: 'report', page_size: 10 }), enabled: !!taskId, refetchInterval: 10000 });
  const summary = isProjectAccessError(overview.error) ? undefined : overview.data?.summary;
  const select = (id?: number, view = 'overview') => {
    setReading(undefined); setCycle(undefined); setCompare(undefined); onTask?.(id);
    if (compact) { setLocalTask(id); setLocalCategory(view); }
    else setParams(previous => { const next = new URLSearchParams(previous);
      ['kind', 'id', 'snapshot_id', 'execution_cycle', 'assessment_round_id', 'assessment_view', 'category', 'q', 'page'].forEach(key => next.delete(key));
      id ? next.set('task_id', String(id)) : next.delete('task_id'); next.set('tab', 'results');
      view === 'overview' ? next.delete('output_view') : next.set('output_view', view); return next;
    });
  };
  const ask = (task: OutputExecution) => nav('/chat', { state: { draftKey: crypto.randomUUID(), projectId,
    context: [{ kind: 'task', id: task.id }], goal: `请整理执行 #${task.id}“${task.name}”的成果、报告与待确认事项。` } });
  return <section className={`project-outputs${compact ? ' is-compact' : ''}`} aria-label="项目成果">
    {query.error && <p role="alert" className="wb-notice is-error">{apiErrorMessage(query.error, '项目成果读取失败')}</p>}
    {query.isPending && <div className="wb-loading"><Spinner />正在整理项目输出…</div>}
    {!taskId && data && !reading && <>
      <header className="output-heading"><div><h2>项目成果</h2><p>按目标查看各次执行产出的发现、证据与报告。</p></div><span>{data.total} 个目标已有成果</span></header>
      {data.items.map(group => <section className="output-target" key={group.target}><h3>{addressLabel(group.target)}</h3>
        <div className="output-editions">{group.executions.map(task => <article key={task.id}>
          <div className="output-edition-info"><small>{methodLabels[task.method || ''] || task.method || '安全评估'} · {date(task.completed_at || task.created_at)}</small>
            <button className="output-title" onClick={() => select(task.id)}>{task.name}</button>
            {task.report ? <><button className="output-report-link" onClick={() => setReading(task.report!.ref)}>报告 · {task.report.title || task.name} →</button>
              {task.report.ref.execution_cycle && <span className="output-source">报告来源：运行周期 {task.report.ref.execution_cycle}</span>}
              {task.report.executive_summary && <p className="output-excerpt">{task.report.executive_summary}</p>}</> : <p>已有发现或取证材料，报告尚未形成。</p>}
            <span className="output-source">来源：执行 #{task.id}{task.runs.length > 1 ? ` · ${task.runs.length} 个运行周期` : ''}</span>
          </div><div className="output-edition-actions"><Button size="sm" onClick={() => select(task.id)}>查看成果</Button><Button size="sm" variant="ghost" onClick={() => ask(task)}>交给 Copilot</Button></div>
        </article>)}</div></section>)}
      {!data.items.length && <EmptyState title="项目尚无输出成果" description="执行产生发现、证据或报告后，会自动显示在这里。" />}
      {data.total > 12 && <Pager page={page} pageSize={12} total={data.total} onPageChange={setPage} />}
      {!!data.without_outputs && <p className="output-note">另有 {data.without_outputs} 次执行尚未形成成果，可在“执行记录”查看运行进展。</p>}
      {data.report_restricted && <p className="output-note">报告阅读权限受限，其他成果仍按项目权限展示。</p>}
    </>}
    {taskId && <>
      <header className="output-heading"><div><button type="button" className="output-back" onClick={() => select()}>← 项目成果</button>
        <h2>{source?.name || summary?.task_name || `执行 #${taskId} 的成果`}</h2><p>来源：执行 #{taskId}{source ? ` · ${date(source.completed_at || source.created_at)}` : ''}{cycle ? ` · 运行周期 ${cycle}` : ''}</p></div>
        <ExecutionRecordLink className="output-proceed" taskId={taskId}>执行过程 →</ExecutionRecordLink></header>
      {source && source.runs.length > 1 && <label className="output-period">运行周期 <select value={cycle || ''} onChange={event => { setCycle(Number(event.target.value) || undefined); setReading(undefined); }}>
        <option value="">当前周期</option>{source.runs.filter(run => run.has_snapshot).map(run => <option key={run.cycle} value={run.cycle}>第 {run.cycle} 次 · {run.goal}</option>)}</select></label>}
      <nav className="output-tabs" aria-label="项目成果类别">{categories.map(([id, label]) => <button key={id} aria-current={category === id ? 'page' : undefined}
        onClick={() => { setReading(undefined); if (compact) setLocalCategory(id); else setParams(previous => { const next = new URLSearchParams(previous); next.set('output_view', id); return next; }); }}>{label}{id !== 'overview' && <small>{summary ? summary.counts[id] || 0 : '—'}</small>}</button>)}</nav>
      {overview.error && <p role="alert">{apiErrorMessage(overview.error, '成果摘要读取失败')}</p>}
      {!reading && category === 'overview' && summary && <>
        <div className="output-facts"><span>已验证发现 <b>{summary.verified_findings}</b></span><span>待验证 <b>{summary.pending_findings}</b></span><span>目标达成 <b>{summary.achieved_objectives}</b></span><span>证据材料 <b>{summary.counts.evidence || 0}</b></span></div>
        <section className="output-report-section"><h3>本次评估报告</h3>{overview.data?.items.map(item => <article key={item.ref.id}><button className="output-title" onClick={() => setReading(item.ref)}>{item.title} →</button><p>{item.summary}</p><small>与执行记录页面共用同一份报告 · 来源执行 #{taskId}</small></article>)}
          {!overview.data?.items.length && <p>{summary.restricted.report || '报告尚未形成，可先查看已产出的发现与证据。'}</p>}</section>
        {!compact && data && <section className="output-report-section"><h3>对照其他执行</h3><select aria-label="选择对照执行" value={compare || ''} onChange={event => setCompare(Number(event.target.value) || undefined)}><option value="">选择一次执行查看其成果</option>{data.items.flatMap(group => group.executions).filter(task => task.id !== taskId).map(task => <option key={task.id} value={task.id}>#{task.id} · {task.name}</option>)}</select>
          {compare && <ResultsPanel key={compare} scope={{ project_id: projectId, task_id: compare }} compact />}
          <p className="output-note">两次执行分别保留结论，未检出不代表修复通过。</p></section>}
      </>}
      {!reading && category !== 'overview' && <ResultsPanel key={`${taskId}-${cycle}-${category}`} embedded compact={compact} scope={scope} initialFilters={{ kind: category }} />}
    </>}
    {reading && <><Button size="sm" variant="ghost" onClick={() => setReading(undefined)}>← 返回成果</Button><ResultReader reference={reading} onSelect={setReading} compact={compact} /></>}
  </section>;
}
