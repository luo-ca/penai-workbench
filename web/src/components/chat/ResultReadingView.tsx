import { useState } from 'react';
import type { ResultDetail, ResultRef, ReadingCondition, ReadingFact } from '../../api/results';
import { resultLabels } from '../../api/results';
import { HttpEvidence } from '../DiscoveryProcessViewer';
import CopilotMarkdown from '../copilot/CopilotMarkdown';

export function ReadingFacts({ facts }: { facts: ReadingFact[] }) {
  return <dl className="wb-reading-facts">{facts.map((fact, index) => <div key={`${fact.label}-${index}`}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>;
}
function Conditions({ nodes }: { nodes: ReadingCondition[] }) {
  return <ul className="wb-reading-conditions">{nodes.map((node, index) => <li key={index}><strong>{node.relation === 'all' ? '全部满足：' : node.relation === 'any' ? '任一满足：' : ''}</strong>{node.label}{node.children?.length > 0 && <Conditions nodes={node.children} />}</li>)}</ul>;
}
function RecordedText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return <><pre className="wb-result-output">{expanded ? text : text.slice(0, 12000)}</pre>{text.length > 12000 && <button onClick={() => setExpanded(!expanded)}>{expanded ? '收起输出' : '展开已加载的完整输出'}</button>}</>;
}
export default function ResultReadingView({ detail, onSelect }: { detail: ResultDetail; onSelect: (ref: ResultRef) => void }) {
  const reading = detail.item.reading!;
  return <div className="wb-reading">
    <p className="wb-reading-verdict">{reading.status_reason}</p>
    {reading.blocks.map((block, index) => <section className="wb-result-section" key={`${detail.item.ref.id}-${index}`}><h3>{block.title}</h3>
      {block.kind === 'text' && <CopilotMarkdown>{block.text || '未记录'}</CopilotMarkdown>}
      {block.kind === 'facts' && <ReadingFacts facts={block.facts} />}
      {block.kind === 'conditions' && <>{block.text && <p className="wb-result-muted">{block.text}</p>}<Conditions nodes={block.conditions} /></>}
      {block.kind === 'code' && <RecordedText text={block.text || '未记录'} />}
      {block.kind === 'http' && <HttpEvidence exchanges={block.http_exchanges} />}
    </section>)}
    {detail.path.length > 0 && <section className="wb-result-section"><h3>关联利用路径</h3><ol className="wb-result-path">{detail.path.map((step, index) => <li key={index}>{step.title} · {resultLabels[step.status] || step.status}{step.ref && <button onClick={() => onSelect(step.ref!)}>{step.ordinal}. {step.case_title}</button>}{step.reason && <p>{step.reason}</p>}</li>)}</ol></section>}
    {reading.related.length > 0 && <section className="wb-result-section"><h3>{detail.item.ref.kind === 'evidence' ? '关联成果与证明状态' : '成果来源'}</h3><p className="wb-result-muted">以下状态来自关联记录，不能仅凭这份材料判定。</p>{reading.related.map((related) => <button className="wb-result-evidence-link" key={`${related.ref.kind}-${related.ref.id}`} onClick={() => onSelect(related.ref)}>{related.label}{related.state ? ` · ${resultLabels[related.state] || related.state}` : ''} →</button>)}</section>}
  </div>;
}
