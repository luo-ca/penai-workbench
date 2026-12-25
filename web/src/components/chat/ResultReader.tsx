import VulnerabilityExplanationView from '../VulnerabilityExplanationView';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Spinner, toast } from '../../ui';
import { fmtTime } from '../../ui/format';
import api from '../../api/client';
import { apiErrorMessage, apiFileErrorMessage } from '../../api/errors';
import { copyToClipboard } from '../../utils/clipboard';
import { resultLabels, resultLink, type ResultRef } from '../../api/results';
import { useResultDetail } from '../../hooks/useResultDetail';
import type { ReportScreenshot } from '../../api/types';
import DiscoveryProcessViewer from '../DiscoveryProcessViewer';
import EvidenceGallery from '../EvidenceGallery';
import { EvidenceAccessContext } from '../EvidenceAccessContext';
import ReportResultView from './ReportResultView';
import CopilotMarkdown from '../copilot/CopilotMarkdown';
import ResultReadingView, { ReadingFacts } from './ResultReadingView';
import ResultHeader, { ResultBadge } from './ResultHeader';
import ResultPreview from './ResultPreview';
import ResultSourceLinks from './ResultSourceLinks';

const access = { outputUrl: (id: number) => `/api/copilot/results/evidence/${id}/download`, reportMediaUrl: (task: number, id: string) => `/api/copilot/results/reports/${task}/media/${encodeURIComponent(id)}` };
const labels: Record<string, string> = { status: '状态', state: '状态', target: '目标', host: '主机', port: '端口', username: '账号', privilege: '权限', scope: '范围', protocol: '协议', method: '方法', url: '地址', request: '请求', response: '响应', headers: '请求头', body: '正文', stdout: '标准输出', stderr: '错误输出', output: '输出', command: '命令', identity: '身份', capability_type: '能力类型', asset_id: '资产编号', description: '说明', role: '角色', data: '取证数据' };

export function StructuredValue({ value }: { value: unknown }) {
  const [count, setCount] = useState(50);
  if (value === null || value === undefined || value === '') return <span className="wb-result-muted">未记录</span>;
  if (typeof value === 'boolean') return <span>{value ? '是' : '否'}</span>;
  if (Array.isArray(value)) return <div className="wb-result-values">{value.slice(0, count).map((item, index) => <StructuredValue key={index} value={item} />)}{count < value.length && <button onClick={() => setCount(count + 50)}>继续显示（还有 {value.length - count} 项）</button>}</div>;
  if (typeof value === 'object') return <dl className="wb-result-properties">{Object.entries(value as Record<string, unknown>).map(([key, item]) => <div key={key}><dt>{labels[key] || key}</dt><dd><StructuredValue value={item} /></dd></div>)}</dl>;
  return <span className="wb-result-text">{resultLabels[String(value)] || String(value)}</span>;
}

function TextEvidence({ id }: { id: string }) {
  const [text, setText] = useState(''); const [offset, setOffset] = useState<number | null>(0); const [loaded, setLoaded] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const serial = useRef(0);
  useEffect(() => { serial.current++; setText(''); setOffset(0); setLoaded(false); setError(''); setBusy(false); }, [id]);
  const read = async () => { const generation = serial.current; setBusy(true); try { const { data } = await api.get<{ text: string; next_offset: number | null }>(`/api/copilot/results/evidence/${id}/content`, { params: { offset: offset || 0 } }); if (generation !== serial.current) return; setText((current) => current + data.text); setOffset(data.next_offset); setLoaded(true); setError(''); } catch (cause) { if (generation === serial.current) setError(apiErrorMessage(cause, '完整输出读取失败')); } finally { if (generation === serial.current) setBusy(false); } };
  return <section className="wb-result-section"><h3>完整输出</h3>{error && <p role="alert" className="wb-notice is-error">{error}</p>}{loaded && <pre className="wb-result-output">{text || '该输出文件为空'}</pre>}{(!loaded || offset !== null) && <button disabled={busy} onClick={() => void read()}>{busy ? '读取中…' : loaded ? '读取下一段' : '读取归档输出'}</button>}</section>;
}

export default function ResultReader({ reference, onSelect, onAsk, visible = true, compact = false, titledByPanel = false }: { titledByPanel?: boolean; visible?: boolean; compact?: boolean; reference: ResultRef; onSelect: (ref: ResultRef) => void; onAsk?: (ref: ResultRef, title: string) => void }) {
  const [retry, setRetry] = useState(0);
  const { detail, error, loading } = useResultDetail(reference, retry, visible);
  const [expanded, setExpanded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [imgAttempt, setImgAttempt] = useState(0);
  useEffect(() => { setImgError(false); setImgAttempt(0); }, [reference.kind, reference.id, retry]);
  const download = async (url: string, name: string) => { try { const { data } = await api.get(url, { responseType: 'blob' }); const target = URL.createObjectURL(data); const anchor = document.createElement('a'); anchor.href = target; anchor.download = name; anchor.click(); URL.revokeObjectURL(target); } catch (cause) { toast.error(await apiFileErrorMessage(cause, '文件不可用，请检查归档状态或权限')); } };
  const copy = async (value: string) => { await copyToClipboard(value); };
  const header = detail && <ResultHeader titledByPanel={titledByPanel} item={detail.item} onCopy={() => void copy(new URL(resultLink(detail.item.ref), window.location.origin).href)}
    onRefresh={() => setRetry(retry + 1)} onAsk={onAsk} />;
  const show = (content: ReactNode) => compact ? <>
    {detail ? <article className="wb-result-reader is-compact">
      <ResultHeader item={detail.item} onCopy={() => void copy(new URL(resultLink(detail.item.ref), window.location.origin).href)}
        onRefresh={() => setRetry(retry + 1)} onAsk={onAsk} onExpand={() => setExpanded(true)}
        canExpand={!detail.report || !!detail.availability.available} />
      <ResultPreview detail={detail} />
    </article> : content}
    {expanded && <Modal open onOpenChange={setExpanded} title={`${resultLabels[reference.kind]}阅读`} size="full">
      <div className="wb-result-full-reader">{content}</div>
    </Modal>}
  </> : content;
  if (loading) return show(<div className="wb-result-loading" role="status"><Spinner />正在读取成果…</div>);
  if (error || !detail) return show(<div className="wb-notice is-error" role="alert">{error || '成果不存在'}<button onClick={() => setRetry(retry + 1)}>重试</button></div>);
  const { item } = detail;
  const screenshots = detail.evidence.filter((value) => value.media_url).map((value) => ({ id: String(value.id), filename: String(value.id), caption: value.summary || '图片证据', presentation: value.presentation, capture_type: value.artifact_type, mime_type: value.mime_type || 'image/png', source_action_id: value.source_action_id, page_index: value.page_index, page_count: value.page_count })) as ReportScreenshot[];
  const sources = <section className="wb-result-section result-reader-sources"><h3>来源执行记录</h3><ResultSourceLinks sources={item.sources} /><time dateTime={item.occurred_at}>{new Date(item.occurred_at).toLocaleString('zh-CN')}</time></section>;
  const body = <>
    {header}
    {!detail.report && sources}
    {item.reading && !detail.report ? <>
      <ResultReadingView detail={detail} onSelect={onSelect} />
      {detail.availability.credential && <p className="wb-notice">{String(detail.availability.credential)}，请联系项目管理员核对授权。</p>}
      {item.ref.kind === 'artifact' && detail.result_value != null && <section className="wb-result-section"><h3>凭证或会话内容</h3><StructuredValue value={detail.result_value} />{typeof detail.result_value === 'string' && <button onClick={() => void copy(detail.result_value as string)}>复制凭证内容</button>}</section>}
      {(detail.evidence.length > 0 || item.ref.kind !== 'evidence') && <section className="wb-result-section"><h3>关联证据</h3>{screenshots.length > 0 && <EvidenceGallery taskId={item.sources[0]?.task_id || 0} screenshots={screenshots} mediaUrlFor={(shot) => detail.evidence.find((value) => String(value.id) === shot.id)?.media_url} />}{detail.evidence.filter((value) => value.ref).map((value) => <button className="wb-result-evidence-link" key={value.id} onClick={() => onSelect(value.ref!)}>{value.summary || '取证材料'} →</button>)}{!detail.evidence.length && <p className="wb-result-muted">尚未关联可读取的证据，不能据此认定已完成验证。</p>}</section>}
      {item.ref.kind === 'evidence' && <section className="wb-result-section"><h3>归档文件</h3>{detail.availability.has_file ? <><p className="wb-result-muted">{String(detail.availability.mime_type || '文件格式未记录')}{detail.availability.size != null ? ` · ${Number(detail.availability.size).toLocaleString()} 字节` : ''}{detail.availability.integrity ? ` · 完整性：${String(detail.availability.integrity)}` : ''}</p><button onClick={() => void download(`/api/copilot/results/evidence/${item.ref.id}/download`, `evidence-${item.ref.id}`)}>下载原始证据</button>{detail.availability.reason && <p role="alert" className="wb-notice">{String(detail.availability.reason)}</p>}{['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(String(detail.availability.mime_type)) && (imgError ? <p role="alert" className="wb-notice">图片文件无法读取，请核对归档状态。<button onClick={() => { setImgError(false); setImgAttempt((n) => n + 1); }}>重试加载</button></p> : <img key={imgAttempt} className="wb-result-image" src={`/api/copilot/results/evidence/${item.ref.id}/media`} alt={item.title} onError={() => setImgError(true)} />)}{(!detail.availability.mime_type || String(detail.availability.mime_type).startsWith('text/') || detail.availability.mime_type === 'application/json') && <TextEvidence id={item.ref.id} />}</> : <p className="wb-result-muted">取证内容保存在上方记录中，未归档独立文件。</p>}</section>}
      <details className="wb-reading-technical"><summary>编号与完整性</summary><ReadingFacts facts={item.reading.technical} /></details>
    </> : <>
    {detail.report ? <ReportResultView documentFirst={titledByPanel} detail={detail} onRetry={() => setRetry(retry + 1)}
      onDownload={(url, name) => void download(url, name)} onFinding={(id) => { void api.get<ResultRef>(`/api/copilot/results/finding/${id}`).then(({ data }) => onSelect(data)).catch((cause) => toast.error(apiErrorMessage(cause, '发现详情不可用'))); }} /> : <>
      <section className="wb-result-section"><h3>结论</h3><CopilotMarkdown>{detail.conclusion || item.summary || '此成果尚未记录结论。'}</CopilotMarkdown></section>
      {item.ref.kind === 'case' && detail.presentation ? <VulnerabilityExplanationView explanation={detail.presentation}><details className="reading-disclosure"><summary>查看原始动作证据</summary><DiscoveryProcessViewer steps={detail.steps} /></details></VulnerabilityExplanationView> : item.ref.kind === 'case' && <><section className="wb-result-section"><h3>实际影响</h3><CopilotMarkdown>{detail.impact || '尚未归档具体影响说明，以现有证明状态和证据为准。'}</CopilotMarkdown></section><section className="wb-result-section"><h3>复现过程</h3><DiscoveryProcessViewer steps={detail.steps} /></section><section className="wb-result-section"><h3>修复建议</h3><CopilotMarkdown>{detail.remediation || '尚未归档针对该问题的修复建议。'}</CopilotMarkdown></section></>}
      {!!detail.path.length && <section className="wb-result-section"><h3>关联利用路径</h3><ol className="wb-result-path">{detail.path.map((step, index) => <li key={`${step.path_id}-${index}`}><span>{step.title} · {resultLabels[step.status] || step.status}</span>{step.ref && <button onClick={() => onSelect(step.ref!)}>{step.ordinal}. {step.case_title}</button>}{step.reason && <p>{step.reason}</p>}</li>)}</ol></section>}
      {!!detail.availability.credential && <p className="wb-notice">{String(detail.availability.credential)}，请联系项目管理员核对授权。</p>}
      {item.ref.kind === 'evidence' && !detail.availability.has_file && <p className="wb-result-muted">该证据仅有结构化记录，未归档独立文件。</p>}
      {!!detail.properties.length && <section className="wb-result-section"><h3>成果记录</h3><dl className="wb-result-properties">{detail.properties.map((property) => <div key={property.label}><dt>{property.label}</dt><dd><StructuredValue value={property.value} /></dd></div>)}</dl></section>}
      {detail.result_value != null && <section className="wb-result-section"><h3>取证内容</h3><StructuredValue value={detail.result_value} />{typeof detail.result_value === 'string' && <button onClick={() => void copy(detail.result_value as string)}>复制结果</button>}</section>}
      {!!detail.receipts.length && <section className="wb-result-section"><h3>平台动作与回执</h3><div className="wb-table-wrap"><table className="wb-table"><thead><tr><th>动作</th><th>状态</th><th>平台结果</th><th>时间</th></tr></thead><tbody>{detail.receipts.map((receipt) => <tr key={receipt.id}><td>{({ START: '启动环境', STATUS: '核对状态', SUBMIT: '提交结果', STOP: '释放环境', LIST: '获取题目' } as Record<string, string>)[receipt.action] || receipt.action}</td><td><ResultBadge value={receipt.status} /></td><td>{receipt.accepted === true ? '已接受' : receipt.accepted === false ? '未接受' : receipt.http_status || '无确定回执'}</td><td>{fmtTime(receipt.created_at)}</td></tr>)}</tbody></table></div></section>}
      <section className="wb-result-section"><h3>关联证据</h3>{screenshots.length > 0 && <EvidenceGallery taskId={item.sources[0]?.task_id || 0} screenshots={screenshots} mediaUrlFor={(shot) => detail.evidence.find((value) => String(value.id) === shot.id)?.media_url} />}{detail.evidence.filter((value) => value.ref).map((value) => <button className="wb-result-evidence-link" key={value.id} onClick={() => onSelect(value.ref!)}>{resultLabels[value.artifact_type] || value.artifact_type} · {value.summary || `证据 #${value.id}`} →</button>)}{!detail.evidence.length && <p className="wb-result-muted">暂无已关联的证据记录。</p>}</section>
      {item.ref.kind === 'evidence' && !!detail.availability.has_file && <><div className="wb-actions"><button onClick={() => void download(`/api/copilot/results/evidence/${item.ref.id}/download`, `evidence-${item.ref.id}`)}>下载原始证据</button></div>{['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(String(detail.availability.mime_type)) && <img className="wb-result-image" src={`/api/copilot/results/evidence/${item.ref.id}/media`} alt={item.title} onError={(event) => { event.currentTarget.alt = '图片文件无法读取，请下载原始证据核对'; }} />}{(!detail.availability.mime_type || String(detail.availability.mime_type).startsWith('text/') || detail.availability.mime_type === 'application/json') && <TextEvidence id={item.ref.id} />}</>}
    </>}
    </>}
    {detail.report && sources}
  </>;
  return show(<EvidenceAccessContext.Provider value={access}><article className="wb-result-reader">{body}</article></EvidenceAccessContext.Provider>);
}
