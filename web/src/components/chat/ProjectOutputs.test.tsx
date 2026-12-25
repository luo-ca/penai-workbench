import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import ProjectOutputs from './ProjectOutputs';
const mocks = vi.hoisted(() => ({ catalogue: vi.fn(), results: vi.fn() }));
vi.mock('../../api/projectOutputs', () => ({ getProjectOutputs: mocks.catalogue }));
vi.mock('../../api/results', () => ({ getResults: mocks.results }));
vi.mock('./ResultReader', () => ({ default: ({ reference }: { reference: { id: string; task_id: number } }) => <div>原报告 #{reference.id} · 执行 #{reference.task_id}</div> }));
vi.mock('./ResultsPanel', () => ({ default: ({ scope, initialFilters }: { scope: { task_id: number }; initialFilters: { kind: string } }) => <div>执行 {scope.task_id} / {initialFilters.kind}</div> }));
function mount(path = '/projects/7?tab=results') {
  mocks.catalogue.mockResolvedValue({ items: [{ target: 'https://app.example.test', executions: [
    { id: 81, name: '代码审计 v1', method: 'CODE_AUDIT', created_at: '2026-11-02', runs: [],
      report: { title: '审计报告', executive_summary: '发现接口身份边界问题', generated_at: '2026-11-02', ref: { kind: 'report', id: '15', task_id: 81, project_id: 7 } } },
    { id: 82, name: '渗透测试 v2', created_at: '2026-11-02', runs: [], report: null },
  ] }], total: 1, page: 1, page_size: 12, without_outputs: 2, report_restricted: false });
  mocks.results.mockResolvedValue({ items: [], summary: { counts: { case: 2, evidence: 3 }, verified_findings: 1, pending_findings: 1, achieved_objectives: 0, restricted: {} } });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><ProjectOutputs projectId={7} actorId={2} /></MemoryRouter></QueryClientProvider>);
}
it('automatically shows output editions and reuses the existing report reference', async () => {
  mount();
  expect(await screen.findByRole('heading', { name: 'https://app.example.test/' })).toBeVisible();
  expect(screen.queryByText('新建评估档案')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '报告 · 审计报告 →' }));
  expect(screen.getByText('原报告 #15 · 执行 #81')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'https://app.example.test/' })).toBeNull();
});
it('keeps result categories scoped to the selected execution and links to workbench execution details', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '渗透测试 v2' }));
  expect(await screen.findByText('已验证发现')).toBeVisible();
  expect(screen.getByRole('link', { name: '执行过程 →' })).toHaveAttribute('href', '/chat/execution-runs/82');
  fireEvent.click(screen.getByRole('button', { name: '安全发现2' }));
  expect(screen.getByText('执行 82 / case')).toBeVisible();
});
