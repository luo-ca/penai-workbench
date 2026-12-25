import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { ConfirmProvider } from "../../ui";
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ResultsPanel from './ResultsPanel';
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/client', () => ({ default: { get: mocks.get } }));
vi.mock('./ResultReader', () => ({ default: ({ reference }: { reference: { id: string } }) => <div>详情 {reference.id}</div>, ResultBadge: ({ value }: { value: string }) => <span>{value}</span> }));
const summary = { total: 117, verified_findings: 7, pending_findings: 110, achieved_objectives: 0, platform_accepted: 0, counts: { case: 117 }, restricted: {}, work_ids: [1], active_work_count: 0 };
const item = { ref: { kind: 'case', id: '8', project_id: 1 }, title: '已验证访问控制问题', summary: '真实结论', verification: 'VERIFIED', occurred_at: '2026-10-25T00:00:00Z', sources: [] };
beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, '', '/chat/results'); mocks.get.mockResolvedValue({ data: { items: [item], summary, total: 117, page: 1, page_size: 25 } }); });
afterEach(cleanup);
const mount = (syncUrl = false) => render(<ConfirmProvider><ResultsPanel scope={{ project_id: 1 }} initialFilters={{ kind: "case" }} syncUrl={syncUrl} /></ConfirmProvider>);
it('preserves restored pagination and full-range counts', async () => {
  vi.useFakeTimers();
  try {
    window.history.replaceState(null, '', '/chat/results?page=5&q=访问');
    mount(true);
    await act(() => vi.runOnlyPendingTimersAsync());
    expect(screen.getByRole('button', { name: '已验证访问控制问题' })).toBeVisible();
    expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ page: 5, q: '访问' }) });
    expect(screen.getByRole('button', { name: '5', pressed: true })).toBeVisible();
    expect(window.location.search).toContain('page=5');
  } finally {
    vi.useRealTimers();
  }
});
it('restores the query selection and page size provided by the conversation', async () => {
  render(<ConfirmProvider><ResultsPanel scope={{ project_id: 1, work_id: 7 }}
    initialFilters={{ kind: 'case', verification: 'VERIFIED', q: '访问', page: 3, page_size: 10 }} /></ConfirmProvider>);
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({
    project_id: 1, work_id: 7, kind: 'case', verification: 'VERIFIED', q: '访问', page: 3, page_size: 10,
  }) });
});
it('keeps an explicitly queried empty category without broadening to all results', async () => {
  mocks.get.mockResolvedValue({ data: { items: [], total: 0, summary } });
  render(<ConfirmProvider><ResultsPanel scope={{ project_id: 1 }} initialFilters={{ kind: 'evidence' }} /></ConfirmProvider>);
  await waitFor(() => expect(screen.queryByLabelText('正在读取成果')).toBeNull());
  expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ kind: 'evidence' }) });
  expect(mocks.get).toHaveBeenCalledOnce();
});
it('keeps the page when opening and returning from a detail', async () => {
  mount(); await screen.findByRole('button', { name: '已验证访问控制问题' });
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ page: 2 }) }));
  fireEvent.click(screen.getByRole('button', { name: '已验证访问控制问题' }));
  expect(screen.getByText('详情 8')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /返回成果列表/ }));
  expect(screen.getByRole('button', { name: '2', pressed: true })).toBeVisible();
});
it('uses a summary entry point for compact sidebar results', async () => {
  render(<ConfirmProvider><ResultsPanel scope={{project_id:1}} initialFilters={{ kind: "case" }} compact /></ConfirmProvider>);
  expect(await screen.findByRole('button',{name:'查看摘要'})).toBeVisible();
  expect(screen.queryByRole('button',{name:'查看详情'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'查看摘要'}));
  expect(screen.getByText('详情 8')).toBeVisible();
});
it('shows endpoint labels without original payloads in both list layouts', async () => {
  const target = 'https://reader:private@example.test/api/items?payload=' + 'arbitrary%20data'.repeat(200);
  mocks.get.mockResolvedValue({ data: { items: [{ ...item, target }], summary, total: 1, page: 1, page_size: 25 } });
  const view = render(<ConfirmProvider><ResultsPanel scope={{project_id:1}} initialFilters={{ kind: "case" }} compact /></ConfirmProvider>);
  await screen.findByText('https://example.test/api/items');
  expect(view.container.textContent).not.toContain('payload=');
  expect(view.container.querySelector('[title*="private"]')).toBeNull();
  view.unmount();
  mount();
  await screen.findByText('https://example.test/api/items');
  expect(screen.queryByText(target)).toBeNull();
});
it.each([false,true])('shows a saved semantic evidence title, bounded summary and its basis (compact=%s)', async (compact) => {
  const title='测试账号读取到另一账号的订单';
  const lead='保存的响应中出现另一隔离账号的订单，身份边界需结合关联案例核对。';
  mocks.get.mockResolvedValue({data:{items:[{...item,ref:{kind:'evidence',id:'42',project_id:1},title,target:'https://example.test/items?payload=private',
    reading:{title,lead,description_basis:'OBSERVATION',category:'HTTP 请求与响应',status_label:'取证材料已保存'}}],summary,total:1,page:1,page_size:25}});
  render(<ConfirmProvider><ResultsPanel scope={{project_id:1}} initialFilters={{ kind: "case" }} compact={compact} /></ConfirmProvider>);
  expect(await screen.findByRole('button',{name:title})).toBeVisible();
  expect(screen.getByText('实际观察')).toBeVisible();
  expect(screen.getByText('#42')).toBeVisible();
  expect(screen.getByText(lead,{exact:false})).toBeVisible();
  expect(screen.queryByText('payload=private',{exact:false})).toBeNull();
});
it('shows access errors and removes old results after permission revocation', async () => {
  mount(); await screen.findByRole('button', { name: '已验证访问控制问题' });
  mocks.get.mockRejectedValue({ response: { status: 403, data: { detail: '项目成员权限已撤销' } } });
  fireEvent.click(screen.getByRole('button', { name: '刷新成果' }));
  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: '已验证访问控制问题' })).toBeNull();
});
it('resets the page only after a changed search has been applied', async () => {
  mount(); await screen.findByRole('button', { name: '已验证访问控制问题' });
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  fireEvent.change(screen.getByRole('textbox', { name: '搜索成果' }), { target: { value: '新的目标' } });
  await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ page: 1, q: '新的目标' }) }));
});
it('removes filter controls and resets linked status conditions when switching horizontal categories', async () => {
  window.history.replaceState(null, '', '/chat/results?verification=VERIFIED&delivery=DRAFT&page=3');
  mount(true);
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  expect(screen.queryByRole('button', { name: '筛选条件' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: '筛选验证状态' })).toBeNull();
  expect(screen.getByLabelText('查询范围')).toHaveTextContent('已验证');
  fireEvent.click(screen.getByRole('button', { name: /证据材料/ }));
  await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ kind: 'evidence', verification: undefined, delivery: undefined, page: 1 }) }));
});

it('shows readable source references without expanding every source and technical state in the list', async () => {
  mocks.get.mockResolvedValue({ data: { items: [{ ...item, environment_state: 'CLOSED', delivery_state: 'DRAFT', sources: [
    { work_id: 1, work_name: '很长的工作名称', task_id: 2, task_name: '完整任务名称', revision: 1 },
    { work_id: 3, work_name: '另一项完整工作名称', task_id: 4, task_name: '另一项任务名称', revision: 2 },
  ] }], summary, total: 117, page: 1, page_size: 25 } });
  mount();
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  expect(screen.getByRole('list', { name: '成果列表' })).toBeVisible();
  expect(screen.getByRole('link', { name: '执行记录 #2 完整任务名称' })).toHaveAttribute('href', '/chat/execution-runs/2');
  fireEvent.click(screen.getByText('关联 2 次执行'));
  expect(screen.getByRole('link', { name: '执行记录 #4 另一项任务名称' })).toBeVisible();
  expect(screen.queryByText('很长的工作名称')).toBeNull();
  expect(screen.queryByText('已释放')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '查看详情' }));
  expect(screen.getByText('详情 8')).toBeVisible();
});


it('restores filters, pagination and selected result with router back and forward', async () => {
  function History() { const nav = useNavigate(); const location = useLocation(); return <><button onClick={() => nav(-1)}>后退</button><button onClick={() => nav(1)}>前进</button><output aria-label="成果地址">{location.search}</output></>; }
  render(<MemoryRouter initialEntries={['/chat/results?page=3&q=访问']}><ConfirmProvider><ResultsPanel scope={{ project_id: 1 }} initialFilters={{ kind: "case" }} syncUrl/><History/></ConfirmProvider></MemoryRouter>);
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  await waitFor(() => expect(screen.getByLabelText('成果地址')).toHaveTextContent('page=4'));
  fireEvent.click(screen.getByRole('button', { name: '已验证访问控制问题' }));
  await screen.findByText('详情 8');
  fireEvent.click(screen.getByRole('button', { name: '后退' }));
  expect(await screen.findByRole('button', { name: '已验证访问控制问题' })).toBeVisible();
  expect(screen.getByRole('button', { name: '4', pressed: true })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '后退' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '3', pressed: true })).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: '前进' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '4', pressed: true })).toBeVisible());
  expect(screen.getByRole('textbox', { name: '搜索成果' })).toHaveValue('访问');
});

it('does not use raw evidence summaries as a list preview', async () => {
  mocks.get.mockResolvedValue({ data: { items: [{ ...item, ref: { kind: 'evidence', id: '43', project_id: 1 }, title: '归档请求记录', summary: 'RAW_EVIDENCE_BODY' }], summary, total: 1, page: 1, page_size: 25 } });
  mount();
  expect(await screen.findByRole('button', { name: '归档请求记录' })).toBeVisible();
  expect(screen.queryByText('RAW_EVIDENCE_BODY')).toBeNull();
});

it('queries objectives, capabilities and artifacts independently within the selected execution', async () => {
  window.history.replaceState(null, '', '/projects/1?tab=results&task_id=27');
  mocks.get.mockResolvedValue({ data: { items: [item], total: 3, summary: { ...summary, task_id: 27, task_name: '第二次执行', counts: { objective: 1, capability: 2, artifact: 3 } } } });
  mount(true);
  await screen.findByText('执行记录 #27 · 第二次执行');
  expect(screen.getByRole('link', { name: '查看执行详情 →' })).toHaveAttribute('href', '/chat/execution-runs/27');
  for (const [label, kind, count] of [['达成目标', 'objective', 1], ['获得权限', 'capability', 2], ['利用产物', 'artifact', 3]]) {
    fireEvent.click(screen.getByRole('button', { name: `${label}${count}` }));
    await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ task_id: 27, kind }) }));
    expect(window.location.search).toContain('task_id=27');
    expect(window.location.search).toContain(`category=${kind}`);
  }
  expect(screen.queryByRole('button', { name: /目标与利用成果/ })).toBeNull();
  expect(screen.queryByRole('button', { name: '筛选条件' })).toBeNull();
});

it('returns from one execution to project results and restores task scope with browser history', async () => {
  window.history.replaceState(null, '', '/projects/1?tab=results&task_id=27');
  mount(true);
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  fireEvent.click(screen.getByRole('button', { name: '项目全部成果' }));
  await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ project_id: 1, task_id: undefined }) }));
  expect(window.location.search).not.toContain('task_id=');
  window.history.back();
  await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ task_id: 27 }) }));
});

it('keeps an explicit task scope when URL parameters name a different execution', async () => {
  window.history.replaceState(null, '', '/tasks/12?tab=results&task_id=27');
  render(<ConfirmProvider><ResultsPanel scope={{ project_id: 1, task_id: 12 }} syncUrl /></ConfirmProvider>);
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({ task_id: 12 }) });
  expect(screen.queryByRole('button', { name: '项目全部成果' })).toBeNull();
  expect(window.location.search).toContain('task_id=12');
});

it('uses the parent assessment tabs without a second category or search filter bar', async () => {
  render(<ConfirmProvider><ResultsPanel scope={{ project_id: 1, assessment_round_id: 12 }}
    initialFilters={{ kind: 'case' }} embedded /></ConfirmProvider>);
  await screen.findByRole('button', { name: '已验证访问控制问题' });
  expect(screen.queryByRole('navigation', { name: '成果类别' })).toBeNull();
  expect(screen.queryByRole('textbox', { name: '搜索成果' })).toBeNull();
  expect(mocks.get).toHaveBeenCalledWith('/api/copilot/results', { params: expect.objectContaining({
    project_id: 1, assessment_round_id: 12, kind: 'case',
  }) });
});

it('renders markdown summaries for non-evidence results instead of raw syntax', async () => {
  const markdownSummary = [
    '## 漏洞来源',
    '在 `/levell14.php` 发现**参数类型混淆**问题：',
    '- `param1[]` 与 `param2[]` 触发绕过',
  ].join('\n');
  mocks.get.mockResolvedValue({
    data: {
      items: [{ ...item, summary: markdownSummary }],
      summary,
      total: 1,
      page: 1,
      page_size: 25,
    },
  });
  const view = mount();
  const heading = await screen.findByRole('heading', { level: 2, name: '漏洞来源' });
  expect(heading).toBeVisible();
  const list = screen.getByRole('list', { name: '成果列表' });
  expect(list.querySelector('strong')).toHaveTextContent('参数类型混淆');
  expect(list.querySelector('li')).toHaveTextContent('param1[] 与 param2[] 触发绕过');
  expect(list.querySelector('code')).toHaveTextContent('/levell14.php');
  expect(view.container.textContent).not.toContain('## 漏洞来源');
  expect(view.container.textContent).not.toContain('**参数类型混淆**');
});

it('keeps evidence reading leads as plain text without rendering markdown links or images', async () => {
  const lead = '![外部图片](https://external.invalid/pixel) [外部地址](https://external.invalid)';
  mocks.get.mockResolvedValue({
    data: {
      items: [{
        ...item,
        ref: { kind: 'evidence', id: '44', project_id: 1 },
        title: '外部资源引用取证',
        reading: { title: '外部资源引用取证', lead, description_basis: 'OBSERVATION', category: 'HTTP 请求与响应', status_label: '取证材料已保存' },
      }],
      summary,
      total: 1,
      page: 1,
      page_size: 25,
    },
  });
  const { container } = mount();
  expect(await screen.findByText(lead, { exact: false })).toBeVisible();
  const list = container.querySelector('[aria-label="成果列表"]')!;
  expect(list.querySelector('img')).toBeNull();
  expect(list.querySelector('a[href="https://external.invalid"]')).toBeNull();
});
