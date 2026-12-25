import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ChatMessages from './ChatMessages';
import type { WorkState } from '../../api/chat';

afterEach(cleanup);
const props = { onWork: vi.fn(), onResults: vi.fn(), onPublish: vi.fn(), onRefresh: vi.fn(), canPublish: false };
const data = {
  messages: [{ id: 1, role: 'assistant', content: '### 结论\n\n已完成查询。\n\n#### 修复建议\n\n- 第一项\n- 第二项\n\n```python\nprint("ok")\n```', metadata: { streaming: true, run_id: 2 } }],
  run: { id: 2, status: 'RUNNING', desired_state: 'RUNNING', completed_at: null },
  actions: [], attachments: [], decisions: [],
} as unknown as WorkState;

it('renders structured Markdown and streaming status in one response', () => {
  const { container, rerender } = render(<ChatMessages {...props} data={data} />);
  expect(container.querySelectorAll('article')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: '结论' })).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('正在回复')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '复制回复' })).not.toBeInTheDocument();
  expect(container.querySelector('.wb-chat-prose')).toBeInTheDocument();
  rerender(<ChatMessages {...props} data={{ ...data, messages: [{ ...data.messages[0], metadata: { streaming: false } }] }} />);
  expect(screen.queryByText('正在回复')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '复制回复' })).toBeInTheDocument();
  expect(container.querySelectorAll('article')).toHaveLength(1);
});

it('stops showing streaming when a run is paused or failed', () => {
  render(<ChatMessages {...props} data={{ ...data, run: { ...data.run!, status: 'FAILED' } }} />);
  expect(screen.queryByText('正在回复')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '复制回复' })).toBeInTheDocument();
});
it('keeps the work boundary when opening a result linked in a reply', () => {
  render(<ChatMessages {...props} data={{ ...data, messages: [{ ...data.messages[0], content:
    '[查看漏洞](/chat/results?kind=case&id=8&project_id=1&work_id=7)' }] }} />);
  fireEvent.click(screen.getByRole('link', { name: '查看漏洞' }));
  expect(props.onResults).toHaveBeenCalledWith({ project_id: 1, work_id: 7 }, { kind: 'case', id: '8', project_id: 1, work_id: 7 });
});

it('shows structured milestones in order and preserves unclassified replies', () => {
  const createdAt = '2026-12-04T06:30:00Z';
  render(<ChatMessages {...props} data={{ ...data, messages: [
    { id: 1, role: 'user', content: '请整理权限复查结果', metadata: {}, created_at: createdAt },
    { id: 2, role: 'assistant', content: '已记录申请。', metadata: { reply_to: 1 }, created_at: createdAt },
    { id: 3, role: 'assistant', content: '审批结果原文', metadata: { authorization_notice: { request_id: 10, outcome: 'CREATED', work_id: 21 } }, created_at: createdAt },
    { id: 4, role: 'assistant', content: '工作已收口。', metadata: { system_notice: true, work_status: 'COMPLETED', work_id: 21 }, created_at: createdAt },
    { id: 5, role: 'assistant', content: '旧记录仍可阅读。', metadata: {}, created_at: createdAt },
  ], decisions: [{ message_id: 1, decision: { action: 'QUERY', summary: '复查结果' }, resolution: { request_id: 10, status: 'PENDING_AUTHORIZATION' } }] }} />);
  const notices = screen.getAllByRole('article').filter((article) => article.hasAttribute('aria-label'));
  expect(notices.map((article) => article.getAttribute('aria-label'))).toEqual(['已提交授权申请', '授权申请已批准', '工作已完成']);
  expect(screen.getByText('旧记录仍可阅读。')).toBeVisible();
  expect(screen.getByText('审批结果原文')).not.toBeVisible();
});

it.each([
  [{ authorization_notice: { request_id: 10, outcome: 'REJECTED' } }, '授权申请未通过'],
  [{ authorization_notice: { request_id: 10, outcome: 'NEEDS_INPUT' } }, '已批准，仍需补充信息'],
  [{ system_notice: true, work_id: 21, work_status: 'PAUSED' }, '工作已暂停'],
  [{ system_notice: true, work_id: 21, work_status: 'FAILED' }, '工作执行异常'],
])('uses the recorded outcome to label a milestone', (metadata, title) => {
  render(<ChatMessages {...props} data={{ ...data, messages: [{
    id: 1, role: 'assistant', created_at: '2026-12-04T06:30:00Z', content: '原始通知内容', metadata,
  }] }} />);
  expect(screen.getByRole('article', { name: title })).toBeVisible();
});

it('skips rendering whitespace-only non-streaming assistant messages', () => {
  const { container } = render(
    <ChatMessages
      {...props}
      data={{
        ...data,
        messages: [
          { id: 1, role: 'assistant', content: '\n\n\n', created_at: '2026-12-04T06:30:00Z', metadata: { streaming: false } },
        ],
      }}
    />,
  );
  expect(container.querySelectorAll('article')).toHaveLength(0);
});
