import type { ResultView } from "../api/results";
import type { WorkDecision } from "../api/chat";

/** Reuse the server's resolved query; otherwise follow the conversation's project boundary. */
export function conversationResults(
  projectId?: number | null,
  conversationId?: number,
  query?: WorkDecision,
  assessmentRoundId?: number,
): ResultView | undefined {
  const reference = query?.resolution.result_ref;
  if (reference) {
    return { scope: { project_id: reference.project_id ?? projectId ?? undefined,
      task_id: reference.task_id ?? undefined,
      assessment_round_id: reference.assessment_round_id ?? assessmentRoundId,
      work_id: reference.work_id ?? undefined }, reference };
  }
  if (projectId != null && query?.resolution.result_scope && !query.resolution.result_scope.work_id &&
      !query.resolution.result_scope.task_id &&
      query.resolution.result_scope.assessment_round_id !== assessmentRoundId) {
    return { scope: { project_id: projectId, ...(assessmentRoundId ? { assessment_round_id: assessmentRoundId } : {}) } };
  }
  const scope = query?.resolution.result_scope ?? (projectId != null
    ? { project_id: projectId, ...(assessmentRoundId ? { assessment_round_id: assessmentRoundId } : {}) }
    : conversationId != null ? { conversation_id: conversationId } : undefined);
  return scope ? { scope, filters: query?.resolution.result_query } : undefined;
}
