import { ExternalLink } from "lucide-react";
import type { ResultDetail } from "../../api/results";
import { resultLink } from "../../api/results";
import CopilotMarkdown from "../copilot/CopilotMarkdown";
import ReportDocumentView from "../ReportDocumentView";

export default function ReportResultView({ detail, onRetry, onDownload, onFinding, documentFirst = false }: {
  documentFirst?: boolean;
  detail: ResultDetail;
  onRetry: () => void;
  onDownload: (url: string, name: string) => void;
  onFinding: (id: number) => void;
}) {
  const report = detail.report!;
  const document = report.document;
  const base = `/api/copilot/results/reports/${report.task_id}`;
  if (!detail.availability.available) return <p className="wb-notice">
    {String(detail.availability.reason || "报告正文尚未生成")}
    <button onClick={onRetry}>重新检查</button>
  </p>;
  const full = document ? <ReportDocumentView taskId={report.task_id} document={document} embedded
    bundleUrl={`${base}/bundle`} standaloneUrl={resultLink(detail.item.ref)} onOpenFinding={onFinding} />
    : <section className="wb-result-section"><h3>报告正文 · Markdown 归档</h3>
      <CopilotMarkdown className="reading-prose">{report.markdown || "报告正文尚未归档。"}</CopilotMarkdown></section>;
  const actions = !document && <div className="wb-actions wb-report-actions">
      <a className="wb-result-open" href={resultLink(detail.item.ref)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />独立页面阅读</a>
      <button onClick={() => onDownload(`${base}/markdown`, `report-${report.task_id}.md`)}>下载正文</button>
      <button onClick={() => onDownload(`${base}/bundle`, `report-${report.task_id}.zip`)}>下载证据包</button>
    </div>;
  return <>
    {!documentFirst && actions}
    {full}
    {documentFirst && actions}
  </>;
}
