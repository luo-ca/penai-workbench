import type { TokenUsage } from "./common";

export interface Task {
  id: number;
  name: string;
  target: string;
  goal?: string;
  status: string;
  priority: number;
  max_runtime: number;
  owner_id?: number | null;
  owner_username?: string | null;
  created_at?: string;
  started_at?: string;
  completed_at?: string;
  is_running: boolean;
  pid?: number | null;
  token_usage?: TokenUsage | null;
  findings_count: number;
  intents_pending: number;
  agents_total: number;
  agents_active: number;
  agents_running: number; // 兼容旧版 API
  has_report: boolean;
  project_id?: number | null;
  project_name?: string | null;
  campaign_id?: number | null;
  generation_id?: number | null;
  primary_asset_id?: number | null;
  primary_asset_value?: string | null;
  primary_asset_type?: string | null;
  work_item_kind: string;
  execution_profile?: string | null;
  stop_at_control?: boolean;
  internal_pentest?: boolean;
  parent_type?: string | null;
  parent_ref_id?: number | null;
  phase?: string | null;
  auto_created: boolean;
  execution_cycle: number;
  continuation_round: number;
  continuation_limit: number;
  stop_reason?: string | null;
  governance_state?: string | null;
  governance_label?: string | null;
  governance_detail?: string | null;
  can_continue: boolean;
}

export interface Experiment {
  id: number;
  project_id: number;
  task_id?: number | null;
  asset_id?: number | null;
  intent_id?: number | null;
  hypothesis: string;
  objective: string;
  success_criteria: Record<string, any>;
  stop_conditions?: string[] | null;
  agent_profile: string;
  model_capability?: string | null;
  budget?: Record<string, any> | null;
  priority_components?: Record<string, any> | null;
  status: string;
  attempt: number;
  last_progress_at: string;
  created_at?: string | null;
  updated_at?: string | null;
  experiment_type?: string | null;
  execution_profile?: string | null;
  vuln_class?: string | null;
  dedup_key?: string | null;
  priority_score?: number | null;
  cooldown_until?: string | null;
  failure_reason?: string | null;
  scope_decision_id?: number | null;
}

export interface FindingNode {
  id: number;
  type: string;
  content: string;
  severity: string;
  weight: number;
  parent_id?: number | null;
  is_dead_end: boolean;
  no_progress_count: number;
  is_valid: boolean;
  scope_group?: string | null;
  security_case_id?: number | null;
  verification_state?: string | null;
  fact_kind?: string | null;
  dismissed?: boolean;
  created_at?: string;
  children: FindingNode[];
}

export interface FindingDetail {
  id: number;
  type: string;
  content: string;
  severity: string;
  weight: number;
  status: string;
  parent_id?: number | null;
  is_dead_end: boolean;
  is_valid: boolean;
  no_progress_count: number;
  scope_group?: string | null;
  agent_id?: number | null;
  security_case_id?: number | null;
  verification_state?: string | null;
  fact_kind?: string | null;
  dismissed?: boolean;
  thinking_preview?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface Intent {
  id: number;
  direction: string;
  suggested_agent: string;
  priority: number;
  scope_group?: string | null;
  lane?: string | null;
  status: string;
  created_by: string;
  reasoning?: string | null;
  trigger_finding_id?: number | null;
  transient_retry_count?: number;
  alt_retry_count?: number;
  next_retry_at?: string | null;
  last_failure_kind?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface AgentRec {
  id: number;
  agent_type: string;
  status: string;
  closure_kind?: string | null;
  intent_id?: number | null;
  recovery_source?: string | null;
  recovered_by_agent_id?: number | null;
  recovered_by_status?: string | null;
  current_finding?: number | null;
  result_summary?: string | null;
  error_message?: string | null;
  started_at?: string;
  updated_at?: string;
  completed_at?: string;
}

export interface LogRec {
  id: number;
  timestamp?: string;
  level: string;
  module: string;
  message: string;
  event_type?: string | null;
  react_iteration?: number | null;
  agent_id?: number | null;
  extra?: Record<string, any> | null;
}

export interface DashboardStats {
  total_tasks: number;
  status_breakdown: Record<string, number>;
  running_tasks: number;
  total_findings: number;
  severity_breakdown: Record<string, number>;
  total_tokens: number;
  active_agents: number;
  deliverable_findings: number;
  raw_findings: number;
  unproven_cases: number;
  invalidated_cases: number;
  verification_breakdown: Record<string, number>;
  top_finding_types: { name: string; value: number }[];
  findings_daily: { date: string; count: number }[];
}

export interface LiveNode {
  id: number;
  type: string;
  severity: string;
  weight: number;
  is_dead_end: boolean;
  is_valid: boolean;
  no_progress_count: number;
  scope_group: string;
  content: string;
  created_at?: string;
}

export interface LiveAnt {
  id: number;
  agent_type: string;
  status: string;
  at_finding?: number | null;
  started_at?: string;
}

export interface LiveData {
  task: {
    id: number;
    name: string;
    target: string;
    goal?: string;
    status: string;
    is_running: boolean;
    started_at?: string;
    max_runtime: number;
  };
  nodes: LiveNode[];
  edges: { source: number; target: number }[];
  ants: LiveAnt[];
  intents: {
    id: number;
    direction: string;
    suggested_agent: string;
    priority: number;
    scope_group: string;
    status: string;
    trigger_finding_id?: number | null;
  }[];
  metrics: {
    findings_total: number;
    severity_breakdown: Record<string, number>;
    active_agents: number;
    pending_intents: number;
    tokens: TokenUsage;
  };
}

export interface BattleProject {
  id: number;
  name: string;
  status: string;
  target: string;
  tasks_count: number;
  is_running: boolean;
  findings_total: number;
  active_agents: number;
  tokens_total: number;
  severity_breakdown: Record<string, number>;
  created_at?: string | null;
}

export interface BattleCell {
  id: number;
  name: string;
  target: string;
  goal?: string | null;
  status: string;
  is_running: boolean;
  stop_at_control?: boolean;
  project_id?: number | null;
  project_name?: string | null;
  started_at?: string | null;
  created_at?: string | null;
  ants: { id: number; agent_type: string; execution_mode?: string | null }[];
  severity_breakdown: Record<string, number>;
  findings_total: number;
  active_agents: number;
  pending_intents: number;
  tokens_total: number;
}

export interface TaskLiveFindingNode {
  id: number;
  type: string;
  severity: string;
  weight: number;
  is_dead_end: boolean;
  is_valid: boolean;
  no_progress_count: number;
  scope_group: string;
  content: string;
  created_at?: string | null;
}

export interface TaskLiveEdge {
  source: number;
  target: number;
}

export interface TaskLiveAnt {
  id: number;
  agent_type: string;
  execution_mode?: string | null;
  status: string;
  at_finding?: number | null;
  started_at?: string | null;
}

export interface TaskLiveIntent {
  id: number;
  direction: string;
  suggested_agent: string;
  priority: number;
  scope_group: string;
  status: string;
  trigger_finding_id?: number | null;
}

export interface TaskLiveData {
  task: {
    id: number;
    name: string;
    target: string;
    goal?: string | null;
    status: string;
    is_running: boolean;
    started_at?: string | null;
    max_runtime: number;
  };
  nodes: TaskLiveFindingNode[];
  edges: TaskLiveEdge[];
  ants: TaskLiveAnt[];
  intents: TaskLiveIntent[];
  metrics: {
    findings_total: number;
    severity_breakdown: Record<string, number>;
    active_agents: number;
    pending_intents: number;
    tokens: Record<string, unknown>;
  };
}

export interface BattleEvent {
  id: number;
  task_id: number;
  task_name: string;
  type: string;
  severity: string;
  content: string;
  created_at?: string | null;
}

export interface GlobalBattleData {
  battles: BattleCell[];
  projects?: BattleProject[];
  events: BattleEvent[];
  totals: {
    projects?: number;
    tasks: number;
    running: number;
    findings: number;
    active_agents: number;
    tokens: number;
    severity_breakdown: Record<string, number>;
  };
}
