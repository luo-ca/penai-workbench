import type { ResultDetail } from "../../api/results";
import { resultLabels } from "../../api/results";
import CopilotMarkdown from "../copilot/CopilotMarkdown";

/** Summaries never render credentials, raw evidence, protocol exchanges or full reading blocks. */
export default function ResultPreview({ detail }: { detail: ResultDetail }) {
  const { item, report } = detail;
  const document = report?.document;
  const unavailable = report && !detail.availability.available;
  const summary = unavailable ? String(detail.availability.reason || '报告正文尚未归档。')
    : document?.executive_summary || report?.executive_summary || item.reading?.lead || detail.conclusion || item.summary;
  return <section className="wb-result-preview" aria-label={`${resultLabels[item.ref.kind]}摘要`}>
    <h3>{document?.reader_summary?.headline || "摘要"}</h3>
    {item.ref.kind === 'evidence'
      ? <p className="wb-result-preview-prose reading-prose">{summary || '已保存此成果的记录，可展开阅读完整信息。'}</p>
      : <CopilotMarkdown className="wb-result-preview-prose reading-prose">{summary || '已保存此成果的记录，可展开阅读完整信息。'}</CopilotMarkdown>}
    {item.reading?.status_reason && item.reading.status_reason !== summary && <p className="wb-result-preview-state">{item.reading.status_reason}</p>}
    {document && <dl className="wb-report-preview-counts">
      <div><dt>已证实案例</dt><dd>{document.vulnerabilities.length}</dd></div>
      <div><dt>待核实线索</dt><dd>{document.pending_review.length}</dd></div>
      <div><dt>受阻测试</dt><dd>{document.blocked.length}</dd></div>
    </dl>}
    <p className="wb-result-preview-hint">展开后查看完整说明、来源和关联证据。</p>
  </section>;
}
