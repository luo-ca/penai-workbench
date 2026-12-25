import { useEffect, useMemo, useState } from "react";
import api from "../../api/client";
import type { ReportData } from "../../api/types";
import { EmptyState, Skeleton, SkeletonText } from "../../ui";
import { EvidenceAccessContext } from "../EvidenceAccessContext";
import ReportDocumentView from "../ReportDocumentView";

export default function ReportTab({
  taskId,
  hasReport,
  readOnly = false,
}: {
  taskId: number;
  readOnly?: boolean;
  hasReport?: boolean;
}) {
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const evidenceAccess = useMemo(
    () => ({
      outputUrl: (id: number) => `/api/copilot/results/evidence/${id}/download`,
      reportMediaUrl: (tid: number, sid: string) =>
        `/api/tasks/${tid}/report/media/${encodeURIComponent(sid)}`,
    }),
    [],
  );

  useEffect(() => {
    setLoading(true);
    api
      .get<ReportData>(`/api/tasks/${taskId}/report`)
      .then(({ data }) => setReport(data))
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, [taskId, hasReport]);

  if (loading) {
    return (
      <div className="flex flex-col gap-4 px-2 py-8">
        <Skeleton className="h-8 w-1/2" />
        <SkeletonText lines={5} />
        <Skeleton className="h-32 rounded-md" />
        <SkeletonText lines={6} />
      </div>
    );
  }

  if (!report?.document) {
    return (
      <div className="py-10">
        <EmptyState title="该任务报告尚未生成" description="任务完成后会自动生成交付报告。" dashed={false} />
      </div>
    );
  }

  return (
    <EvidenceAccessContext.Provider value={evidenceAccess}>
      <div className="py-2 space-y-3">
        {report.refresh_state && report.refresh_state.status && report.refresh_state.status !== "DONE" && (
          <div className="rounded-md border border-accent/30 bg-accent-soft px-4 py-2.5 text-xs text-ink-2">
            报告后台归档状态：<strong className="text-ink">{report.refresh_state.status}</strong>
            {report.refresh_state.message ? ` · ${report.refresh_state.message}` : ""}
          </div>
        )}
        <ReportDocumentView taskId={taskId} document={report.document} readOnly={readOnly} embedded />
      </div>
    </EvidenceAccessContext.Provider>
  );
}
