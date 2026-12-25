export interface Project {
  id: number;
  name: string;
  business_owner?: string | null;
  status: string;
  description?: string | null;
  owner_id?: number | null;
  starts_at?: string | null;
  ends_at?: string | null;
  settings?: Record<string, unknown>;
  profile: Record<string, any>;
  asset_count: number;
  task_count: number;
  candidate_count: number;
  verified_count: number;
  governance?: {
    mode?: string | null;
    continuation_limit: number;
    auto_task_total: number;
    breadth_first_waiting_count: number;
    breadth_first_resumed_count: number;
    terminal_hit_task_count: number;
    proof_only_task_count: number;
    avg_terminal_seconds?: number | null;
  } | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ScopePolicy {
  id: number;
  project_id: number;
  version: number;
  name: string;
  rules: Record<string, any>;
  enabled: boolean;
  created_by?: number | null;
  created_at?: string | null;
}

export interface BudgetPolicy {
  id: number;
  project_id: number;
  name: string;
  max_tokens?: number | null;
  max_runtime_seconds?: number | null;
  max_actions?: number | null;
  max_network_actions?: number | null;
  stall_seconds?: number | null;
  config?: Record<string, any> | null;
}

export interface Skill {
  id: number;
  name: string;
  description: string;
  status: string;
  active_revision_id?: number | null;
  active_version?: number | null;
  latest_version?: number | null;
  latest_source_type?: "GENERATED" | "IMPORTED" | "LEGACY" | null;
  latest_validation_status?: string | null;
  revision_count: number;
  activation_count: number;
  proven_activation_count: number;
  latest_activation_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface McpServer {
  id: number;
  name: string;
  slug: string;
  transport: "STDIO" | "STREAMABLE_HTTP";
  status: string;
  trust_level: string;
  managed_mode: string;
  system_key?: string | null;
  is_system: boolean;
  is_mandatory: boolean;
  health_status: string;
  active_revision_id?: number | null;
  last_connected_at?: string | null;
  last_error?: string | null;
  revision?: number | null;
  config?: Record<string, any> | null;
  tool_count: number;
  resource_count: number;
  binding_count: number;
  active_session_count: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface McpCapability {
  id: number;
  server_id: number;
  revision_id?: number | null;
  protocol_version?: string | null;
  server_info: Record<string, any>;
  capabilities: Record<string, any>;
  tools: Array<Record<string, any>>;
  resources: Array<Record<string, any>>;
  snapshot_hash: string;
  captured_at?: string | null;
}

export interface McpBinding {
  id: number;
  project_id: number;
  server_id: number;
  revision_id?: number | null;
  enabled: boolean;
  is_mandatory: boolean;
  allowed_agent_profiles?: string[] | null;
  tool_allowlist?: string[] | null;
  tool_denylist?: string[] | null;
  resource_prefixes?: string[] | null;
  allow_persistent_sessions: boolean;
  rate_limit?: Record<string, any> | null;
  server_name?: string | null;
  server_slug?: string | null;
  server_system_key?: string | null;
}

export interface McpSession {
  id: number;
  server_id: number;
  binding_id?: number | null;
  revision_id?: number | null;
  project_id: number;
  task_id?: number | null;
  experiment_id?: number | null;
  agent_id?: number | null;
  status: string;
  browser_context_ref?: string | null;
  created_at?: string | null;
  last_active_at?: string | null;
  expires_at?: string | null;
  closed_at?: string | null;
}

export interface McpInvocation {
  id: number;
  session_id: number;
  tool_name: string;
  arguments?: Record<string, any> | null;
  result?: Record<string, any> | null;
  status: string;
  scope_decision?: Record<string, any> | null;
  error?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
}
