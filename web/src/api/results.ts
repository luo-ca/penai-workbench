import api from './client';
import type { DiscoveryStep, ReportData, HttpDiscoveryExchange, EvidenceDescriptionBasis, EvidenceDescription } from './types';

export type ResultKind = 'case' | 'objective' | 'capability' | 'artifact' | 'evidence' | 'report';
export interface ResultRef { kind: ResultKind; id: string; project_id?: number | null; work_id?: number | null; task_id?: number | null; assessment_round_id?: number | null; execution_cycle?: number | null; snapshot_id?: number | null; }
export interface ResultScope { task_id?: number; project_id?: number; work_id?: number; conversation_id?: number; include_related?: boolean; assessment_round_id?: number; execution_cycle?: number; }
export interface ResultQuery { kind?: string; verification?: string; delivery?: string; q?: string; page?: number; page_size?: number; }
export interface ResultFilter extends ResultScope, ResultQuery {}
export interface ResultView { scope: ResultScope; reference?: ResultRef; filters?: ResultQuery; }
export interface ResultSource { task_id: number | null; task_name: string | null; work_id: number | null; work_name: string | null; revision: number | null; }
export interface ReadingFact { label: string; value: string; }
export interface ReadingCondition { label: string; relation?: 'all' | 'any' | null; children: ReadingCondition[]; }
export interface ReadingBlock { kind: 'text' | 'facts' | 'conditions' | 'code' | 'http'; title: string; text?: string | null; facts: ReadingFact[]; conditions: ReadingCondition[]; http_exchanges: HttpDiscoveryExchange[]; }
export interface RelatedResult { label: string; ref: ResultRef; state?: string | null; }
export interface ResultReading { title: string; category: string; lead: string; status_label: string; status_reason: string; subject?: string | null; description_basis?: EvidenceDescriptionBasis | null; blocks: ReadingBlock[]; related: RelatedResult[]; technical: ReadingFact[]; }
export interface ResultItem { reading?: ResultReading | null; ref: ResultRef; title: string; summary?: string | null; target?: string | null; verification: string; proof_state?: string | null; severity?: string | null; delivery_state?: string | null; environment_state?: string | null; occurred_at: string; sources: ResultSource[]; }
export interface ResultSummary { assessment_round_id?: number | null; assessment_round_name?: string | null; resolved_findings?: number; task_id?: number | null; task_name?: string | null; total: number; counts: Record<string, number>; verified_findings: number; pending_findings: number; achieved_objectives: number; platform_accepted: number; restricted: Record<string, string>; work_ids: number[]; include_related: boolean; active_work_count: number; }
export interface ResultPage { items: ResultItem[]; total: number; page: number; page_size: number; summary: ResultSummary; }
export interface ResultEvidence { presentation?: EvidenceDescription | null; id: number | string; task_id?: number; artifact_type: string; summary?: string; mime_type?: string; sha256?: string; media_url?: string; capture_id?: number; source_action_id?: number; page_index?: number; page_count?: number; ref?: ResultRef; }
export interface ResultDetail {
  presentation?: import('./types').VulnerabilityExplanation | null; item: ResultItem; conclusion?: string | null; impact?: string | null; remediation?: string | null; steps: DiscoveryStep[]; evidence: ResultEvidence[]; path: { path_id: number; title: string; status: string; ordinal?: number; case_title?: string; ref?: ResultRef; reason?: string }[]; properties: { label: string; value: unknown }[]; result_value?: unknown; receipts: { id: number; action: string; status: string; created_at: string; http_status?: number; accepted?: boolean }[]; report?: ReportData & { available: boolean }; availability: Record<string, unknown>; }
export const getResults = async (filter: ResultFilter, signal?: AbortSignal) => (await api.get<ResultPage>('/api/copilot/results', { params: filter, signal })).data;
export const getResultSummary = async (scope: ResultFilter, signal?: AbortSignal) => (await api.get<ResultSummary>('/api/copilot/results/summary', { params: scope, signal })).data;
export const getResult = async (ref: ResultRef, signal?: AbortSignal) => {
  const url = `/api/copilot/results/${ref.kind}/${encodeURIComponent(ref.id)}`;
  const params = Object.fromEntries(['task_id', 'assessment_round_id', 'execution_cycle', 'snapshot_id'].flatMap((key) => {
    const value = ref[key as keyof ResultRef]; return value ? [[key, value]] : [];
  }));
  return (await api.get<ResultDetail>(url, Object.keys(params).length ? { params, signal } : { signal })).data;
};
export const resultLink = (ref: ResultRef) => `/chat/results?${new URLSearchParams(Object.entries(ref).filter(([, value]) => value != null).map(([key, value]) => [key, String(value)]))}`;
export const resultLabels: Record<string, string> = { case: '漏洞', objective: '目标达成', capability: '权限与能力', artifact: '利用成果', evidence: '证据', report: '报告', VERIFIED: '已验证', PENDING: '待验证', NO_RESULT: '无已验证结果', INVALIDATED: '已失效', REFUTED: '已证伪', RECORDED: '已记录', RESOLVED: '复测通过', DUPLICATE: '重复问题', RISK_ACCEPTED: '已接受风险', UNTESTED: '未验证', OBSERVED: '已有观察', REPRODUCED: '已复现', IMPACT_PROVEN: '影响已证明', OPEN: '尚未达成', ACHIEVED: '已达成', AVAILABLE: '当前可用', LOST: '已失效', NOT_READY: '未就绪', READY: '待交付', DRAFT: '草稿', SUBMITTED: '已提交', ACCEPTED: '已接受', REJECTED: '已拒绝', DELIVERED: '平台已接受', LOCAL_ONLY: '仅本地保存', UNCERTAIN: '待核对', INCORRECT: '平台未接受', FAILED: '失败', CLOSED: '已释放', STARTING: '启动中', STOPPING: '释放中', LOCAL_VERIFIED: '本地已验证', RUNNING: '运行中', HTTP_RESPONSE: 'HTTP 响应', NOT_STARTED: '未开始', PARTIAL: '部分完成', COMPLETE: '完整路径', BROKEN: '路径已失效', CRITICAL: '严重', HIGH: '高危', MEDIUM: '中危', LOW: '低危', INFO: '信息', COMMAND_OUTPUT: '命令输出', SCRIPT_OUTPUT: '脚本输出', HTTP_EXCHANGE: 'HTTP 交换', LIVE_BROWSER_SCREENSHOT: '浏览器现场', LIVE_TERMINAL_SCREENSHOT: '终端现场', HTTP_RESPONSE_RENDER: '响应截图', IMAGE_ARTIFACT: '图片证据', SESSION: '会话', CREDENTIAL: '凭证', FOOTHOLD: '利用落点', INITIAL: '初始条件', VULNERABILITY: '漏洞验证', HUMAN: '人工记录' };
