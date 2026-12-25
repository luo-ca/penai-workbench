import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ResultDetail } from '../../api/results';
import ReportResultView from './ReportResultView';
vi.mock('../ReportDocumentView',()=>({default:()=> <div>完整报告正文</div>}));
afterEach(cleanup);
const detail = {item:{ref:{kind:'report',id:'3',project_id:1,work_id:7},title:'授权系统安全报告'},
  availability:{available:true}, report:{task_id:5, document:{title:'授权系统安全报告',executive_summary:'已验证访问控制问题，影响范围见完整证据。',
    vulnerabilities:[{display_no:'V1',finding_id:8,title:'访问控制问题'}],pending_review:[],blocked:[]}}} as unknown as ResultDetail;
const props={onRetry:vi.fn(),onDownload:vi.fn(),onFinding:vi.fn()};
it('renders the full document in the standalone result reader',()=>{
  render(<ReportResultView {...props} detail={detail} />);
  expect(screen.getByText('完整报告正文')).toBeVisible();
  expect(screen.queryByRole('region',{name:'报告摘要'})).toBeNull();
});
it('keeps an unarchived report explicit instead of showing an empty preview',()=>{
  render(<ReportResultView {...props} detail={{...detail,availability:{available:false,reason:'正文尚未归档'}}} />);
  expect(screen.getByText('正文尚未归档')).toBeVisible();
  expect(screen.queryByRole('button',{name:'展开阅读'})).toBeNull();
});
it('keeps archived Markdown downloads available in the full reader',()=>{
  render(<ReportResultView {...props} detail={{...detail,report:{task_id:5,available:true,markdown:'归档正文'}}} />);
  fireEvent.click(screen.getByRole('button',{name:'下载正文'}));
  expect(props.onDownload).toHaveBeenCalledWith('/api/copilot/results/reports/5/markdown','report-5.md');
});
