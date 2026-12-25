import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { WorkActivity } from '../../api/chat';
import OperationHistory from './OperationHistory';

afterEach(cleanup);
const entry: WorkActivity = { id:'action-1', title:'查看项目概况', summary:'已读取“授权系统”的项目概况和授权信息。',
  kind:'query', status:'COMPLETED', status_label:'已完成', occurred_at:'2026-10-29T08:00:00Z',
  facts:[{label:'授权范围',value:'已配置'},{label:'本次读取',value:'4 项资产 · 3 项漏洞记录 · 1 项报告'}],
  sections:[{title:'授权目标',facts:[],items:['https://portal.example.test']}] };

it('shows the action and result before optional details without a nested payload tree', () => {
  const {container} = render(<OperationHistory entries={[entry]} />);
  expect(screen.getByRole('heading', {name:'查看项目概况'})).toBeVisible();
  expect(screen.getByText('已完成')).toBeVisible();
  expect(screen.getByText('4 项资产 · 3 项漏洞记录 · 1 项报告')).toBeVisible();
  expect(screen.getByText('https://portal.example.test')).not.toBeVisible();
  fireEvent.click(screen.getByText('查看详情'));
  expect(screen.getByText('https://portal.example.test')).toBeVisible();
  expect(container.querySelector('dl dl')).toBeNull();
  expect(container.querySelector('time')).toHaveAttribute('datetime', entry.occurred_at);
});
it('keeps pending and uncertain operations visible with their actual state', () => {
  render(<OperationHistory entries={[{...entry,status:'UNCERTAIN',status_label:'待核对',summary:'实际结果尚未确定，未自动重放此操作。',facts:[],sections:[]}]} />);
  expect(screen.getByText('待核对')).toBeVisible();
  expect(screen.queryByText('已完成')).toBeNull();
});
it('allows reading a long history without dropping older entries', () => {
  render(<OperationHistory entries={Array.from({length:41},(_,index)=>({...entry,id:String(index),title:`查询记录 ${index}`,sections:[]}))} />);
  expect(screen.queryByRole('heading',{name:'查询记录 40'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'显示更多记录（还有 21 条）'}));
  fireEvent.click(screen.getByRole('button',{name:'显示更多记录（还有 1 条）'}));
  expect(screen.getByRole('heading',{name:'查询记录 40'})).toBeVisible();
});
