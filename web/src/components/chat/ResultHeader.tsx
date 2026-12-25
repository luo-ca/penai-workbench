import { Expand, ExternalLink } from "lucide-react";
import { Button } from "../../ui";
import { resultLabels, resultLink, type ResultItem, type ResultRef } from "../../api/results";
import EvidenceAddress from '../EvidenceAddress';
import { evidenceBasisLabels } from '../../utils/evidencePresentation';

export function ResultBadge({ value }: { value?: string | null }) {
  return value ? <span className={`wb-result-badge is-${value.toLowerCase()}`}>{resultLabels[value] || value}</span>
    : <span className="wb-result-muted">不适用</span>;
}

export default function ResultHeader({ item, onCopy, onRefresh, onAsk, onExpand, canExpand = true, titledByPanel = false }: {
  titledByPanel?: boolean;
  item: ResultItem;
  onCopy: () => void;
  onRefresh: () => void;
  onAsk?: (ref: ResultRef, title: string) => void;
  onExpand?: () => void;
  canExpand?: boolean;
}) {
  if (titledByPanel) return <header className="ws-reader-toolbar">
    <span>{item.reading?.status_label || resultLabels[item.verification] || item.verification}</span>
    {onAsk && <button onClick={() => onAsk(item.ref, item.title)}>就此追问</button>}
    <details><summary>更多操作</summary><div>
      <button onClick={onCopy}>复制成果链接</button><button onClick={onRefresh}>刷新详情</button>
    </div></details>
  </header>;
  return <header className="wb-result-detail-head">
    <p className="wb-kicker">{item.reading?.category || resultLabels[item.ref.kind]} · #{item.ref.id}</p>
    <h2>{item.reading?.title || item.title}</h2>
    {item.reading?.description_basis && <p className="wb-result-description-basis">{evidenceBasisLabels[item.reading.description_basis]} · 说明以归档材料为依据，验证状态见关联成果。</p>}
    <div className="wb-result-statuses">
      {item.severity && <ResultBadge value={item.severity} />}
      {item.reading ? <span className="wb-result-badge">{item.reading.status_label}</span> : <ResultBadge value={item.verification} />}
      {!item.reading && item.proof_state && item.proof_state !== item.verification && <ResultBadge value={item.proof_state} />}
      {item.delivery_state && <ResultBadge value={item.delivery_state} />}
      {item.environment_state && <ResultBadge value={item.environment_state} />}
    </div>
    {item.target && <div className="wb-result-target"><EvidenceAddress value={item.target} /></div>}
    {onExpand && <div className="wb-actions wb-result-reading-actions">
      <Button onClick={onExpand} disabled={!canExpand}><Expand size={15} />展开阅读</Button>
      <a className="wb-result-open" href={resultLink(item.ref)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />独立页面阅读</a>
    </div>}
    <div className="wb-actions">
      <button onClick={onCopy}>复制成果链接</button>
      {onAsk && <button onClick={() => onAsk(item.ref, item.title)}>就此追问</button>}
      <button onClick={onRefresh}>刷新详情</button>
    </div>
  </header>;
}
