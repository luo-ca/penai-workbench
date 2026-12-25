import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ResultReadingView from './ResultReadingView';
import type { ResultDetail } from '../../api/results';
const detail = { item: { ref: { kind: 'objective', id: '1' }, reading: { title: '验证订单边界', category: '测试目标', status_reason: '验收尚未完成',
  blocks: [{ kind: 'conditions', title: '验收条件', conditions: [{ label: '订单访问', relation: 'all', children: [{ label: '测试账号', relation: 'any', children: [{ label: '账号 A', children: [] }, { label: '账号 B', children: [] }] }, { label: '保存实际响应', children: [] }] }] },
    { kind: 'facts', title: '取证范围', facts: [{ label: '身份', value: 'tester' }, { label: '目标', value: 'https://target.example.test' }] }], related: [], technical: [] } }, path: [] } as unknown as ResultDetail;
afterEach(cleanup);
it('preserves all/any condition structure and displays readable facts', () => {
  render(<ResultReadingView detail={detail} onSelect={vi.fn()} />);
  expect(screen.getByText('全部满足：')).toBeVisible(); expect(screen.getByText('任一满足：')).toBeVisible();
  expect(screen.getByText('账号 A')).toBeVisible(); expect(screen.getByText('账号 B')).toBeVisible();
  expect(screen.getByText('tester')).toBeVisible(); expect(screen.queryByText('predicate')).toBeNull();
});
it('shows the authoritative state of a linked result without asserting it was verified', () => {
  const value = structuredClone(detail); value.item.reading!.related = [{ label: '仍需复核的访问线索', ref: { kind: 'case', id: '7' }, state: 'OBSERVED' }];
  render(<ResultReadingView detail={value} onSelect={vi.fn()} />);
  expect(screen.getByRole('button', { name: /仍需复核的访问线索 · 已有观察/ })).toBeVisible();
});
