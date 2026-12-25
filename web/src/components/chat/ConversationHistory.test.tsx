import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ConversationHistory from './ConversationHistory';
const mocks = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn(), remove: vi.fn(), refresh: vi.fn(), removeStore: vi.fn(), user: { id: 2, role: 'user' as string, is_default_admin: false } }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('../../api/chat', () => ({ listConversations: mocks.list, updateConversation: mocks.update, deleteConversation: mocks.remove }));
vi.mock('../../context/ChatStore', () => ({ refreshConversation: mocks.refresh, removeConversationStore: mocks.removeStore }));
const conversation = { id: 12, title: '访问控制分析', project_id: 1, status: 'ACTIVE', last_activity_at: new Date().toISOString() };
const result = { items: [conversation], total: 1, page: 1, page_size: 30 };
let client: QueryClient;
function Location() { return <output aria-label="地址">{useLocation().pathname}</output>; }
function mount(archived = false) { return render(<MemoryRouter><QueryClientProvider client={client}><ConversationHistory browser archived={archived} onSelect={vi.fn()}/><Location/></QueryClientProvider></MemoryRouter>); }
beforeEach(() => { vi.clearAllMocks(); mocks.user = { id: 2, role: 'user', is_default_admin: false }; client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); mocks.list.mockResolvedValue(result); mocks.update.mockResolvedValue(conversation); mocks.remove.mockResolvedValue(undefined); });
afterEach(() => { cleanup(); client.clear(); });
it('searches through the server and loads additional history pages', async () => {
  mocks.list.mockImplementation(async ({ page, query }) => query ? { ...result, items: [], total: 0 } : page === 1 ? { ...result, total: 31 } : { ...result, page: 2, items: [{ ...conversation, id: 13, title: '更早的对话' }] });
  mount(); await screen.findByRole('button', { name: '访问控制分析' });
  fireEvent.click(screen.getByRole('button', { name: '加载更多' }));
  expect(await screen.findByRole('button', { name: '更早的对话' })).toBeVisible();
  expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }));
  fireEvent.change(screen.getByRole('textbox', { name: '搜索会话标题和正文' }), { target: { value: '正文中的证据' } });
  await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ query: '正文中的证据', page: 1 })));
  expect(await screen.findByText('没有匹配的对话')).toBeVisible();
});
it('renames a conversation with a trimmed name and refreshes its detail', async () => {
  mount(); await screen.findByRole('button', { name: '访问控制分析' });
  fireEvent.keyDown(screen.getByRole('button', { name: '访问控制分析的操作' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: '重命名' }));
  fireEvent.change(screen.getByLabelText('对话名称'), { target: { value: '  新名称  ' } });
  fireEvent.click(screen.getByRole('button', { name: '保存名称' }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(12, { title: '新名称' }));
});
it('restores an archived conversation without deleting any data', async () => {
  mocks.list.mockResolvedValue({ ...result, items: [{ ...conversation, status: 'ARCHIVED' }] }); mount(true);
  await screen.findByRole('button', { name: '访问控制分析' });
  expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ archived: true }));
  fireEvent.keyDown(screen.getByRole('button', { name: '访问控制分析的操作' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: '恢复对话' }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(12, { archived: false }));
  expect(mocks.refresh).toHaveBeenCalledWith(12);
});

it('distinguishes conversations with the same title by project and marks the active item', async () => {
  mocks.list.mockResolvedValue({ ...result, total: 2, items: [conversation, { ...conversation, id: 13, project_id: null }] });
  render(<MemoryRouter initialEntries={['/chat/conversations/12']}><QueryClientProvider client={client}>
    <ConversationHistory onSelect={vi.fn()} />
  </QueryClientProvider></MemoryRouter>);
  const [active, other] = await screen.findAllByRole('button', { name: '访问控制分析' });
  expect(active).toHaveAccessibleDescription(/项目 #1.*会话 #12/);
  expect(other).toHaveAccessibleDescription(/通用咨询.*会话 #13/);
  expect(active).toHaveAttribute('aria-current', 'page');
  expect(other).not.toHaveAttribute('aria-current');
});

it('renders activity status indicator and persistent metadata for all conversations', async () => {
  mocks.list.mockResolvedValue({
    ...result,
    total: 2,
    items: [
      { ...conversation, id: 21, title: 'http://vulnlab.example.com:12234/ 渗透并获取flag', activity_status: 'RUNNING' },
      { ...conversation, id: 22, title: '历史已完成任务', project_id: null, activity_status: 'COMPLETED' },
    ],
  });
  render(
    <MemoryRouter initialEntries={['/chat/conversations/21']}>
      <QueryClientProvider client={client}>
        <ConversationHistory onSelect={vi.fn()} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  const runningBtn = await screen.findByRole('button', { name: 'http://vulnlab.example.com:12234/ 渗透并获取flag' });
  const completedBtn = screen.getByRole('button', { name: '历史已完成任务' });
  expect(runningBtn).toHaveAccessibleDescription(/项目 #1/);
  expect(completedBtn).toHaveAccessibleDescription(/通用咨询/);
  expect(screen.getByLabelText('执行中')).toBeInTheDocument();
  expect(screen.getByLabelText('已完成')).toBeInTheDocument();
});

it('hides delete action for non-admin and active conversations', async () => {
  mocks.list.mockResolvedValue({ ...result, items: [{ ...conversation, status: 'ARCHIVED' }] });
  mount(true);
  await screen.findByRole('button', { name: '访问控制分析' });
  fireEvent.keyDown(screen.getByRole('button', { name: '访问控制分析的操作' }), { key: 'Enter' });
  expect(await screen.findByRole('menuitem', { name: '恢复对话' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: '删除对话' })).toBeNull();
  cleanup();

  mocks.user = { id: 1, role: 'admin', is_default_admin: true };
  mocks.list.mockResolvedValue(result);
  mount(false);
  await screen.findByRole('button', { name: '访问控制分析' });
  fireEvent.keyDown(screen.getByRole('button', { name: '访问控制分析的操作' }), { key: 'Enter' });
  expect(await screen.findByRole('menuitem', { name: '归档对话' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: '删除对话' })).toBeNull();
});

it('allows admin to confirm and delete an archived conversation', async () => {
  mocks.user = { id: 1, role: 'admin', is_default_admin: true };
  mocks.list.mockResolvedValue({ ...result, items: [{ ...conversation, status: 'ARCHIVED' }] });
  render(
    <MemoryRouter initialEntries={['/chat/conversations/12']}>
      <QueryClientProvider client={client}>
        <ConversationHistory browser archived onSelect={vi.fn()} />
        <Location />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: '访问控制分析' });
  fireEvent.keyDown(screen.getByRole('button', { name: '访问控制分析的操作' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: '删除对话' }));
  expect(await screen.findByRole('heading', { name: '删除归档对话' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
  await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith(12));
  expect(mocks.removeStore).toHaveBeenCalledWith(12);
  expect(screen.getByLabelText('地址')).toHaveTextContent('/chat');
});
