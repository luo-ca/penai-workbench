import api from "./client";
export interface ProjectExecutionRecord {
  id: number; project_id: number; name: string; target: string; status: string;
  stop_reason?: string | null;
  execution_profile?: string | null; created_at?: string; started_at?: string | null; completed_at?: string | null;
}
export interface ProjectExecutionPage {
  items: ProjectExecutionRecord[]; total: number; status_counts: Record<string, number>; page: number; page_size: number;
}
export const getProjectExecutionRecords = async (projectId: number, params: { q?: string; status?: string; page?: number; page_size?: number } = {}, signal?: AbortSignal) =>
  (await api.get<ProjectExecutionPage>(`/api/copilot/projects/${projectId}/execution-runs`, { params, signal })).data;
export const executionRecordUrl = (taskId: number, inConsole = false) =>
  inConsole ? `/tasks/${taskId}` : `/chat/execution-runs/${taskId}`;
