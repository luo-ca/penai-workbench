import api, { notifyAuthExpired } from "./client";
import type { User } from "./types";
import type { ResultQuery, ResultRef, ResultScope } from "./results";

export interface WorkProject { id: number; name: string; business_owner?: string; starts_at?: string | null; ends_at?: string | null; status: string; description?: string; member_role: string; can_manage_authorization?: boolean; scope_enabled?: boolean; scope_targets?: string[]; budget_limits?: Record<string, number | null>; budget_sources?: Record<string, { limits: Record<string, number | null>; used_tokens: number; remaining_tokens: number | null }>; work_count?: number; active_work_count?: number; pending_request_count?: number; last_activity_at?: string; execution_access?: { allowed: boolean; reasons: string[] }; }
export interface WorkOperation { name: string; description: string; parameters: Record<string, unknown>; write: boolean; confirmation: boolean; }
export interface RbacRoleSpec {
  key: "user" | "manager" | "admin";
  label: string;
  description: string;
  console_access: boolean;
  policy_id: "default_user" | "default_manager" | null;
  supports_management_scope: boolean;
  default_capabilities: string[];
  allowed_capabilities: string[];
}
export interface RbacCapabilitySpec {
  key: string;
  label: string;
  group: "work" | "advanced_work" | "project_admin" | "platform_admin";
  chat_token_allowed: boolean;
}
export interface RbacMetadata {
  roles: RbacRoleSpec[];
  groups: { key: "work" | "advanced_work" | "project_admin" | "platform_admin"; label: string }[];
  capabilities: RbacCapabilitySpec[];
  chat_token_capabilities: string[];
}
export interface WorkBootstrap { user: User; projects: WorkProject[]; operations: WorkOperation[]; model_access: boolean; usage: { today_tokens: number; limits: Record<string, number | null> }; can_administer: boolean; rbac?: RbacMetadata; }
export type ConversationActivityStatus = "RUNNING" | "WAITING_APPROVAL" | "PAUSED" | "FAILED" | "COMPLETED" | "IDLE";
export interface WorkConversation { id: number; title: string; project_id: number | null; project_name?: string | null; assessment_round_id?: number | null; assessment?: import('./assessments').AssessmentRound | null; status?: "ACTIVE" | "ARCHIVED"; last_activity_at?: string; activity_status?: ConversationActivityStatus; work_count?: number; latest_work_stage?: string | null; }

export interface WorkTimelineSummary {
  status: string;
  stage: string;
  elapsed_seconds: number | null;
  tokens: number;
  task_count: number;
  completed_task_count: number;
  agent_count: number;
  active_agent_count: number;
  tool_call_count: number;
  thinking_count?: number;
  intents_pending?: number;
  has_report?: boolean;
  finding_count: number;
  high_finding_count: number;
  objective_total: number;
  objective_achieved: number;
}

export interface WorkTimelineTask {
  id: number;
  name: string;
  target: string;
  status: string;
  phase?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface WorkTimelineObjective {
  id: number;
  task_id: number | null;
  title: string;
  description: string;
  status: string;
  achieved_at?: string | null;
  invalidated_at?: string | null;
  invalidation_reason?: string | null;
  terminal_evidence_id?: number | null;
  result_summary?: string | null;
  result_value?: unknown;
}

export interface WorkTimelineAgentHandoff {
  to_agent_id?: number | null;
  to_agent_type?: string | null;
  status?: string | null;
  next_action?: string | null;
  confirmed_facts?: string[];
  excluded_paths?: string[];
  blockers?: string[];
}

export interface WorkTimelineAgent {
  id: number;
  task_id: number;
  agent_type: string;
  execution_mode?: string | null;
  status: string;
  closure_kind?: string | null;
  intent_id?: number | null;
  intent_direction?: string | null;
  intent_lane?: string | null;
  result_summary?: string | null;
  error_message?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  handed_off_to_agent_id?: number | null;
  handoff?: WorkTimelineAgentHandoff | null;
  tool_call_count: number;
  thinking_count?: number;
  intents_pending?: number;
  has_report?: boolean;
  finding_count: number;
}

export interface WorkTimelineToolCall {
  id: string;
  task_id?: number | null;
  agent_id?: number | null;
  action_ledger_id?: number | null;
  tool: string;
  tool_category?: string | null;
  react_iteration?: number | null;
  status: string;
  is_error: boolean;
  outcome?: string | null;
  arguments?: unknown;
  arguments_preview?: string | null;
  result_summary?: string | null;
  result_output?: string | null;
  result_payload?: unknown;
  started_at?: string | null;
  completed_at?: string | null;
  duration_ms?: number | null;
}

export interface WorkTimelineFinding {
  id: number;
  task_id: number;
  agent_id?: number | null;
  type: string;
  content: string;
  severity: string;
  status: string;
  is_dead_end: boolean;
  thinking_preview?: string | null;
  metadata?: Record<string, unknown> | null;
  security_case_id?: number | null;
  verification_state?: string | null;
  created_at?: string | null;
}

export interface WorkTimelineMilestone {
  id: string;
  source: "work" | "task";
  task_id?: number | null;
  agent_id?: number | null;
  event_type: string;
  module: string;
  message: string;
  extra?: Record<string, unknown>;
  created_at?: string | null;
}

export interface WorkTimelineThinking {
  id: string;
  task_id?: number | null;
  agent_id?: number | null;
  react_iteration?: number | null;
  content: string;
  created_at?: string | null;
}

export interface WorkTimeline {
  work_id: number | null;
  summary: WorkTimelineSummary;
  tasks: WorkTimelineTask[];
  objectives: WorkTimelineObjective[];
  agents: WorkTimelineAgent[];
  tool_calls: WorkTimelineToolCall[];
  thinking?: WorkTimelineThinking[];
  findings: WorkTimelineFinding[];
  milestones: WorkTimelineMilestone[];
}
export interface WorkAttachment { id: number; filename: string; size: number; kind: string; parse_status: string; parse_errors: string[]; }
export interface WorkMessage { id: number; role: "user" | "assistant"; content: string; created_at: string; metadata: { attachment_ids?: number[]; delivery?: string; context?: ContextRef[]; run_id?: number; reply_to?: number; streaming?: boolean; interrupted?: boolean; system_notice?: boolean; work_id?: number; work_status?: string; authorization_notice?: { request_id: number; work_id?: number | null; outcome: string } }; }
export interface ConversationEvent { id: number; type: string; data: { message?: WorkMessage; content?: string; message_id?: number | null; run_id?: number }; }
export interface WorkRun { id: number; status: string; desired_state: string; plan: string[]; error_message: string | null; completed_at: string | null; }
export interface WorkTask { id: number; project_id?: number | null; project_name?: string | null; name: string; target: string; status: string; owner_id: number | null; execution_profile?: string; owned?: boolean; initiator_id?: number; can_control?: boolean; stop_at_control?: boolean; specialist?: string | null; control_command?: "stop" | "retry"; started_at?: string; completed_at?: string; }
export interface WorkAction { id: number; run_id?: number; operation: string; status: string; preview: Record<string, unknown>; resource_version: string; result: { data?: unknown }; }
export interface ActivityFact { label: string; value: string; }
export interface WorkActivity { id: string; title: string; summary: string; kind: 'query' | 'change' | 'control'; status: string; status_label: string; occurred_at: string; facts: ActivityFact[]; sections: { title: string; facts: ActivityFact[]; items: string[] }[]; }
export interface WorkSpec { target_selection?: { mode: "PROJECT_ASSETS" } | null; investigation?: { signature_id: number; signature_revision: number; match_ids: number[]; method: "SCAN" | "VERIFY" } | null; project_id?: number | null; assessment_round_id?: number | null; name: string; kind: "PENTEST" | "SRC"; stop_at_control?: boolean; targets: string[]; goal: string; cadence: { mode: "ONCE" | "CONTINUOUS" | "SCHEDULED"; interval_seconds: number | null }; limits: { daily_tokens: number | null; max_concurrent_runs: number | null; max_runtime_seconds: number | null; token_stop_loss?: number | null }; acceptance: string[]; specialist?: string | null; internal_pentest?: boolean; internal_scope_cidrs?: string[]; attachment_ids: number[]; project_material_ids?: number[]; objective_contract?: { target_state: string; acceptance_evidence: string[]; target_asset?: string } | null; }
export interface WorkProgressEvent { id: number; type: string; data: Record<string, unknown>; created_at: string; }
export interface WorkSnapshot { earlier_events?: WorkProgressEvent[]; cycles?: { id: number; name: string; status: string; stage: string; created_at: string; completed_at?: string | null }[]; id: number; project_id: number; project_name?: string | null; initiator_id: number; revision: number; status: string; desired_state: string; stage: string; reason: string | null; created_at: string; updated_at: string; started_at?: string | null; completed_at?: string | null; next_run_at?: string | null; parent_id?: number | null; spec: WorkSpec; can_control: boolean; tokens: number; tasks: WorkTask[]; collection?: { id: number; status: string; stats: Record<string, unknown>; error_summary?: string | null } | null; evidence?: { id: number; task_id: number; artifact_type: string; summary?: string | null; created_at: string }[]; findings?: { id: number; title: string; proof_state: string; reported_severity: string; delivery_state: string }[]; reports?: { id: number; task_id: number; title?: string | null; generated_at: string }[]; environments?: { id: number; remote_id: string; instance_id?: string | null; target?: string | null; status: string; delivery_status: string; solve_status?: string; expires_at?: string | null }[]; events: WorkProgressEvent[]; last_event_id: number; }
export interface WorkDecision { message_id: number; decision: { action: string; summary: string; spec?: WorkSpec; missing?: string[]; question?: string }; resolution: { status?: string; work_id?: number; request_id?: number; candidates?: number[]; result_scope?: ResultScope; result_query?: ResultQuery; result_ref?: ResultRef } }
export interface WorkAdmissionPending { status: "PENDING" | "NEEDS_INPUT" | "REJECTED"; request_id: number; reason?: string | null; }
export interface ConversationAuthorization { decision_note?: string | null; brief?: Partial<Pick<WorkSpec, "name" | "goal" | "acceptance" | "project_id">>; id: number; status: string; admission_status: string; created_at: string; decided_at?: string | null; work_id?: number | null; }
export type MessageExecutionMode = "AUTO" | "QUEUE" | "IMMEDIATE";
export interface QueuedWorkMessage { id: number; content: string; attachment_ids: number[]; context: ContextRef[]; status: "QUEUED" | "PAUSED"; created_at: string; }
export interface WorkState { conversation: WorkConversation; messages: WorkMessage[]; has_more?: boolean; oldest_message_id?: number | null; run: WorkRun | null; tasks: WorkTask[]; actions: WorkAction[]; activity?: WorkActivity[]; attachments: WorkAttachment[]; works: WorkSnapshot[]; decisions: WorkDecision[]; authorization_requests?: ConversationAuthorization[]; queued_messages?: QueuedWorkMessage[]; last_event_id: number; }
export interface WorkRequest { id: number; kind: string; title: string; reason: string; payload: { targets: string[]; approved_targets?: string[]; approved_details?: { business_owner?: string; starts_at?: string; ends_at?: string }; business_owner?: string; starts_at?: string | null; ends_at?: string | null; requested_limits?: { daily_tokens?: number | null; max_concurrent_runs?: number | null; max_runtime_seconds?: number | null }; approved_limits?: { daily_tokens?: number | null; max_concurrent_runs?: number | null; max_runtime_seconds?: number | null } }; requester_id: number; requester_username?: string | null; can_decide?: boolean; project_id: number | null; project_name?: string | null; status: string; decision_reason: string | null; created_at: string; }
export interface WorkCase { id: number; title: string; proof_state: string; reported_severity: string; triage_state: string; }
export interface WorkReport { id: number; task_id: number; title: string; }
export interface ProjectMaterial { id: number; project_id: number; publisher_id: number; filename: string; size: number; sha256: string; created_at: string; }
export interface ProjectDetail { materials?: ProjectMaterial[]; monitors: { id: number; name: string; target: string; enabled: boolean; interval_seconds: number; last_task_id: number | null; next_run_at: string; can_control: boolean }[]; project: WorkProject; scope: { version: number; rules: Record<string, unknown>; enabled?: boolean } | null; tasks: WorkTask[]; assets: { id: number; asset_type: string; display_value: string; status: string }[]; cases: WorkCase[]; reports: WorkReport[]; }
export interface ContextRef { kind: "project" | "asset" | "task" | "case" | "report" | "objective" | "capability" | "artifact" | "evidence"; id: number; }
export interface Policy { id: string; name: string; model_access: boolean; capabilities: string[]; limits: Record<string, number | null>; version: number; }
export interface PlatformBudget { limits: Record<string, number | null>; version: number; today_tokens: number; }

export const getBootstrap = async () => (await api.get<WorkBootstrap>("/api/copilot/bootstrap")).data;
export interface ConversationPage { items: WorkConversation[]; total: number; page: number; page_size: number; }
export interface ConversationQuery { query?: string; archived?: boolean; page?: number; page_size?: number; }
export const listConversations = async (params: ConversationQuery = {}) => (await api.get<ConversationPage>("/api/copilot/conversations", { params })).data;
export const updateConversation = async (id: number, update: { title?: string; archived?: boolean; assessment_round_id?: number | null }) => (await api.patch<WorkConversation>(`/api/copilot/conversations/${id}`, update)).data;
export const deleteConversation = async (id: number) => {
  await api.delete(`/api/copilot/conversations/${id}`);
};
export const getState = async (id: number, params?: { limit?: number; before_id?: number }) => (await api.get<WorkState>(`/api/copilot/conversations/${id}/state`, { params })).data;
export const deleteAttachment = async (id: number) => (await api.delete<{ success: boolean; id: number }>(`/api/copilot/attachments/${id}`)).data;
export const newConversation = async (projectId?: number, assessmentRoundId?: number) => (await api.post<WorkConversation>("/api/copilot/conversations", { project_id: projectId ?? null, ...(assessmentRoundId ? { assessment_round_id: assessmentRoundId } : {}) })).data;
export const sendWorkMessage = async (
  id: number,
  content: string,
  attachmentIds: number[],
  context: ContextRef[] = [],
  requestId: string = crypto.randomUUID(),
  executionMode?: MessageExecutionMode,
) =>
  (
    await api.post(`/api/copilot/conversations/${id}/messages`, {
      content,
      attachment_ids: attachmentIds,
      context,
      client_request_id: requestId,
      ...(executionMode ? { execution_mode: executionMode } : {}),
    })
  ).data;
export const stopConversationExecution = async (id: number, requestId: string = crypto.randomUUID()) =>
  (await api.post<{ stopped_run_ids: number[]; stopped_work_ids: number[]; paused_queue_count: number }>(`/api/copilot/conversations/${id}/stop`, { client_request_id: requestId })).data;
export const executeQueuedMessage = async (conversationId: number, queuedId: number) =>
  (await api.post(`/api/copilot/conversations/${conversationId}/queue/${queuedId}/execute`)).data;
export const cancelQueuedMessage = async (conversationId: number, queuedId: number) =>
  (await api.delete(`/api/copilot/conversations/${conversationId}/queue/${queuedId}`)).data;
export const controlWork = async (id: number, command: string) => (await api.post(`/api/copilot/runs/${id}/commands`, { command, client_request_id: crypto.randomUUID() })).data;
export const decideAction = async (action: WorkAction, approve: boolean) => (await api.post<WorkAction>(`/api/copilot/actions/${action.id}/decision`, { approve, version: action.resource_version })).data;
export const performOperation = async (operation: string, args: Record<string, unknown>, requestId: string = crypto.randomUUID()) => (await api.post<WorkAction>("/api/copilot/operations", { operation, arguments: args, client_request_id: requestId })).data;
export const getProject = async (id: number) => (await api.get<ProjectDetail>(`/api/copilot/projects/${id}`)).data;
export interface ProjectIndexSummary { total_projects: number; executable_projects: number; active_works: number; pending_requests: number; }
export interface ProjectIndex { items: WorkProject[]; total: number; page: number; page_size: number; summary: ProjectIndexSummary; }
export const listProjectRequests = async (projectId?: number) => (await api.get<WorkRequest[]>("/api/copilot/requests", { params: { project_id: projectId } })).data;
export const getProjectIndex = async (query = "", status = "ALL", page = 1, pageSize = 25) => (await api.get<ProjectIndex>("/api/copilot/project-index", { params: { query, status, page, page_size: pageSize } })).data;
export interface ProjectScopeUpdate {
  allowed: string[];
  denied: string[];
}

export interface ProjectMemberUpdate {
  user_id: number;
  role: string;
}

export interface ProjectBudgetUpdate {
  daily_tokens?: number | null;
  max_concurrent_runs?: number | null;
  max_runtime_seconds?: number | null;
}

export interface ProjectUpdatePayload {
  name?: string;
  description?: string;
  business_owner?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  status?: string;
  scope?: ProjectScopeUpdate;
  members?: ProjectMemberUpdate[];
  budget?: ProjectBudgetUpdate;
}
export const updateProject = async (projectId: number, payload: ProjectUpdatePayload) =>
  (await api.patch<WorkProject>(`/api/projects/${projectId}`, payload)).data;
export const deleteProject = async (projectId: number) =>
  (await api.delete(`/api/projects/${projectId}`)).data;
export const listWorks = async (projectId?: number, conversationId?: number) => (await api.get<WorkSnapshot[]>("/api/copilot/works", { params: { project_id: projectId, conversation_id: conversationId } })).data;
export const getWork = async (id: number) => (await api.get<WorkSnapshot>(`/api/copilot/works/${id}`)).data;
export const getWorkTimeline = async (id: number, signal?: AbortSignal) => (await api.get<WorkTimeline>(`/api/copilot/works/${id}/timeline`, { signal })).data;
export const getTaskTimeline = async (id: number, signal?: AbortSignal) => (await api.get<WorkTimeline>(`/api/copilot/tasks/${id}/timeline`, { signal })).data;
export const createWork = async (spec: WorkSpec, requestId: string = crypto.randomUUID(), conversationId?: number) => (await api.post<WorkSnapshot | WorkAdmissionPending>("/api/copilot/works", { spec, client_request_id: requestId, conversation_id: conversationId })).data;
export const reviseWork = async (id: number, spec: WorkSpec, version: number, requestId: string = crypto.randomUUID()) => (await api.put<WorkSnapshot>(`/api/copilot/works/${id}`, { spec, version, client_request_id: requestId, preserve_private_materials: true })).data;
export const commandSharedWork = async (id: number, command: "pause" | "resume" | "stop" | "retry") => (await api.post<WorkSnapshot>(`/api/copilot/works/${id}/commands`, { command, client_request_id: crypto.randomUUID() })).data;

/** One server event cursor per subscription; snapshot resync handles disconnected tabs. */
export async function watchConversation(id: number, after: number, signal: AbortSignal, onChange: (event?: ConversationEvent) => void, onRevoke: () => void, onReconnect?: () => void): Promise<void> {
  let cursor = after;
  let delay = 500;
  let reconnecting = false;
  while (!signal.aborted) {
    try {
      const response = await fetch(`/api/copilot/conversations/${id}/events?after_event_id=${cursor}`, { credentials: "same-origin", signal, headers: { Accept: "text/event-stream" } });
      if (response.status === 401) { notifyAuthExpired(); return; }
      if (response.status === 403) { onRevoke(); return; }
      if (!response.ok || !response.body) throw new Error("进展连接暂时不可用");
      if (reconnecting) onReconnect?.();
      reconnecting = false;
      delay = 500;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        buffer = (buffer + decoder.decode(value, { stream: !done })).split("\r\n").join("\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
          const lines = block.split("\n");
          const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
          const eventId = Number(lines.find((line) => line.startsWith("id:"))?.slice(3) || 0);
          if (event === "access.revoked") { onRevoke(); return; }
          const rawData = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n") || "{}";
          if (event === "assistant.delta") {
            try {
              const payload = JSON.parse(rawData);
              onChange({ id: cursor, type: "assistant.delta", data: { content: payload.content, message_id: payload.message_id, run_id: payload.run_id } });
            } catch {
              // 忽略单帧损坏的增量事件，不中断流连接
            }
          } else if (event && eventId > cursor) {
            try {
              const payload = JSON.parse(rawData);
              cursor = eventId;
              onChange({ id: eventId, type: event, data: payload.data || {} });
            } catch {
              // 忽略单帧格式异常
            }
          }
          boundary = buffer.indexOf("\n\n");
        }
        if (done) break;
      }
      if (!signal.aborted) onChange();
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof Error && error.name === "AbortError") return;
      onChange();
    }
    reconnecting = true;
    const jitteredDelay = Math.round(delay * (0.8 + Math.random() * 0.4));
    await new Promise<void>((resolve) => {
      const finish = () => { signal.removeEventListener("abort", abort); resolve(); };
      const timer = window.setTimeout(finish, jitteredDelay);
      const abort = () => { window.clearTimeout(timer); finish(); };
      signal.addEventListener("abort", abort, { once: true });
    });
    delay = Math.min(delay * 2, 10000);
  }
}
