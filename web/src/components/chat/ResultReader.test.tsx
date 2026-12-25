import { ConfirmProvider } from "../../ui";
import { act, cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ResultReader from './ResultReader';
import { resultLabels, type ResultDetail, type ResultKind } from '../../api/results';
import { useState } from 'react';
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/client', () => ({ default: { get: mocks.get } }));
vi.mock('../ReportDocumentView', () => ({ default: () => <div>结构化报告</div> }));
vi.mock('../DiscoveryProcessViewer', () => ({ default: () => <div>已归档复现过程</div> }));
const reference = { kind: 'case' as const, id: '8', project_id: 1 };
const detail = { item: { ref: reference, title: '隔离漏洞', verification: 'PENDING', occurred_at: '2026-10-25T00:00:00Z', sources: [] }, steps: [], evidence: [], path: [], properties: [], receipts: [], availability: {} };
beforeEach(() => { vi.clearAllMocks(); mocks.get.mockResolvedValue({ data: detail }); });
afterEach(cleanup);
const mount = (onAsk = vi.fn()) => render(<ConfirmProvider><ResultReader reference={reference} onSelect={vi.fn()} onAsk={onAsk} /></ConfirmProvider>);
it('marks missing facts explicitly instead of fabricating impact or remediation', async () => {
  mount(); await screen.findByRole('heading', { name: '隔离漏洞' });
  expect(screen.getByText('尚未归档具体影响说明，以现有证明状态和证据为准。')).toBeVisible();
  expect(screen.getByText('尚未归档针对该问题的修复建议。')).toBeVisible();
});
it('reports an ungenerated report instead of leaving a spinner', async () => {
  mocks.get.mockResolvedValue({ data: { ...detail, report: { task_id: 5 }, availability: { available: false, reason: '报告记录已存在，正文尚未归档' } } });
  mount(); expect(await screen.findByText('报告记录已存在，正文尚未归档')).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
});
it('carries an explicit result reference into a Copilot follow-up', async () => {
  const ask = vi.fn(); mount(ask); await screen.findByRole('heading', { name: '隔离漏洞' });
  fireEvent.click(screen.getByRole('button', { name: '就此追问' }));
  expect(ask).toHaveBeenCalledWith(reference, '隔离漏洞');
});
it('offers a retry after a denied result without rendering stale content', async () => {
  mocks.get.mockRejectedValue({ response: { status: 403, data: { detail: '成果不存在或未获授权' } } });
  mount(); expect(await screen.findByRole('alert')).toHaveTextContent('成果不存在或未获授权');
  expect(screen.getByRole('button', { name: '重试' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '隔离漏洞' })).toBeNull();
});

function recorded(kind: ResultKind, id = '8'): ResultDetail {
  const report: ResultDetail['report'] = kind === 'report' ? {task_id:5,available:true,document:{
    title:'测试报告',schema_version:1,executive_summary:'简短的成果摘要',vulnerabilities:[],pending_review:[],blocked:[],
    meta:{task_id:5,task_name:'测试任务',target:'https://example.test',goal:'读取归档报告',task_status:'DONE',started_at:'',completed_at:'',generated_at:'',test_window:'',objective_state:'UNREGISTERED'},
    severity_stats:{},remediation_overview:'',screenshots:[],screenshot_gaps:[],coverage_missing:{},objectives:{},
    attack_chain:{achieved:false,evidence_coverage:{},reproduction_steps:[],effective_pocs:[],narrative:''},
  }} : undefined;
  return { ...detail, item:{...detail.item, ref:{...reference,kind,id}, title:`测试${resultLabels[kind]}`,
    reading:kind === 'report' ? undefined : {title:`测试${resultLabels[kind]}`, category:resultLabels[kind],lead:'简短的成果摘要',status_label:'已有记录',status_reason:'以已归档记录为准',
      blocks:[{kind:'text',title:'完整说明',text:'仅展开后显示的详细内容',facts:[],http_exchanges:[],conditions:[]}],technical:[],related:[]}},
    result_value:'仅展开后才显示的结果值', report,
    availability:{available:true} };
}
it.each<ResultKind>(['case','objective','capability','artifact','evidence','report'])('keeps %s details unmounted in the sidebar until expanded', async (kind) => {
  const value=recorded(kind); mocks.get.mockResolvedValue({data:value});
  render(<ConfirmProvider><ResultReader reference={value.item.ref} compact onSelect={vi.fn()} /></ConfirmProvider>);
  expect(await screen.findByText('简短的成果摘要')).toBeVisible();
  const fullText=kind === 'report' ? '结构化报告' : '仅展开后显示的详细内容';
  expect(screen.queryByText(fullText)).toBeNull();
  expect(screen.queryByText('仅展开后才显示的结果值')).toBeNull();
  expect(screen.queryByRole('heading',{name:'来源执行记录'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'展开阅读'}));
  expect(screen.getByRole('dialog',{name:`${resultLabels[kind]}阅读`})).toBeVisible();
  expect(screen.getByText(fullText)).toBeVisible();
  expect(mocks.get).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'关闭'}));
  expect(screen.queryByText(fullText)).toBeNull();
  expect(screen.getByText('简短的成果摘要')).toBeVisible();
});
it('keeps the wide reader open when following a related result', async () => {
  const first=recorded('objective'); const next=recorded('case','9');
  first.item.reading!.related=[{label:'下一个成果',ref:next.item.ref}];
  let finish:(value:{data:ResultDetail})=>void=()=>{};
  mocks.get.mockResolvedValueOnce({data:first}).mockImplementationOnce(()=>new Promise((resolve)=>{finish=resolve;}));
  function Host(){const[ref,setRef]=useState(first.item.ref);return <ResultReader reference={ref} compact onSelect={setRef}/>;}
  render(<ConfirmProvider><Host/></ConfirmProvider>);
  fireEvent.click(await screen.findByRole('button',{name:'展开阅读'}));
  fireEvent.click(screen.getByRole('button',{name:'下一个成果 →'}));
  await waitFor(()=>expect(mocks.get).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('dialog',{name:'漏洞阅读'})).toBeVisible();
  await act(async()=>finish({data:next}));
  expect(screen.getByRole('dialog',{name:'漏洞阅读'})).toBeVisible();
  expect(screen.getByText('仅展开后显示的详细内容')).toBeVisible();
});
it('renders semantic evidence summaries as plain text without loading embedded resources', async () => {
  const value=recorded('evidence');
  const lead='![外部图片](https://external.invalid/pixel) [外部地址](https://external.invalid)';
  value.item.reading!.lead=lead;
  mocks.get.mockResolvedValue({data:value});
  const {container}=render(<ConfirmProvider><ResultReader reference={value.item.ref} compact onSelect={vi.fn()}/></ConfirmProvider>);
  expect(await screen.findByText(lead)).toBeVisible();
  expect(container.querySelector('.wb-result-preview img')).toBeNull();
  expect(container.querySelector('.wb-result-preview a')).toBeNull();
});

it('keeps source identities readable when source names are missing', async () => {
  mocks.get.mockResolvedValue({ data: { ...detail, item: { ...detail.item, sources: [{ work_id: 7, task_id: 12, revision: 1, work_name: null, task_name: null }] } } });
  const view = mount();
  expect(await screen.findByRole('link', { name: '执行记录 #12' })).toHaveAttribute('href', '/chat/execution-runs/12');
  expect(screen.getByText('执行方案 · 第 1 版')).toBeVisible();
  expect(view.container.textContent).not.toContain('null');
  expect(view.container.textContent).not.toContain('undefined');
});

it('shows all execution sources above the reading content for a shared result', async () => {
  const value = recorded('case');
  value.item.sources = [12, 27].map((task_id) => ({ task_id, task_name: `执行 ${task_id}`, work_id: 7, work_name: null, revision: 1 }));
  mocks.get.mockResolvedValue({ data: value });
  mount();
  expect(await screen.findByRole('heading', { name: '来源执行记录' })).toBeVisible();
  expect(screen.getByRole('link', { name: '执行记录 #12 执行 12' })).toHaveAttribute('href', '/chat/execution-runs/12');
  expect(screen.getByRole('link', { name: '执行记录 #27 执行 27' })).toHaveAttribute('href', '/chat/execution-runs/27');
  expect(screen.getByText('此成果关联 2 次执行')).toBeVisible();
});
