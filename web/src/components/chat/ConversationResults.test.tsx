import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ConversationResults from './ConversationResults';
const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('../../api/results', () => ({ getResults: mocks.list, resultLabels: { report: '报告', VERIFIED: '已验证' } }));
afterEach(() => { cleanup(); mocks.list.mockReset(); });
const summary = { verified_findings: 1, achieved_objectives: 0, restricted: {}, counts: { report: 1 } };
const report = { ref: { kind: 'report', id: '8' }, title: '权限复核报告', summary: '复核了三个访问组。', verification: 'VERIFIED' };
const page = { items: [report], summary, total: 1, page_size: 8 };

it('shows a newly archived delivery in the transcript and opens the selected report', async () => {
  mocks.list.mockResolvedValueOnce({ ...page, items: [], total: 0 }).mockResolvedValue(page);
  const read = vi.fn();
  render(<ConversationResults id={1} workId={2} onRead={read} />);
  await screen.findByText('当前可见范围暂无归档成果。');
  fireEvent(document, new Event('visibilitychange'));
  fireEvent.click(await screen.findByRole('button', { name: report.title }));
  expect(screen.queryByText(report.summary)).toBeNull();
  expect(read).toHaveBeenCalledWith(report);
});

it('discards late results and clears previous scope immediately', async () => {
  let finish: (value: typeof page) => void = () => {};
  mocks.list.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ ...page, items: [], total: 0 });
  const view = render(<ConversationResults id={1} onRead={vi.fn()} />);
  view.rerender(<ConversationResults id={2} workId={7} taskId={9} onRead={vi.fn()} />);
  await screen.findByText('当前可见范围暂无归档成果。');
  expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ conversation_id: 2, work_id: 7, task_id: 9, include_related: false }), expect.any(AbortSignal));
  await act(async () => finish(page));
  expect(screen.queryByText(report.title)).toBeNull();
});
