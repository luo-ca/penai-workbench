import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import api from "../api/client";
import { apiErrorMessage } from "../api/errors";
import type { ReportData } from "../api/types";
import { ErrorState, Skeleton, SkeletonText } from "../ui";
import { useAuth } from "../hooks/useAuth";
import { EvidenceAccessContext } from "../components/EvidenceAccessContext";
import ReportDocumentView from "../components/ReportDocumentView";

export default function ReportReader() {
  const { taskId: rawTaskId } = useParams();
  const taskId = Number(rawTaskId);
  const isValidTaskId = Number.isSafeInteger(taskId) && taskId > 0;
  const auth = useAuth();
  const isEmployee = Boolean(auth?.user && auth.user.role !== "admin");
  const backTarget = !isEmployee ? "/report-exports" : "/chat/results";
  const backLabel = !isEmployee ? "返回报告中心" : "返回成果列表";
  const taskTarget = !isEmployee ? `/tasks/${taskId}` : `/chat/execution-runs/${taskId}`;

  const evidenceAccess = useMemo(
    () => ({
      outputUrl: (id: number) => `/api/copilot/results/evidence/${id}/download`,
      reportMediaUrl: (tid: number, sid: string) =>
        `/api/tasks/${tid}/report/media/${encodeURIComponent(sid)}`,
    }),
    [],
  );

  const reportQuery = useQuery({
    queryKey: ["report", taskId],
    enabled: isValidTaskId,
    queryFn: async () => (await api.get<ReportData>(`/api/tasks/${taskId}/report`)).data,
  });

  if (!isValidTaskId) {
    return (
      <div className="px-6 py-8">
        <ErrorState
          title="报告编号无效"
          message={`链接中的任务编号「${rawTaskId ?? ""}」不是有效的正整数。`}
        />
      </div>
    );
  }

  if (reportQuery.isError) {
    return (
      <div className="px-6 py-8">
        <ErrorState
          message={apiErrorMessage(reportQuery.error, "报告加载失败")}
          onRetry={() => reportQuery.refetch()}
        />
      </div>
    );
  }

  if (reportQuery.isPending || !reportQuery.data?.document) {
    return (
      <div className="flex w-full flex-col gap-5 px-4 py-8 sm:px-6 sm:py-10">
        <Skeleton className="h-9 w-2/3" />
        <SkeletonText lines={4} />
        <Skeleton className="h-40 rounded-md" />
        <SkeletonText lines={8} />
      </div>
    );
  }

  return (
    <EvidenceAccessContext.Provider value={evidenceAccess}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/60 px-6 py-2.5 text-xs text-ink-3">
        <Link className="inline-flex items-center gap-1.5 text-ink-2 hover:text-accent" to={backTarget}>
          <ArrowLeft className="size-3.5" />
          {backLabel}
        </Link>
        <Link className="text-accent hover:underline" to={taskTarget}>
          查看任务 #{taskId} 执行详情
        </Link>
      </div>
      {reportQuery.data.refresh_state?.status === "FAILED" && (
        <div role="alert" className="evidence-gap mx-6 mt-4">
          {reportQuery.data.refresh_state.message}
        </div>
      )}
      <ReportDocumentView taskId={taskId} document={reportQuery.data.document} embedded={false} />
    </EvidenceAccessContext.Provider>
  );
}
