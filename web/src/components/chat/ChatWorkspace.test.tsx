import { ConfirmProvider } from "../../ui";
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ChatWorkspace, { ActionPreview } from './ChatWorkspace';
import type { WorkBootstrap, WorkState, WorkAction } from '../../api/chat';
const mocks = vi.hoisted(() => ({ send: vi.fn(), control: vi.fn(), stopConv: vi.fn(), execQueued: vi.fn(), cancelQueued: vi.fn(), delAttachment: vi.fn(), newConv: vi.fn(), refresh: vi.fn(), removeStore: vi.fn(), decision: vi.fn(), upload: vi.fn(), get: vi.fn(), update: vi.fn(), delConv: vi.fn(), timeline: vi.fn(), taskTimeline: vi.fn(), state: {} as { data?: WorkState; loading: boolean; revoked?: boolean; error?: string } }));
vi.mock('../../api/chat', () => ({ sendWorkMessage: mocks.send, controlWork: mocks.control, stopConversationExecution: mocks.stopConv, executeQueuedMessage: mocks.execQueued, cancelQueuedMessage: mocks.cancelQueued, deleteAttachment: mocks.delAttachment, newConversation: mocks.newConv, decideAction: mocks.decision, updateConversation: mocks.update, deleteConversation: mocks.delConv, getWorkTimeline: mocks.timeline, getTaskTimeline: mocks.taskTimeline }));
vi.mock('../../api/client', () => ({ default: { post: mocks.upload, get: mocks.get } }));
vi.mock('../../context/ChatStore', () => ({ useChatConversation: () => mocks.state, refreshConversation: mocks.refresh, removeConversationStore: mocks.removeStore }));
vi.mock("./ImConnections", () => ({default: () => <button>IM 连接</button>}));
vi.mock("./ChatOutputContext", () => ({default: () => <div>评估上下文</div>}));
vi.mock("./ProjectOutputs", () => ({default: ({ projectId }: { projectId: number }) => <div>项目成果 · 项目 #{projectId}</div>}));
const bootstrap = { user: { id: 2, is_default_admin: false, workbench_capabilities: ['work.query'] }, projects: [{ id: 1, name: '项目一', member_role: 'operator' }], model_access: true, operations: [] } as unknown as WorkBootstrap;
beforeEach(() => { window.dispatchEvent(new Event('chat:reset')); vi.clearAllMocks(); mocks.state = { loading: false, data: { conversation: { id: 1, title: '当前工作', project_id: 1 }, messages: [], tasks: [], actions: [], works: [], decisions: [], attachments: [], last_event_id: 0, run: { id: 4, status: 'WAITING_WORK', desired_state: 'RUNNING', plan: [], error_message: null, completed_at: null } } }; mocks.send.mockResolvedValue({}); mocks.control.mockResolvedValue({}); mocks.stopConv.mockResolvedValue({ stopped_run_ids: [], stopped_work_ids: [], paused_queue_count: 0 }); mocks.execQueued.mockResolvedValue({}); mocks.cancelQueued.mockResolvedValue({}); mocks.delAttachment.mockResolvedValue({ success: true }); mocks.delConv.mockResolvedValue(undefined); mocks.timeline.mockResolvedValue(undefined); mocks.taskTimeline.mockResolvedValue(undefined); });
afterEach(cleanup);
function mount() { return render(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} /></ConfirmProvider>); }
function openTurnResults() { fireEvent.click(screen.getByRole('button', { name: '本轮成果' })); }
function mockResults() {
  const item = { ref: { kind: 'case', id: '8', project_id: 1, work_id: 11 }, title: '项目中已有的漏洞', verification: 'VERIFIED', occurred_at: '2026-10-29T00:00:00Z', sources: [] };
  const summary = { total: 1, counts: { case: 1 }, verified_findings: 1, pending_findings: 0, achieved_objectives: 0, restricted: {}, active_work_count: 0 };
  mocks.get.mockResolvedValue({ data: { items: [item], summary, total: 1, page: 1, page_size: 25 } });
}
it('loads project results for a read-only conversation without linked work', async () => {
  mockResults(); mount(); openTurnResults();
  fireEvent.click(screen.getByRole('button', { name: '项目成果' }));
  expect(screen.getByText('项目成果 · 项目 #1')).toBeVisible();
});
it('uses the same project scope when entering results through the inspector tabs', async () => {
  mockResults(); mount();
  openTurnResults();
  fireEvent.click(screen.getByRole('button', { name: '项目成果' }));
  expect(screen.getByText('项目成果 · 项目 #1')).toBeVisible();
});
it('follows server-resolved query scope and filters while the inspector is open', async () => {
  mockResults(); const view = mount(); openTurnResults();
  fireEvent.click(screen.getByRole('button', { name: '项目成果' }));
  expect(screen.getByText('项目成果 · 项目 #1')).toBeVisible();
  mocks.state = { ...mocks.state, data: { ...mocks.state.data!, decisions: [{ message_id: 3,
    decision: { action: 'QUERY', summary: '查看限定的漏洞' }, resolution: { status: 'QUERIED_RESULTS',
      result_scope: { project_id: 1, work_id: 9 }, result_query: { kind: 'case', verification: 'VERIFIED', q: '访问控制', page: 2, page_size: 10 } } }] } };
  view.rerender(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} /></ConfirmProvider>);
  await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/api/copilot/results', { params: expect.objectContaining({
    project_id: 1, work_id: 9, kind: 'case', verification: 'VERIFIED', q: '访问控制', page: 2, page_size: 10,
  }) }));
  expect(screen.getByText('工作 #9 · 包含关联工作')).toBeVisible();
});
it('resolves the project after conversation loading instead of retaining the initial conversation-only scope', async () => {
  mockResults(); const loaded = mocks.state;
  mocks.state = { loading: true }; const view = mount();
  openTurnResults();
  expect(screen.getByRole('button', { name: '项目成果' })).toBeDisabled();
  expect(mocks.get).not.toHaveBeenCalled();
  mocks.state = loaded;
  view.rerender(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} /></ConfirmProvider>);
  fireEvent.click(screen.getByRole('button', { name: '项目成果' }));
  expect(screen.getByText('项目成果 · 项目 #1')).toBeVisible();
});
it('keeps a projectless conversation restricted to its linked work', async () => {
  mockResults(); mocks.state.data!.conversation.project_id = null;
  mount(); openTurnResults(); fireEvent.click(screen.getByRole('button', { name: '项目成果' }));
  await waitFor(() => expect(mocks.get).toHaveBeenCalled());
  expect(mocks.get.mock.calls[0][1].params.conversation_id).toBe(1);
  expect(mocks.get.mock.calls[0][1].params.project_id).toBeUndefined();
});
it('does not query all projects when a new draft has no result context', () => {
  mocks.state = { loading: false };
  render(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} onConversation={vi.fn()} /></ConfirmProvider>);
  openTurnResults();
  expect(screen.getByRole('button', { name: '项目成果' })).toBeDisabled();
  expect(screen.queryByText('项目成果 · 项目 #1')).toBeNull();
  expect(mocks.get).not.toHaveBeenCalled();
});
it('keeps input available during execution without rendering the run control bar', async () => {
  mount();
  const input = screen.getByRole('textbox', { name: '描述工作或补充指令' });
  expect(input).toBeEnabled();
  expect(screen.getByRole('button', { name: '终止任务' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: '暂停对话处理' })).toBeNull();
  expect(screen.queryByRole('button', { name: '停止对话处理' })).toBeNull();
  expect(screen.queryByText('项目工作可从消息中的工作编号查看')).toBeNull();
  fireEvent.change(input, { target: { value: '请先整理当前进展' } });
  fireEvent.click(screen.getByRole('button', { name: '立即执行' }));
  await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(1, '请先整理当前进展', [], [], expect.any(String), 'IMMEDIATE'));
});
it('preserves a new draft until the initial message has been accepted', async () => {
  mocks.state = { loading: false };
  mocks.newConv.mockResolvedValue({ id: 7 });
  let finish: () => void = () => {};
  mocks.send.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const select = vi.fn();
  render(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} onConversation={select} /></ConfirmProvider>);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '审计已授权项目' } });
  fireEvent.click(screen.getByRole('button', { name: '发送消息' }));
  await waitFor(() => expect(mocks.send).toHaveBeenCalled());
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox')).toHaveValue('审计已授权项目');
  finish();
  await waitFor(() => expect(select).toHaveBeenCalledWith(7));
});
it('shows a fresh diff after an expired confirmation without closing it', async () => {
  const action = { id: 1, operation: 'user_grant', status: 'WAITING_APPROVAL', resource_version: 'old', preview: { before: '旧版本', after: '目标版本' }, result: {} } as WorkAction;
  mocks.decision.mockResolvedValue({ ...action, resource_version: 'new', preview: { before: '新的当前值', after: '目标版本' } });
  const done = vi.fn();
  render(<ConfirmProvider><ActionPreview action={action} onDone={done} /></ConfirmProvider>);
  fireEvent.click(screen.getByRole('button', { name: '确认执行' }));
  await waitFor(() => expect(screen.getByText('新的当前值')).toBeVisible());
  expect(done).not.toHaveBeenCalled();
  expect(mocks.decision).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('prefills a penetration testing suggestion without starting work', () => {
  mount();
  expect(screen.getByRole('heading', { name: '今天想完成什么工作？' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '对当前项目做一次渗透测试' }));
  expect(screen.getByRole('textbox', { name: '描述工作或补充指令' })).toHaveValue('对当前项目做一次渗透测试');
  expect(mocks.send).not.toHaveBeenCalled();
});
it('prefills the approved purpose in a new work without automatically starting execution', async () => {
  mocks.state = { loading: false };
  render(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} initialProjectId={1} initialGoal="检查上线风险并每周复测" onConversation={vi.fn()} /></ConfirmProvider>);
  expect(screen.getByRole('textbox', { name: '描述工作或补充指令' })).toHaveValue('检查上线风险并每周复测');
  expect(mocks.send).not.toHaveBeenCalled();
});

it('reuses the conversation and message request after a failed send', async () => {
  mocks.state = { loading: false }; mocks.newConv.mockResolvedValue({ id: 7 });
  mocks.send.mockRejectedValueOnce(new Error('connection interrupted')).mockResolvedValueOnce({});
  render(<ConfirmProvider><ChatWorkspace draftKey="retry" bootstrap={bootstrap} initialGoal="检查授权范围" onConversation={vi.fn()} /></ConfirmProvider>);
  fireEvent.click(screen.getByRole('button', { name: '发送消息' }));
  await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole('button', { name: '发送消息' })).toBeEnabled());
  expect(screen.getByRole('textbox')).toHaveValue('检查授权范围');
  fireEvent.click(screen.getByRole('button', { name: '发送消息' }));
  await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2));
  expect(mocks.newConv).toHaveBeenCalledTimes(1);
  expect(mocks.send.mock.calls[1]).toEqual(mocks.send.mock.calls[0]);
});

it('does not submit during IME composition and only submits once for repeated Enter', async () => {
  let finish: () => void = () => {};
  mocks.send.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  mount(); const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '补充证据' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  expect(mocks.send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' }); fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1)); finish();
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
});

it('keeps project, text, uploaded attachment and result context isolated across drafts', async () => {
  mocks.state = { loading: false }; mocks.newConv.mockResolvedValue({ id: 7 });
  mocks.upload.mockResolvedValue({ data: { id: 9, filename: 'private.txt', parse_status: 'PARSED' } });
  const renderDraft = (key: string) => <ConfirmProvider><ChatWorkspace key={key} draftKey={key} bootstrap={bootstrap} initialProjectId={key === 'first' ? 1 : undefined} initialResultRef={key === 'first' ? { kind: 'case', id: '8', project_id: 1 } : undefined} onConversation={vi.fn()} /></ConfirmProvider>;
  const view = render(renderDraft('first'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '私人草稿' } });
  fireEvent.change(screen.getByLabelText('上传工作附件'), { target: { files: [new File(['test'], 'private.txt')] } });
  await screen.findByText('private.txt');
  expect(screen.getByRole('combobox', { name: '选择工作项目' })).toBeDisabled();
  view.rerender(renderDraft('second'));
  expect(screen.getByRole('textbox')).toHaveValue(''); expect(screen.queryByText('private.txt')).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '另一个草稿' } });
  view.rerender(renderDraft('first'));
  expect(screen.getByRole('textbox')).toHaveValue('私人草稿'); expect(screen.getByText('private.txt')).toBeVisible();
  expect(screen.getByText(/已引用成果/)).toHaveTextContent('#8');
  expect(localStorage.getItem('chat-draft')).toBeNull();
});

it('clears the draft and disables input immediately after access revocation', async () => {
  const view = mount(); fireEvent.change(screen.getByRole('textbox'), { target: { value: '私人内容' } });
  mocks.state = { loading: false, revoked: true, error: '会话已不可访问' };
  view.rerender(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} /></ConfirmProvider>);
  expect(screen.getByRole('textbox')).toHaveValue(''); expect(screen.getByRole('textbox')).toBeDisabled();
  expect(screen.getByRole('button', { name: '发送消息' })).toBeDisabled();
});

it('does not navigate back to a draft when an in-flight send completes after unmount', async () => {
  mocks.state = { loading: false }; mocks.newConv.mockResolvedValue({ id: 7 });
  let finish: () => void = () => {}; mocks.send.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const select = vi.fn(); const view = render(<ConfirmProvider><ChatWorkspace draftKey="departed" bootstrap={bootstrap} initialGoal="分析材料" onConversation={select}/></ConfirmProvider>);
  fireEvent.click(screen.getByRole('button', { name: '发送消息' })); await waitFor(() => expect(mocks.send).toHaveBeenCalled());
  view.unmount(); finish(); await waitFor(() => expect(mocks.refresh).toHaveBeenCalledWith(7)); expect(select).not.toHaveBeenCalled();
});

it('does not send to an archived conversation and restores it explicitly', async () => {
  mocks.state.data!.conversation.status = 'ARCHIVED'; mocks.update.mockResolvedValue({ id: 1, status: 'ACTIVE' });
  mount(); expect(screen.getByRole('textbox')).toBeDisabled();
  expect(screen.queryByRole('button', { name: '删除对话' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '恢复对话' }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(1, { archived: false }));
  expect(mocks.control).not.toHaveBeenCalled();
});

it('allows admin to confirm and delete an archived conversation from the banner', async () => {
  mocks.state.data!.conversation.status = 'ARCHIVED';
  const adminBootstrap = {
    ...bootstrap,
    user: { ...bootstrap.user, id: 1, role: 'admin', is_default_admin: true },
  } as unknown as WorkBootstrap;
  const onDeleted = vi.fn();
  render(<ConfirmProvider><ChatWorkspace bootstrap={adminBootstrap} conversationId={1} onConversation={vi.fn()} onDeleted={onDeleted} /></ConfirmProvider>);
  fireEvent.click(screen.getByRole('button', { name: '删除对话' }));
  expect(await screen.findByRole('heading', { name: '删除归档对话' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
  await waitFor(() => expect(mocks.delConv).toHaveBeenCalledWith(1));
  expect(mocks.removeStore).toHaveBeenCalledWith(1);
  expect(onDeleted).toHaveBeenCalledWith(1);
});

it('preserves scroll position when reading older messages and offers the latest progress', async () => {
  mocks.state.data!.messages = [{ id: 1, role: 'assistant', content: '已有消息', metadata: {}, created_at: '' }];
  const view = mount(); const list = view.container.querySelector('.wb-messages') as HTMLDivElement;
  Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 1200 }); Object.defineProperty(list, 'clientHeight', { configurable: true, value: 400 });
  list.scrollTop = 100; fireEvent.scroll(list);
  mocks.state = { ...mocks.state, data: { ...mocks.state.data!, last_event_id: 5, messages: [...mocks.state.data!.messages, { id: 2, role: 'assistant', content: '最新进展', metadata: {}, created_at: '' }] } };
  view.rerender(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()}/></ConfirmProvider>);
  expect(list.scrollTop).toBe(100); fireEvent.click(screen.getByRole('button', { name: '查看最新进展' })); expect(list.scrollTop).toBe(1200);
});


it('shows work details in the page instead of opening a drawer', async () => {
  const view = render(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} /></ConfirmProvider>);
  fireEvent.click(screen.getByRole('button', { name: '本轮成果' }));
  expect(view.container.querySelector('.wb-chat-layout.is-inspecting')).not.toBeNull();
  expect(view.container.querySelector('.wb-inspector')).not.toBeNull();
  expect(screen.getByRole('heading', { name: '本轮成果' })).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '关闭阅读器' }));
  expect(view.container.querySelector('.wb-inspector')).toBeNull();
});

it('traps focus in the narrow-screen drawer and returns it to the invoking button', async () => {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  try {
    mount();
    const trigger = screen.getByRole('button', { name: '本轮成果' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: '上下文阅读器' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '本轮成果' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '关闭阅读器' }));
    await waitFor(() => expect(trigger).toHaveFocus());
  } finally {
    vi.unstubAllGlobals();
  }
});


it('locks a project supplied by the current business context', () => {
  mocks.state = { loading: false };
  render(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} initialProjectId={1} context={[{ kind: 'project', id: 1 }]} onConversation={vi.fn()}/></ConfirmProvider>);
  expect(screen.getByRole('combobox', { name: '选择工作项目' })).toBeDisabled();
});

it('does not expose removed SRC 一键开局 shortcut on empty workbench draft', () => {
  mocks.state = { loading: false };
  render(
    <ConfirmProvider>
      <ChatWorkspace
        bootstrap={{ ...bootstrap, can_administer: true, operations: [{ name: 'project_create' }] as WorkBootstrap['operations'] }}
        onConversation={vi.fn()}
      />
    </ConfirmProvider>,
  );
  expect(screen.queryByRole('button', { name: /SRC 一键开局/i })).toBeNull();
});

it('rebuilds separate task turns and merges a resolved approval without hiding older prose', async () => {
  mockResults();
  const at = '2026-12-04T01:02:03Z';
  const snapshot = (id: number, name: string) => ({
    id, project_id: 1, status: 'BLOCKED', stage: 'EXECUTING', spec: { name, goal: '复核访问权限', acceptance: ['保留复核记录'] },
    reason: '缺少资料所有者的确认', tasks: [], created_at: at, updated_at: at, last_event_id: 10,
    events: [1, 2].map(id => ({ id, type: 'work.stage_changed', data: { stage: 'EXECUTING' }, created_at: at })),
  } as unknown as WorkState['works'][number]);
  const data = mocks.state.data!;
  data.works = [snapshot(22, '第二次审阅'), snapshot(11, '首次复核')];
  data.messages = [
    { id: 1, role: 'user', content: '第一项工作', metadata: {}, created_at: at },
    { id: 2, role: 'assistant', content: '当时等待审批。', metadata: { reply_to: 1 }, created_at: at },
    { id: 3, role: 'assistant', content: '保留的讨论', metadata: {}, created_at: at },
    { id: 4, role: 'user', content: '第二项工作', metadata: {}, created_at: at },
  ];
  data.decisions = [
    { message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'PENDING_AUTHORIZATION', request_id: 9 } },
    { message_id: 4, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 22 } },
  ];
  data.authorization_requests = [{ id: 9, status: 'APPROVED', admission_status: 'CREATED', work_id: 11, created_at: at, decided_at: at }];
  const { container } = mount();
  await screen.findAllByRole('button', { name: '项目中已有的漏洞' });
  const picker = screen.getByRole('combobox', { name: '选择对话轮次' });
  const resultButton = screen.getByRole('button', { name: '本轮成果' });
  expect(picker).toHaveValue('message-4');
  expect(resultButton).toHaveTextContent('0');
  fireEvent.change(picker, { target: { value: 'message-1' } });
  expect(resultButton).toHaveTextContent('1');
  const first = container.querySelector('#transcript-work-11')!, second = container.querySelector('#transcript-work-22')!;
  expect(first.compareDocumentPosition(screen.getByText('第二项工作')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(second.compareDocumentPosition(screen.getByText('第二项工作')) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  expect(first.querySelectorAll('.ws-work-steps li')).toHaveLength(1);
  expect(screen.getAllByText('缺少资料所有者的确认')).toHaveLength(2);
  fireEvent.click(screen.getByText('此前回复'));
  expect(screen.getByText('保留的讨论')).toBeVisible();
  fireEvent.click(first.querySelector('.ws-turn-trace summary')!);
  expect(screen.queryByRole('complementary')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '授权申请 #9' }));
  expect(screen.getByText('当时等待审批。')).toBeVisible();
  expect(screen.getAllByText('已批准')).toHaveLength(2);
});

it('keeps a delayed assistant conclusion with its originating work after a later user turn', async () => {
  mockResults();
  const created = '2026-12-05T01:00:00Z', ended = '2026-12-05T01:05:00Z';
  const data = mocks.state.data!;
  data.works = [{ id: 11, project_id: 1, status: 'COMPLETED', stage: 'CLOSED', tasks: [],
    spec: { name: '复核目录', goal: '检查共享目录' }, events: [], created_at: created, completed_at: ended } as unknown as WorkState['works'][number]];
  data.messages = [
    { id: 1, role: 'user', content: '复核共享目录', metadata: {}, created_at: created },
    { id: 2, role: 'user', content: '整理其他材料', metadata: {}, created_at: created },
    { id: 3, role: 'assistant', content: '已完成登记核对。', metadata: { reply_to: 1 }, created_at: ended },
  ];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 11 } }];
  const { container } = mount();
  const saved = await screen.findByText('已完成登记核对。');
  expect(saved.closest('#transcript-work-11')).toBeTruthy();
  expect(saved.closest('details')).toBeNull();
  expect(saved.compareDocumentPosition(screen.getByText('整理其他材料')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(container.querySelectorAll('.ws-work-reply header')).toHaveLength(1);
});

it('displays layered agent activity stream, opens right detail views on click, supports stack back and pane resizing', async () => {
  localStorage.removeItem('penai_chat_inspector_width');
  mockResults();
  const at = '2026-12-05T10:00:00Z';
  mocks.timeline.mockResolvedValue({
    work_id: 31,
    summary: {
      status: 'COMPLETED',
      stage: 'CLOSED',
      elapsed_seconds: 95,
      tokens: 12500,
      task_count: 1,
      completed_task_count: 1,
      agent_count: 1,
      active_agent_count: 0,
      tool_call_count: 1,
      finding_count: 1,
      high_finding_count: 1,
      objective_total: 1,
      objective_achieved: 1,
    },
    tasks: [{ id: 101, name: 'vulnlab 渗透', target: 'http://vulnlab.test/', status: 'GOAL_REACHED', phase: 'CLOSED', started_at: at, completed_at: at }],
    objectives: [{ id: 1, task_id: 101, title: '获取目标环境 flag 原文', description: '读取 flag', status: 'ACHIEVED', achieved_at: at }],
    agents: [{
      id: 41,
      task_id: 101,
      agent_type: 'ReconAgent',
      execution_mode: 'REACT',
      status: 'DONE',
      intent_id: 5,
      intent_direction: '探查根路径 Jinja2 模板注入',
      intent_lane: 'recon',
      result_summary: '已验证 SSTI 并取得 flag',
      started_at: at,
      completed_at: at,
      tool_call_count: 1,
      finding_count: 1,
    }],
    tool_calls: [{
      id: 'ledger-51',
      task_id: 101,
      agent_id: 41,
      action_ledger_id: 51,
      tool: 'http_request',
      tool_category: 'network',
      status: 'SUCCEEDED',
      is_error: false,
      outcome: '200 OK',
      arguments: { method: 'GET', path: '/?name={{7*7}}' },
      arguments_preview: 'method=GET · path=/?name={{7*7}}',
      result_summary: '页面回显 49',
      result_output: 'Hello 49',
      result_payload: { status_code: 200 },
      started_at: at,
      completed_at: at,
      duration_ms: 420,
    }],
    findings: [{
      id: 61,
      task_id: 101,
      agent_id: 41,
      type: 'SSTI',
      content: '根路径 name 参数存在 Jinja2 服务端模板注入',
      severity: 'HIGH',
      status: 'NEW',
      is_dead_end: false,
      thinking_preview: '7*7 求值返回 49',
      metadata: { parameter: 'name' },
      created_at: at,
    }],
    milestones: [{
      id: 'work-event-1',
      source: 'work',
      event_type: 'work.completed',
      module: 'Work',
      message: 'work.completed',
      extra: {},
      created_at: at,
    }],
  });

  const data = mocks.state.data!;
  data.works = [{
    id: 31,
    project_id: 1,
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: 'vulnlab 渗透', goal: '渗透获取 flag', acceptance: ['取得 flag'] },
    tasks: [{ id: 101, name: 'vulnlab 渗透', target: 'http://vulnlab.test/', status: 'GOAL_REACHED', owner_id: 2, started_at: at, completed_at: at }],
    events: [{ id: 1, type: 'work.completed', data: {}, created_at: at }],
    tokens: 12500,
    created_at: at,
    completed_at: at,
    last_event_id: 1,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: '对 vulnlab 做渗透', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 31 } }];

  const view = mount();
  expect(await screen.findByText('获取目标环境 flag 原文')).toBeVisible();
  expect(view.container.querySelector('.wb-inspector')).toBeNull();

  // 展开过程并点击 Agent 班次
  fireEvent.click(view.container.querySelector('.ws-activity-disclosure summary')!);
  const agentButton = screen.getByRole('button', { name: /ReconAgent/ });
  fireEvent.click(agentButton);

  expect(screen.getByRole('heading', { name: 'ReconAgent #41' })).toBeVisible();
  expect(agentButton).toHaveClass('is-selected');

  // 在右侧 Agent 详情内部钻取点击工具调用，再点返回回到 Agent 详情
  const inspector = view.container.querySelector('.wb-inspector') as HTMLElement;
  fireEvent.click(inspector.querySelector('.ws-inspector-item-btn')!);
  expect(screen.getByRole('heading', { name: '工具调用 · http_request' })).toBeVisible();
  expect(screen.getByText('Hello 49')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '返回' }));
  expect(screen.getByRole('heading', { name: 'ReconAgent #41' })).toBeVisible();

  // 拖拽/键盘调节右侧栏宽度并持久化
  const rightResizer = screen.getByRole('separator', { name: '调节右侧详情栏宽度' });
  expect(inspector.style.width).toBe('480px');
  fireEvent.keyDown(rightResizer, { key: 'ArrowLeft' });
  expect(inspector.style.width).toBe('496px');
  expect(localStorage.getItem('penai_chat_inspector_width')).toBe('496');
  fireEvent.doubleClick(rightResizer);
  expect(inspector.style.width).toBe('480px');

  // 直接点击中间发现高亮条，右侧切换到发现详情
  const findingBtn = screen.getAllByRole('button', { name: /根路径 name 参数存在 Jinja2 服务端模板注入/ })[0];
  fireEvent.click(findingBtn);
  expect(screen.getByRole('heading', { name: '关键发现详情' })).toBeVisible();
  expect(findingBtn).toHaveClass('is-selected');
  localStorage.removeItem('penai_chat_inspector_width');
});

it('renders thinking blocks, objective result card without raw vulnerability wall, task shortcuts, and inspector maximize toggle', async () => {
  const longVulnText = '## 漏洞来源\n超级冗长的原始技术细节字段 exploit_contract '.repeat(30);
  const item = {
    ref: { kind: 'case', id: '73', project_id: 1, work_id: 32 },
    title: 'GET /?name= 服务端模板求值导致命令执行与文件泄露',
    summary: longVulnText,
    verification: 'VERIFIED',
    occurred_at: '2026-12-06T03:40:00Z',
    sources: [{ work_id: 32 }],
  };
  mocks.get.mockResolvedValue({
    data: {
      items: [item],
      summary: { total: 1, counts: { case: 1 }, verified_findings: 1, pending_findings: 0, achieved_objectives: 1, restricted: {}, active_work_count: 0 },
      total: 1,
      page: 1,
      page_size: 25,
    },
  });

  const at = '2026-12-06T03:40:00Z';
  mocks.timeline.mockResolvedValue({
    work_id: 32,
    summary: {
      status: 'COMPLETED',
      stage: 'CLOSED',
      elapsed_seconds: 88,
      tokens: 1112876,
      task_count: 1,
      completed_task_count: 1,
      agent_count: 1,
      active_agent_count: 0,
      tool_call_count: 1,
      thinking_count: 1,
      intents_pending: 0,
      has_report: false,
      finding_count: 1,
      high_finding_count: 1,
      objective_total: 1,
      objective_achieved: 1,
    },
    tasks: [{ id: 39, name: 'vulnlab.ccssoft.com.cn:34787 渗透获取flag', target: 'http://vulnlab.ccssoft.com.cn:34787/', status: 'GOAL_REACHED', phase: 'CLOSED', started_at: at, completed_at: at }],
    objectives: [{
      id: 21,
      task_id: 39,
      title: '获取并回显 flag 原文',
      description: '读取 flag',
      status: 'ACHIEVED',
      result_summary: '通过 SSTI 读取 /usr/src/app/flag.txt 并取得 flag。',
      result_value: 'flag-{demo-34787}',
      achieved_at: at,
    }],
    agents: [{
      id: 1526,
      task_id: 39,
      agent_type: 'PentestReActAgent',
      status: 'DONE',
      intent_direction: '利用模板注入获取 flag',
      started_at: at,
      completed_at: at,
      tool_call_count: 1,
      finding_count: 1,
    }],
    thinking: [{
      id: 'thinking-1',
      task_id: 39,
      agent_id: 1526,
      react_iteration: 4,
      content: 'Found /usr/src/app/flag.txt. Let me verify verbatim output.',
      created_at: at,
    }],
    tool_calls: [{
      id: 'ledger-31789',
      task_id: 39,
      agent_id: 1526,
      action_ledger_id: 31789,
      tool: 'http_request',
      status: 'SUCCEEDED',
      is_error: false,
      arguments_preview: 'method=GET · path=/',
      started_at: at,
      completed_at: at,
      duration_ms: 210,
    }],
    findings: [],
    milestones: [
      {
        id: 201,
        event_type: 'TASK_CREATED',
        message: '任务已建立',
        created_at: '2026-12-06T09:35:00Z',
      },
      {
        id: 202,
        event_type: 'INTENT_DISPATCH',
        message: '派发推演意图',
        created_at: '2026-12-06T09:39:00Z',
      },
    ],
  });

  const data = mocks.state.data!;
  data.works = [{
    id: 32,
    project_id: 1,
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: 'vulnlab 34787', goal: '渗透获取 flag', acceptance: [] },
    tasks: [{ id: 39, name: 'vulnlab 34787', target: 'http://vulnlab.ccssoft.com.cn:34787/', status: 'GOAL_REACHED', owner_id: 2, started_at: at, completed_at: at }],
    events: [{ id: 1, type: 'work.completed', data: {}, created_at: at }],
    tokens: 1112876,
    created_at: at,
    completed_at: at,
    last_event_id: 1,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: 'http://vulnlab.ccssoft.com.cn:34787/ 渗透并获取flag', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 32 } }];

  const view = mount();
  expect(await screen.findByText('flag-{demo-34787}')).toBeVisible();
  expect(screen.queryByText(/超级冗长的原始技术细节字段/)).toBeNull();
  const vulnSection = view.container.querySelector('.ws-conclusion-vulns') as HTMLElement;
  const objectiveCard = screen.getByLabelText('目标达成结果');
  expect(vulnSection).not.toBeNull();
  expect(within(vulnSection).getByText('GET /?name= 服务端模板求值导致命令执行与文件泄露')).toBeVisible();
  expect(vulnSection.compareDocumentPosition(objectiveCard) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

  // 展开过程并点击 Thinking 思考行：轻量详情默认保持右侧分栏，支持一键放大并在关闭后恢复默认分栏
  fireEvent.click(view.container.querySelector('.ws-activity-disclosure summary')!);
  const thinkingBtn = screen.getByRole('button', { name: /Found \/usr\/src\/app\/flag\.txt/ });
  fireEvent.click(thinkingBtn);
  expect(screen.getByRole('heading', { name: '模型思考 · 第 4 轮' })).toBeVisible();
  expect(thinkingBtn).toHaveClass('is-selected');
  expect(view.container.querySelector('.wb-inspector:not(.ws-inspector-modal)')).not.toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '弹窗宽屏' }));
  expect(document.querySelector('.ws-inspector-modal')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '关闭阅读器' }));
  fireEvent.click(thinkingBtn);
  expect(view.container.querySelector('.wb-inspector:not(.ws-inspector-modal)')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '关闭阅读器' }));

  // 顶部常驻悬浮快捷视图条应位于 .wb-chat-header 之后、.wb-messages 之外，且卡片内不再重复渲染
  const chatSection = view.container.querySelector('.wb-chat') as HTMLElement;
  const chatHeader = chatSection.querySelector('.wb-chat-header') as HTMLElement;
  const chatMessages = chatSection.querySelector('.wb-messages') as HTMLElement;
  const shortcutDock = chatSection.querySelector('.ws-task-shortcuts-dock') as HTMLElement;
  const shortcutNav = screen.getByRole('navigation', { name: '任务执行详情视图' });
  expect(shortcutDock).not.toBeNull();
  expect(shortcutDock.dataset.taskId).toBe('39');
  expect(shortcutDock.contains(shortcutNav)).toBe(true);
  expect(chatMessages.contains(shortcutNav)).toBe(false);
  expect(view.container.querySelector('.ws-activity-shell .ws-task-shortcuts')).toBeNull();
  expect(chatHeader.compareDocumentPosition(shortcutDock) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(shortcutDock.compareDocumentPosition(chatMessages) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(
    within(shortcutNav)
      .getAllByRole('button')
      .map((btn) => btn.textContent?.trim()),
  ).toEqual([
    '任务概览',
    '目标链路',
    '隧道与资产',
    '执行过程',
    '实时日志',
    '本次成果',
    '网络流量',
    '发现与漏洞',
    '工作区文件',
    '渗透报告',
  ]);

  // 点击快捷视图条中的「网络流量」默认以居中宽屏弹窗打开，支持停靠右侧与切回弹窗
  const trafficBtn = screen.getByRole('button', { name: '网络流量' });
  fireEvent.click(trafficBtn);
  expect(trafficBtn).toHaveClass('is-selected');
  const modalDialog = screen.getByRole('dialog', { name: '上下文阅读器' });
  expect(modalDialog).toHaveClass('ws-inspector-modal', 'is-task-workspace');
  expect(screen.getByRole('heading', { name: 'vulnlab 34787' })).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: '停靠右侧' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(view.container.querySelector('.wb-inspector.is-task-workspace:not(.ws-inspector-modal)')).not.toBeNull();
  expect(screen.getByRole('separator', { name: '调节右侧详情栏宽度' })).toBeInTheDocument();

  // 即使当前已停靠右侧，再次点击对话中的任务快捷按钮也必须重新以居中弹窗打开
  const logsBtn = screen.getByRole('button', { name: '实时日志' });
  fireEvent.click(logsBtn);
  expect(logsBtn).toHaveClass('is-selected');
  expect(screen.getByRole('dialog', { name: '上下文阅读器' })).toHaveClass('ws-inspector-modal');

  fireEvent.click(screen.getByRole('button', { name: '停靠右侧' }));
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '弹窗宽屏' }));
  expect(screen.getByRole('dialog', { name: '上下文阅读器' })).toHaveClass('ws-inspector-modal');

  fireEvent.click(screen.getByRole('button', { name: '关闭阅读器' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(logsBtn).toHaveFocus());

  const disclosure = view.container.querySelector('.ws-milestone-disclosure');
  expect(disclosure).not.toBeNull();
  expect(disclosure).not.toHaveAttribute('open');
  expect(disclosure?.textContent).toContain('调度与关键节点（2）');
  expect(disclosure?.textContent).toContain('派发推演意图');

  const activityBody = view.container.querySelector('.ws-activity-body');
  const firstChildAfterDisclosure = disclosure?.nextElementSibling;
  expect(activityBody?.contains(disclosure!)).toBe(true);
  expect(firstChildAfterDisclosure).not.toBeNull();
  expect(firstChildAfterDisclosure?.classList.contains('ws-activity-footer')).toBe(false);

  fireEvent.click(disclosure!.querySelector('summary')!);
  fireEvent.click(screen.getByRole('button', { name: /任务已建立/ }));
  const inspectorText = view.container.querySelector('.wb-inspector')?.textContent ?? '';
  expect(inspectorText).toContain('关键节点');
  expect(inspectorText).toContain('任务已建立');
});

it('renders markdown in activity stream findings and thinking rows while preserving inspector selection', async () => {
  mockResults();
  const at = '2026-12-06T12:00:00Z';
  mocks.timeline.mockResolvedValue({
    work_id: 33,
    summary: {
      status: 'COMPLETED',
      stage: 'CLOSED',
      elapsed_seconds: 12,
      tokens: 2048,
      task_count: 1,
      completed_task_count: 1,
      agent_count: 1,
      active_agent_count: 0,
      tool_call_count: 0,
      thinking_count: 1,
      intents_pending: 0,
      has_report: false,
      finding_count: 1,
      high_finding_count: 1,
      objective_total: 0,
      objective_achieved: 0,
    },
    tasks: [{ id: 103, name: 'vulnlab markdown', target: 'http://vulnlab.test/', status: 'GOAL_REACHED', phase: 'CLOSED', started_at: at, completed_at: at }],
    objectives: [],
    agents: [{
      id: 43,
      task_id: 103,
      agent_type: 'ReconAgent',
      status: 'DONE',
      intent_direction: '探测 `name` 参数注入点',
      started_at: at,
      completed_at: at,
      tool_call_count: 0,
      finding_count: 1,
    }],
    thinking: [{
      id: 'thinking-md-1',
      task_id: 103,
      agent_id: 43,
      react_iteration: 1,
      content: 'Found `/usr/src/app/flag.txt` via **SSTI**.',
      created_at: at,
    }],
    tool_calls: [],
    findings: [{
      id: 63,
      task_id: 103,
      agent_id: 43,
      type: 'SSTI',
      content: '### 位置\n参数 `name` 渲染 **49**\n- 证据项',
      severity: 'HIGH',
      status: 'NEW',
      is_dead_end: false,
      created_at: at,
    }],
    milestones: [],
  });

  const data = mocks.state.data!;
  data.works = [{
    id: 33,
    project_id: 1,
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: 'vulnlab markdown', goal: '验证 `name` 注入', acceptance: [] },
    tasks: [{ id: 103, name: 'vulnlab markdown', target: 'http://vulnlab.test/', status: 'GOAL_REACHED', owner_id: 2, started_at: at, completed_at: at }],
    events: [{ id: 1, type: 'work.completed', data: {}, created_at: at }],
    tokens: 2048,
    created_at: at,
    completed_at: at,
    last_event_id: 1,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: '测试 markdown 渲染', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 33 } }];

  const view = mount();
  await screen.findByText(/1 个 Agent/);
  expect(view.container.querySelector('.ws-finding-highlights')).toBeNull();

  fireEvent.click(view.container.querySelector('.ws-activity-disclosure summary')!);
  const findingBtn = screen.getByRole('button', { name: /位置/ });
  expect(findingBtn.querySelector('.ws-finding-card-title')?.textContent).toBe('位置');
  expect(findingBtn.querySelector('.ws-finding-card-summary')?.textContent).toContain('参数 name 渲染 49');
  expect(findingBtn.textContent).not.toContain('### 位置');

  fireEvent.click(findingBtn);
  expect(screen.getByRole('heading', { name: '关键发现详情' })).toBeVisible();
  expect(findingBtn).toHaveClass('is-selected');

  const goalEl = view.container.querySelector('.ws-activity-goal')!;
  expect(goalEl.querySelector('code')?.textContent).toBe('name');
  const shiftIntentEl = view.container.querySelector('.ws-agent-shift-intent')!;
  expect(shiftIntentEl.querySelector('code')?.textContent).toBe('name');

  const thinkingBtn = screen.getByRole('button', { name: /\/usr\/src\/app\/flag\.txt/ });
  const thinkingPreview = thinkingBtn.querySelector('.ws-thinking-preview')!;
  expect(thinkingPreview.querySelector('code')?.textContent).toBe('/usr/src/app/flag.txt');
  expect(thinkingPreview.querySelector('strong')?.textContent).toBe('SSTI');

  fireEvent.click(thinkingBtn);
  expect(screen.getByRole('heading', { name: '模型思考 · 第 1 轮' })).toBeVisible();
  expect(thinkingBtn).toHaveClass('is-selected');
});

it('shows clickable project links in header, work card, composer, and work detail for bound conversation', async () => {
  const at = '2026-12-04T06:30:00Z';
  const data = mocks.state.data!;
  data.conversation.project_name = '项目一（实时）';
  data.works = [{
    id: 41,
    project_id: 1,
    project_name: '项目一（实时）',
    status: 'RUNNING',
    stage: 'EXECUTING',
    spec: { name: '任务A', kind: 'PENTEST', stop_at_control: false, targets: ['https://a.test'], goal: '目标', cadence: { mode: 'ONCE', interval_seconds: null }, limits: {}, acceptance: [] },
    tasks: [{ id: 201, project_id: 1, name: '执行任务', target: 'https://a.test', status: 'RUNNING', owner_id: 2 }],
    events: [],
    tokens: 0,
    created_at: at,
    last_event_id: 0,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: '执行检测', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 41 } }];

  const view = mount();
  const header = view.container.querySelector('.ws-chat-heading') as HTMLElement;
  expect(within(header).getByRole('link', { name: '项目一（实时）' })).toHaveAttribute('href', '/projects/1');

  const cardBar = view.container.querySelector('.ws-activity-bar') as HTMLElement;
  expect(within(cardBar).getByRole('link', { name: '项目一（实时）' })).toHaveAttribute('href', '/projects/1');

  const composerCtx = view.container.querySelector('.ws-composer-context') as HTMLElement;
  expect(within(composerCtx).getByRole('link', { name: '项目一（实时）' })).toHaveAttribute('href', '/projects/1');

  mocks.get.mockResolvedValue({ data: { items: [], summary: { total: 0, counts: {}, verified_findings: 0, pending_findings: 0, achieved_objectives: 0, restricted: {}, active_work_count: 0 }, total: 0, page: 1, page_size: 25 } });
  fireEvent.click(screen.getByRole('button', { name: /任务A/ }));
  const inspector = await screen.findByLabelText('上下文阅读器');
  expect(within(inspector).getByRole('link', { name: '项目一（实时）' })).toHaveAttribute('href', '/projects/1');
});

it('infers single project in generic conversation header without breaking projectless result isolation', async () => {
  const at = '2026-12-04T06:30:00Z';
  const data = mocks.state.data!;
  data.conversation.project_id = null;
  data.works = [{
    id: 42,
    project_id: 1,
    project_name: '项目一',
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: '通用下发任务', goal: '目标', acceptance: [] },
    tasks: [],
    events: [],
    tokens: 0,
    created_at: at,
    completed_at: at,
    last_event_id: 0,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: '通用对话启动', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 42 } }];
  mockResults();

  const view = mount();
  const header = view.container.querySelector('.ws-chat-heading') as HTMLElement;
  expect(within(header).getByRole('link', { name: '项目一' })).toHaveAttribute('href', '/projects/1');
  const composerCtx = view.container.querySelector('.ws-composer-context') as HTMLElement;
  expect(within(composerCtx).getByRole('link', { name: '项目一' })).toHaveAttribute('href', '/projects/1');

  openTurnResults();
  fireEvent.click(screen.getByRole('button', { name: '项目成果' }));
  await waitFor(() => expect(mocks.get).toHaveBeenCalled());
  expect(mocks.get.mock.calls[0][1].params.conversation_id).toBe(1);
  expect(mocks.get.mock.calls[0][1].params.project_id).toBeUndefined();
});

it('keeps generic header unlinked when works span multiple projects while each card links its own project', () => {
  const at = '2026-12-04T06:30:00Z';
  const data = mocks.state.data!;
  data.conversation.project_id = null;
  data.works = [
    {
      id: 51,
      project_id: 1,
      project_name: '项目一',
      status: 'COMPLETED',
      stage: 'CLOSED',
      spec: { name: '任务一', goal: '目标一', acceptance: [] },
      tasks: [],
      events: [],
      tokens: 0,
      created_at: at,
      completed_at: at,
      last_event_id: 0,
    },
    {
      id: 52,
      project_id: 2,
      project_name: '项目二',
      status: 'COMPLETED',
      stage: 'CLOSED',
      spec: { name: '任务二', goal: '目标二', acceptance: [] },
      tasks: [],
      events: [],
      tokens: 0,
      created_at: at,
      completed_at: at,
      last_event_id: 0,
    },
  ] as unknown as WorkState['works'][number][];
  data.messages = [
    { id: 1, role: 'user', content: '任务1', metadata: {}, created_at: at },
    { id: 2, role: 'user', content: '任务2', metadata: {}, created_at: at },
  ];
  data.decisions = [
    { message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 51 } },
    { message_id: 2, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 52 } },
  ];

  const view = mount();
  const header = view.container.querySelector('.ws-chat-heading') as HTMLElement;
  expect(within(header).queryByRole('link')).toBeNull();
  const composerCtx = view.container.querySelector('.ws-composer-context') as HTMLElement;
  expect(within(composerCtx).queryByRole('link')).toBeNull();
  expect(within(composerCtx).getByText('多项目对话')).toBeVisible();
  expect(screen.getByRole('link', { name: '项目一' })).toHaveAttribute('href', '/projects/1');
  expect(screen.getByRole('link', { name: '项目二' })).toHaveAttribute('href', '/projects/2');
});

it('shows general consultation label when conversation has no project or works', () => {
  const data = mocks.state.data!;
  data.conversation.project_id = null;
  data.works = [];
  data.tasks = [];

  const view = mount();
  const composerCtx = view.container.querySelector('.ws-composer-context') as HTMLElement;
  expect(within(composerCtx).queryByRole('link')).toBeNull();
  expect(within(composerCtx).getByText('通用咨询与申请')).toBeVisible();
});

it('shows regular send button when idle or waiting for input', () => {
  mocks.state.data!.run = { id: 4, status: 'COMPLETED', desired_state: 'RUNNING', plan: [], error_message: null, completed_at: '2026-12-07T00:00:00Z' };
  const view = mount();
  expect(screen.getByRole('button', { name: '发送消息' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '终止任务' })).toBeNull();

  mocks.state = {
    ...mocks.state,
    data: {
      ...mocks.state.data!,
      run: { id: 4, status: 'WAITING_INPUT', desired_state: 'RUNNING', plan: [], error_message: null, completed_at: null },
    },
  };
  view.rerender(<ConfirmProvider><ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} /></ConfirmProvider>);
  expect(screen.getByRole('button', { name: '发送消息' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '终止任务' })).toBeNull();
});

it('shows stop button when only background work is running and triggers conversation stop', async () => {
  mocks.state.data!.run = { id: 4, status: 'COMPLETED', desired_state: 'RUNNING', plan: [], error_message: null, completed_at: '2026-12-07T00:00:00Z' };
  mocks.state.data!.works = [{
    id: 15,
    project_id: 1,
    status: 'RUNNING',
    stage: 'EXECUTING',
    can_control: true,
    spec: { name: '渗透测试', goal: '获取flag', acceptance: [] },
    tasks: [],
    events: [],
    tokens: 0,
    created_at: '2026-12-07T00:00:00Z',
    last_event_id: 0,
  } as unknown as WorkState['works'][number]];

  mount();
  const stopBtn = screen.getByRole('button', { name: '终止任务' });
  expect(stopBtn).toBeEnabled();
  expect(screen.queryByRole('button', { name: '发送消息' })).toBeNull();
  fireEvent.click(stopBtn);
  await waitFor(() => expect(mocks.stopConv).toHaveBeenCalledWith(1));
});

it('offers queue and immediate execution buttons and shortcuts while task is running', async () => {
  mocks.send.mockResolvedValue({ queued: true });
  mount();
  const input = screen.getByRole('textbox', { name: '描述工作或补充指令' });
  fireEvent.change(input, { target: { value: '排队补充线索' } });

  expect(screen.getByRole('button', { name: '排队执行' })).toBeEnabled();
  expect(screen.getByRole('button', { name: '立即执行' })).toBeEnabled();
  expect(screen.getByRole('button', { name: '终止任务' })).toBeEnabled();

  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(1, '排队补充线索', [], [], expect.any(String), 'QUEUE'));

  await waitFor(() => expect(input).toHaveValue(''));
  fireEvent.change(input, { target: { value: '紧急插队指令' } });
  fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
  await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(1, '紧急插队指令', [], [], expect.any(String), 'IMMEDIATE'));
});

it('renders queued and paused messages and handles execute or remove actions', async () => {
  mocks.state.data!.queued_messages = [
    { id: 101, content: '先扫后台接口', attachment_ids: [], context: [], status: 'QUEUED', created_at: '2026-12-07T00:00:00Z' },
    { id: 102, content: '已暂停的后续指令', attachment_ids: [9], context: [], status: 'PAUSED', created_at: '2026-12-07T00:01:00Z' },
  ];
  mount();

  expect(screen.getByRole('region', { name: '待执行队列' })).toBeVisible();
  expect(screen.getByText('先扫后台接口')).toBeVisible();
  expect(screen.getByText('已暂停')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '立即执行排队消息 101' }));
  await waitFor(() => expect(mocks.execQueued).toHaveBeenCalledWith(1, 101));

  fireEvent.click(screen.getByRole('button', { name: '移除排队消息 102' }));
  await waitFor(() => expect(mocks.cancelQueued).toHaveBeenCalledWith(1, 102));
});

it('shows current project banner above grouped results in turnResults inspector', async () => {
  mockResults();
  const at = '2026-12-06T01:00:00Z';
  const data = mocks.state.data!;
  data.works = [{
    id: 11,
    project_id: 1,
    project_name: '项目一',
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: '检查项目一', goal: '目标', acceptance: [] },
    tasks: [],
    events: [],
    tokens: 0,
    created_at: at,
    completed_at: at,
    last_event_id: 0,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: '执行测试', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 11 } }];

  const view = mount();
  openTurnResults();
  const inspector = view.container.querySelector('.wb-inspector') as HTMLElement;
  const projectBannerSection = within(inspector).getByRole('region', { name: '当前项目' });
  await within(inspector).findByRole('heading', { name: /发现/ });
  const groupedResults = inspector.querySelector('.ws-grouped-results') as HTMLElement;
  expect(projectBannerSection).toBeVisible();
  expect(groupedResults).not.toBeNull();
  expect(projectBannerSection.compareDocumentPosition(groupedResults) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(projectBannerSection).getByText('当前项目')).toBeVisible();
  const link = within(projectBannerSection).getByRole('link', { name: '项目一' });
  expect(link).toHaveClass('ws-project-link', 'is-banner');
  expect(link).toHaveAttribute('href', '/projects/1');
});

it('updates turn project banner when switching turns in a multi-project conversation', () => {
  const at = '2026-12-06T02:00:00Z';
  const data = mocks.state.data!;
  data.conversation.project_id = null;
  data.works = [
    {
      id: 61,
      project_id: 1,
      project_name: '项目一',
      status: 'COMPLETED',
      stage: 'CLOSED',
      spec: { name: '任务一', goal: '目标一', acceptance: [] },
      tasks: [],
      events: [],
      tokens: 0,
      created_at: at,
      completed_at: at,
      last_event_id: 0,
    },
    {
      id: 62,
      project_id: 2,
      project_name: '项目二',
      status: 'COMPLETED',
      stage: 'CLOSED',
      spec: { name: '任务二', goal: '目标二', acceptance: [] },
      tasks: [],
      events: [],
      tokens: 0,
      created_at: at,
      completed_at: at,
      last_event_id: 0,
    },
  ] as unknown as WorkState['works'][number][];
  data.messages = [
    { id: 1, role: 'user', content: '第一轮', metadata: {}, created_at: at },
    { id: 2, role: 'user', content: '第二轮', metadata: {}, created_at: at },
  ];
  data.decisions = [
    { message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 61 } },
    { message_id: 2, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 62 } },
  ];

  const view = mount();
  openTurnResults();
  const inspector = view.container.querySelector('.wb-inspector') as HTMLElement;
  const secondTurnSection = within(inspector).getByRole('region', { name: '当前项目' });
  expect(within(secondTurnSection).getByRole('link', { name: '项目二' })).toHaveAttribute('href', '/projects/2');

  fireEvent.change(screen.getByRole('combobox', { name: '选择对话轮次' }), { target: { value: 'message-1' } });
  const firstTurnSection = within(inspector).getByRole('region', { name: '当前项目' });
  expect(within(firstTurnSection).getByRole('link', { name: '项目一' })).toHaveAttribute('href', '/projects/1');
});

it('omits current project banner in turnResults when conversation has no associated project', () => {
  const data = mocks.state.data!;
  data.conversation.project_id = null;
  data.works = [];
  data.tasks = [];

  const view = mount();
  openTurnResults();
  const inspector = view.container.querySelector('.wb-inspector') as HTMLElement;
  expect(within(inspector).queryByRole('region', { name: '当前项目' })).toBeNull();
});

it('renders compact vulnerability summary cards in chat and isolates technical details inside collapsible inspector sections', async () => {
  const at = '2026-12-09T10:00:00Z';
  const vulnContent = [
    '## 漏洞来源',
    '在授权测试流程对 http://192.168.215.2/levell14.php 的实际验证中，确认目标未能维持既定安全边界。',
    '',
    '## 漏洞产生点',
    'http://192.168.215.2/levell14.php 未能维持安全约束：禁止未授权认证绕过。',
    '',
    '## 漏洞发现过程',
    'Action #33293 的原始请求与执行回执已归档；触发动作（HTTP_REQUEST）实际观察到的结果：绕过认证并回显 $flag。',
    '',
    '## 漏洞详细描述',
    '在 http://192.168.215.2/levell14.php 触发 AUTH_BYPASS 漏洞后，已观测到的直接安全影响为：以数组形式提交 param1/param2 使 md5() 均返回 NULL 且严格比较 NULL===NULL 成立，校验门被绕过并直接输出 flag.php 内容。',
    '',
    '## 技术细节',
    '- exploit_contract:',
    '  - core: param1[]=1&param2[]=2',
    '  - sink:',
    '    - component: PHP 登录校验条件',
    '  - success_oracle:',
    '    - evidence_action_id: 33293',
    '  - transport:',
    '    - method: POST',
  ].join('\n');

  mocks.timeline.mockResolvedValue({
    work_id: 71,
    summary: {
      status: 'COMPLETED',
      stage: 'CLOSED',
      elapsed_seconds: 24,
      tokens: 4096,
      task_count: 1,
      completed_task_count: 1,
      agent_count: 1,
      active_agent_count: 0,
      tool_call_count: 0,
      thinking_count: 0,
      intents_pending: 0,
      has_report: false,
      finding_count: 1,
      high_finding_count: 1,
      objective_total: 0,
      objective_achieved: 0,
    },
    tasks: [{ id: 171, name: '192.168.215.2 渗透获取flag', target: 'http://192.168.215.2/', status: 'GOAL_REACHED', phase: 'CLOSED', started_at: at, completed_at: at }],
    objectives: [],
    agents: [{
      id: 701,
      task_id: 171,
      agent_type: 'PentestReActAgent',
      status: 'DONE',
      intent_direction: '验证 levell14.php 认证逻辑',
      started_at: at,
      completed_at: at,
      tool_call_count: 0,
      finding_count: 1,
    }],
    thinking: [],
    tool_calls: [],
    findings: [{
      id: 901,
      task_id: 171,
      agent_id: 701,
      type: 'VULNERABILITY',
      content: vulnContent,
      severity: 'HIGH',
      status: 'PROJECTED',
      is_dead_end: false,
      security_case_id: 501,
      verification_state: 'IMPACT_PROVEN',
      metadata: {
        title: 'levell14.php 数组参数 MD5 严格比较认证绕过',
        vuln_type: 'AUTH_BYPASS',
        entrypoint: 'http://192.168.215.2/levell14.php',
        parameter: 'param1,param2',
        case_id: 501,
        exploit_contract: { core: 'param1[]=1&param2[]=2' },
      },
      created_at: at,
    }],
    milestones: [],
  });

  const data = mocks.state.data!;
  data.works = [{
    id: 71,
    project_id: 1,
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: '192.168.215.2 渗透获取flag', goal: '获取 flag', acceptance: [] },
    tasks: [{ id: 171, project_id: 1, name: '192.168.215.2 渗透获取flag', target: 'http://192.168.215.2/', status: 'GOAL_REACHED', owner_id: 2, started_at: at, completed_at: at }],
    events: [{ id: 1, type: 'work.completed', data: {}, created_at: at }],
    tokens: 4096,
    created_at: at,
    completed_at: at,
    last_event_id: 1,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: 'http://192.168.215.2/ 渗透获取flag', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 71 } }];

  const view = mount();
  await screen.findByText(/1 个 Agent/);
  expect(view.container.querySelector('.ws-finding-highlights')).toBeNull();

  // 任务结束后，收口区直接展示紧凑漏洞卡片且绝不泄露技术细节块
  const conclusionVulns = view.container.querySelector('.ws-conclusion-vulns') as HTMLElement;
  expect(conclusionVulns).not.toBeNull();
  const conclusionCards = conclusionVulns.querySelectorAll('.ws-finding-card');
  expect(conclusionCards).toHaveLength(1);
  expect(within(conclusionCards[0] as HTMLElement).getByText('levell14.php 数组参数 MD5 严格比较认证绕过')).toBeVisible();

  // 对话流中（包含展开「执行过程」后的班次内 finding 卡片）绝不泄露技术细节块
  const chatTranscript = view.container.querySelector('.wb-messages') as HTMLElement;
  expect(chatTranscript).not.toBeNull();
  expect(chatTranscript.textContent).not.toContain('exploit_contract');
  expect(chatTranscript.textContent).not.toContain('param1[]=1&param2[]=2');
  expect(chatTranscript.textContent).not.toContain('success_oracle');
  expect(chatTranscript.textContent).not.toContain('## 技术细节');

  fireEvent.click(view.container.querySelector('.ws-activity-disclosure summary')!);
  const activityDisclosure = view.container.querySelector('.ws-activity-disclosure') as HTMLElement;
  const cards = activityDisclosure.querySelectorAll('.ws-finding-card');
  expect(cards).toHaveLength(1);
  const card = cards[0] as HTMLElement;
  expect(card).toBeVisible();
  expect(within(card).getByText('高危')).toBeVisible();
  expect(within(card).getByText('AUTH_BYPASS')).toBeVisible();
  expect(within(card).getByText('影响已证明')).toBeVisible();
  expect(within(card).getByText('http://192.168.215.2/levell14.php')).toBeVisible();
  expect(within(card).getByText(/以数组形式提交 param1\/param2/)).toBeVisible();
  expect(chatTranscript.textContent).not.toContain('exploit_contract');
  expect(chatTranscript.textContent).not.toContain('param1[]=1&param2[]=2');
  expect(chatTranscript.textContent).not.toContain('success_oracle');

  // 点击摘要卡片，右侧打开关键发现详情
  fireEvent.click(card);
  const inspector = view.container.querySelector('.wb-inspector') as HTMLElement;
  expect(within(inspector).getByRole('heading', { name: '关键发现详情' })).toBeVisible();
  expect(within(inspector).getByRole('button', { name: /查看完整漏洞报告与复现证据/ })).toBeVisible();

  // 正文区域剥离了技术细节块，技术细节与利用契约默认折叠
  const detailSection = inspector.querySelector('.ws-inspector-section') as HTMLElement;
  expect(detailSection.textContent).not.toContain('exploit_contract');

  const techDisclosure = within(inspector).getByText('技术细节与利用契约').closest('details') as HTMLDetailsElement;
  expect(techDisclosure).not.toHaveAttribute('open');
  fireEvent.click(techDisclosure.querySelector('summary')!);
  expect(techDisclosure).toHaveAttribute('open');
  expect(techDisclosure.textContent).toContain('exploit_contract');
  expect(techDisclosure.textContent).toContain('param1[]=1&param2[]=2');
});

it('renders vulnerability cards above achieved objective card with structured lead and numbered step list', async () => {
  const at = '2026-12-10T06:40:00Z';
  const caseItem = {
    ref: { kind: 'case', id: '601', project_id: 1, work_id: 81 },
    title: 'levell14.php 参数类型混淆认证绕过',
    summary: '已观测到的直接安全影响为：提交数组参数绕过严格比较并输出 flag。',
    verification: 'VERIFIED',
    proof_state: 'IMPACT_PROVEN',
    severity: 'HIGH',
    target: 'http://192.168.215.2/levell14.php',
    occurred_at: at,
    sources: [{ work_id: 81 }],
  };
  mocks.get.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/copilot/results/case/601')) {
      return {
        data: {
          item: caseItem,
          conclusion: '已验证可通过提交数组参数绕过认证并输出 flag。',
          steps: [],
          evidence: [],
          path: [],
          properties: [],
          receipts: [],
          availability: {},
        },
      };
    }
    return {
      data: {
        items: [caseItem],
        summary: { total: 1, counts: { case: 1 }, verified_findings: 1, pending_findings: 0, achieved_objectives: 1, restricted: {}, active_work_count: 0 },
        total: 1,
        page: 1,
        page_size: 25,
      },
    };
  });
  mocks.timeline.mockResolvedValue({
    work_id: 81,
    summary: {
      status: 'COMPLETED',
      stage: 'CLOSED',
      elapsed_seconds: 30,
      tokens: 8000,
      task_count: 1,
      completed_task_count: 1,
      agent_count: 1,
      active_agent_count: 0,
      tool_call_count: 0,
      thinking_count: 0,
      intents_pending: 0,
      has_report: false,
      finding_count: 1,
      high_finding_count: 1,
      objective_total: 1,
      objective_achieved: 1,
    },
    tasks: [{ id: 181, name: '目标达成条理化测试', target: 'http://192.168.215.2/', status: 'GOAL_REACHED', phase: 'CLOSED', started_at: at, completed_at: at }],
    objectives: [{
      id: 301,
      task_id: 181,
      title: '取得 flag 并形成完整利用链路',
      description: '读取 flag',
      status: 'ACHIEVED',
      result_summary:
        '在 192.168.215.2 目标系统上通过三级缺陷链取得 flag。链路：(1) GET /leveldo4.php?password=ffifdyop —— 原始 MD5 拼接绕过；(2) GET /levels91.php?a=QNKCDZO&b=s878926199a —— 宽松比较哈希碰撞；(3) POST /levell14.php —— 数组参数使 NULL===NULL 成立并输出 flag。',
      result_value: 'flag-{dsakjhd-asdha-asdhas}',
      achieved_at: at,
    }],
    agents: [],
    thinking: [],
    tool_calls: [],
    findings: [{
      id: 951,
      task_id: 181,
      agent_id: null,
      type: 'VULNERABILITY',
      content: '## 漏洞详细描述\n已观测到的直接安全影响为：提交数组参数绕过严格比较并输出 flag。',
      severity: 'HIGH',
      status: 'PROJECTED',
      is_dead_end: false,
      security_case_id: 601,
      verification_state: 'IMPACT_PROVEN',
      metadata: {
        vuln_type: 'AUTH_BYPASS',
        entrypoint: 'http://192.168.215.2/levell14.php',
        parameter: 'param1,param2',
      },
      created_at: at,
    }],
    milestones: [],
  });

  const data = mocks.state.data!;
  data.works = [{
    id: 81,
    project_id: 1,
    status: 'COMPLETED',
    stage: 'CLOSED',
    spec: { name: '目标达成条理化测试', goal: '获取 flag', acceptance: [] },
    tasks: [{ id: 181, project_id: 1, name: '目标达成条理化测试', target: 'http://192.168.215.2/', status: 'GOAL_REACHED', owner_id: 2, started_at: at, completed_at: at }],
    events: [{ id: 1, type: 'work.completed', data: {}, created_at: at }],
    tokens: 8000,
    created_at: at,
    completed_at: at,
    last_event_id: 1,
  } as unknown as WorkState['works'][number]];
  data.messages = [{ id: 1, role: 'user', content: 'http://192.168.215.2/ 渗透获取flag', metadata: {}, created_at: at }];
  data.decisions = [{ message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 81 } }];

  const view = mount();
  expect(await screen.findByText('flag-{dsakjhd-asdha-asdhas}')).toBeVisible();

  // 收口区漏洞卡片展示在目标达成卡片正上方，且底部不再重复展示同一 case 链接
  const conclusion = view.container.querySelector('.ws-conclusion-section') as HTMLElement;
  const vulnSection = conclusion.querySelector('.ws-conclusion-vulns') as HTMLElement;
  const card = screen.getByLabelText('目标达成结果');
  expect(vulnSection).not.toBeNull();
  expect(within(vulnSection).getByText('发现漏洞')).toBeVisible();
  expect(within(vulnSection).getByText('levell14.php 参数类型混淆认证绕过')).toBeVisible();
  expect(within(vulnSection).getByText('AUTH_BYPASS')).toBeVisible();
  expect(vulnSection.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(conclusion.querySelectorAll('.ws-result-links button')).toHaveLength(0);

  // 点击漏洞卡片高亮选中并打开详情
  const vulnBtn = within(vulnSection).getByRole('button', { name: /levell14\.php 参数类型混淆认证绕过/ });
  fireEvent.click(vulnBtn);
  expect(vulnBtn).toHaveClass('is-selected');
  expect(await screen.findByRole('heading', { name: 'levell14.php 参数类型混淆认证绕过' })).toBeVisible();

  expect(within(card).getByText('目标达成')).toBeVisible();
  expect(within(card).getByText('目标结果')).toBeVisible();
  expect(card.querySelector('.ws-objective-lead')?.textContent).toContain('在 192.168.215.2 目标系统上通过三级缺陷链取得 flag');
  const steps = card.querySelectorAll('.ws-objective-step');
  expect(steps).toHaveLength(3);
  expect(steps[0].querySelector('.ws-objective-step-headline')?.textContent).toBe('GET /leveldo4.php?password=ffifdyop');
  expect(steps[0].querySelector('.ws-objective-step-detail')?.textContent).toContain('原始 MD5 拼接绕过');
  expect(steps[2].querySelector('.ws-objective-step-headline')?.textContent).toBe('POST /levell14.php');
});

it('switches floating top task shortcuts with active turn and hides when no task or revoked', async () => {
  const at = '2026-12-06T03:00:00Z';
  const data = mocks.state.data!;
  data.works = [
    {
      id: 72,
      project_id: 2,
      status: 'RUNNING',
      stage: 'RUNNING',
      spec: { name: '第二轮渗透', goal: '目标二', acceptance: [] },
      tasks: [{ id: 202, project_id: 2, name: '任务二', target: 'https://two.test', status: 'RUNNING', owner_id: 2, started_at: at }],
      events: [],
      tokens: 0,
      created_at: at,
      last_event_id: 0,
    },
    {
      id: 71,
      project_id: null,
      status: 'COMPLETED',
      stage: 'CLOSED',
      spec: { name: '第一轮临时检查', goal: '目标一', acceptance: [] },
      tasks: [{ id: 201, project_id: null, name: '任务一', target: 'https://one.test', status: 'GOAL_REACHED', owner_id: 2, started_at: at, completed_at: at }],
      events: [],
      tokens: 0,
      created_at: at,
      completed_at: at,
      last_event_id: 0,
    },
  ] as unknown as WorkState['works'][number][];
  data.messages = [
    { id: 1, role: 'user', content: '第一轮', metadata: {}, created_at: at },
    { id: 2, role: 'user', content: '第二轮', metadata: {}, created_at: at },
  ];
  data.decisions = [
    { message_id: 1, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 71 } },
    { message_id: 2, decision: { action: 'CREATE', summary: '' }, resolution: { status: 'CREATED', work_id: 72 } },
  ];

  const view = mount();
  const dock = view.container.querySelector('.ws-task-shortcuts-dock') as HTMLElement;
  expect(dock).not.toBeNull();
  expect(dock.dataset.taskId).toBe('202');
  expect(within(dock).getByRole('button', { name: '目标链路' })).toBeVisible();

  // 切换到第一轮后，顶部悬浮菜单同步切换到任务 201（无项目时不含目标链路）
  fireEvent.change(screen.getByRole('combobox', { name: '选择对话轮次' }), { target: { value: 'message-1' } });
  expect(dock.dataset.taskId).toBe('201');
  expect(within(dock).queryByRole('button', { name: '目标链路' })).toBeNull();

  // 点击顶部悬浮菜单打开任务 201 的对应详情弹窗
  fireEvent.click(within(dock).getByRole('button', { name: '实时日志' }));
  expect(screen.getByRole('dialog', { name: '上下文阅读器' })).toHaveClass('ws-inspector-modal');
  expect(await screen.findByRole('heading', { name: '任务一' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '关闭阅读器' }));

  // 撤销访问后隐藏顶部悬浮菜单
  mocks.state = { ...mocks.state, revoked: true };
  view.rerender(
    <ConfirmProvider>
      <ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} />
    </ConfirmProvider>,
  );
  expect(view.container.querySelector('.ws-task-shortcuts-dock')).toBeNull();

  // 无任务时不渲染顶部悬浮菜单
  mocks.state = {
    ...mocks.state,
    revoked: false,
    data: { ...data, works: [], tasks: [] },
  };
  view.rerender(
    <ConfirmProvider>
      <ChatWorkspace bootstrap={bootstrap} conversationId={1} onConversation={vi.fn()} />
    </ConfirmProvider>,
  );
  expect(view.container.querySelector('.ws-task-shortcuts-dock')).toBeNull();
});
