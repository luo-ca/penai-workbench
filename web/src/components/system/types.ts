// 从 SystemPage 拆出的系统配置模块共享类型。
export interface EnvItem {
  key: string;
  value: string;
}

export interface RuntimeTool {
  name: string;
  available: boolean;
  usage: string;
}

export interface WordlistGroupStatus {
  installed: number;
  total: number;
  ready: boolean;
}

export interface RuntimeCapability {
  tools: RuntimeTool[];
  wordlist_groups: Record<string, WordlistGroupStatus>;
  wordlist_roots: string[];
  wordlist_dir: string;
  sandbox: { available: boolean; kind: string };
}

export interface SystemConfig {
  app_name: string;
  max_concurrent_agents: number;
  global_llm_rpm_limit: number;
  max_concurrent_llm_requests: number;
  branch_no_progress_limit: number;
  pheromone_decay_rate: number;
  pheromone_decay_interval: number;
  pheromone_min_weight: number;
  shared_data_dir: string;
  bounty_auto_task_max_runtime: number;
  task_timeout_max_continuations: number;
}

export interface ThinkingBlock {
  param_style: string;
  param_key?: string;
  enable_value: string;
  disable_value: string;
  allowed_efforts?: string[] | null;
  extra_params?: Record<string, unknown> | null;
  display?: string | null;
}

export interface ModelDef {
  name: string;
  provider_type: string;
  base_url: string;
  api_key_env: string;
  model: string;
  max_context_length: number;
  tools_supported: boolean;
  thinking_supported: boolean;
  vision_supported: boolean;
  thinking: ThinkingBlock | null;
  request_timeout: number | null;
  session_id_header: string | null;
  user_agent: string | null;
  max_tokens_param?: string | null;
  thinking_temperature?: string | number | null;
  reasoning_history_mode?: string | null;
  tool_choice_mode?: string | null;
  key_present: boolean;
  used_by_pools: string[];
  used_by_roles: string[];
}

/** agents_config 的结构化原貌（default_model / tiers 分组 / overrides 例外）。 */
export interface AgentsConfigView {
  default_model: string | null;
  tiers: Record<string, string[]>;
  overrides: Record<string, { model?: string; thinking_effort?: string; enable_thinking?: unknown; context_management?: Record<string, unknown> }>;
}

export interface RoleCatalogItem {
  role: string;
  name: string;
  category: string;
  category_name: string;
  description: string;
  recommended_tier: string;
  is_builtin: boolean;
  model: string | null;
  effective_model: string;
  thinking_effort: string | null;
  effective_thinking: string;
  is_customized: boolean;
}

export interface RoleCategoryItem {
  key: string;
  name: string;
}

export interface ModelPresetItem {
  id: string;
  label: string;
  alias_suggestion: string;
  provider_type: string;
  base_url: string;
  api_key_env: string;
  max_context_length: number;
  tools_supported: boolean;
  vision_supported: boolean;
  thinking_supported: boolean;
  thinking: ThinkingBlock | null;
  max_tokens_param?: string | null;
  thinking_temperature?: string | number | null;
  reasoning_history_mode?: string | null;
  tool_choice_mode?: string | null;
  request_timeout?: number | null;
}

export interface ProviderPresetGroup {
  id: string;
  label: string;
  description: string;
  models: ModelPresetItem[];
}

export interface ModelDefsResponse {
  models: ModelDef[];
  pools: Record<string, { members?: string[]; strategy?: string }>;
  roles: Record<string, { model?: string; thinking_effort?: string | boolean }>;
  agents: AgentsConfigView;
  role_catalog?: RoleCatalogItem[];
  role_categories?: RoleCategoryItem[];
  provider_types: string[];
  param_styles: string[];
  tiers: string[];
  pool_strategies: string[];
  provider_presets?: ProviderPresetGroup[];
}

export type ProxyScheme = "http" | "https" | "socks4" | "socks5" | "socks5h";
export type ProxyProviderType = "tunnel" | "http_api" | "static_list";
export type StaticConsumptionMode = "smart_pool" | "round_robin" | "consume_once";

export interface HttpRequestSpec {
  url: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  headers: Record<string, string>;
  query_params: Record<string, string>;
  body?: string | null;
  timeout_seconds: number;
}

export interface TunnelProviderConfig {
  scheme: ProxyScheme;
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
  rotate_api?: HttpRequestSpec | null;
  rotate_cooldown_field?: string | null;
  rotate_cooldown_remaining_field?: string | null;
  rotate_switching_field?: string | null;
  rotate_success_field?: string | null;
  rotate_success_value?: string | null;
  status_api?: HttpRequestSpec | null;
  status_egress_field?: string | null;
}

export interface HttpApiProviderConfig {
  fetch_api: HttpRequestSpec;
  response_format: "auto" | "text" | "json";
  items_path: string;
  url_field: string;
  server_field: string;
  host_field: string;
  port_field: string;
  scheme_field: string;
  username_field: string;
  password_field: string;
  expire_field: string;
  success_field: string;
  success_value: string;
  default_scheme: ProxyScheme;
  default_username?: string | null;
  default_password?: string | null;
  release_api?: HttpRequestSpec | null;
  release_before_fetch: boolean;
}

export interface StaticListProviderConfig {
  scheme: ProxyScheme;
  username?: string | null;
  password?: string | null;
  consumption_mode: StaticConsumptionMode;
  entries_text: string;
}

export interface ProxyProviderConfig {
  id: string;
  name: string;
  type: ProxyProviderType;
  enabled: boolean;
  priority: number;
  tunnel?: TunnelProviderConfig | null;
  http_api?: HttpApiProviderConfig | null;
  static_list?: StaticListProviderConfig | null;
}

export interface HealthCheckConfig {
  url: string;
  egress_ip_check_url: string;
  timeout_seconds: number;
  max_candidate_attempts: number;
  interval_seconds: number;
  failure_threshold: number;
}

export interface SmartSwitchConfig {
  waf_cooldown_seconds: number;
  failure_window_seconds: number;
  failure_min_samples: number;
  failure_ratio_threshold: number;
  consecutive_transport_failures: number;
  periodic_rotate_seconds: number;
  ttl_pre_switch_seconds: number;
  verify_egress_ip_change: boolean;
  node_cooldown_base_seconds: number;
}

export interface ProxyPreset {
  preset_id: string;
  label: string;
  description: string;
  provider: ProxyProviderConfig;
}

export interface ProxySwitchAuditItem {
  at: string;
  generation: number;
  reason: string;
  evidence: string;
  provider_id: string;
  provider_name: string;
  previous_egress_ip?: string | null;
  new_egress_ip?: string | null;
  latency_ms: number;
}

export interface ProviderTestResult {
  ok: boolean;
  provider_id: string;
  provider_type: ProxyProviderType;
  latency_ms: number;
  egress_ip?: string | null;
  upstream_label?: string | null;
  status_api_ok?: boolean | null;
  status_api_error?: string | null;
  rotate_api_configured?: boolean;
  candidate_count: number;
  sample_endpoints: Array<{
    scheme: string;
    host: string;
    port: number;
    expires_at?: string | null;
  }>;
  detail: string;
}

export interface ProxyAdminStatus {
  config: {
    enabled: boolean;
    providers: ProxyProviderConfig[];
    health_check: HealthCheckConfig;
    switching: SmartSwitchConfig;
    dns_nameservers: string[];
    mihomo_tun: boolean;
    auto_bypass_control_plane?: boolean;
    direct_bypass_rules?: string[];
  };
  state: {
    status: string;
    generation: number;
    active?: {
      scheme: string;
      host: string;
      port: number;
      username?: string | null;
      password?: string | null;
      expires_at?: string | null;
      provider_id?: string | null;
      metadata?: Record<string, unknown>;
    } | null;
    active_provider_id?: string | null;
    active_provider_name?: string | null;
    active_egress_ip?: string | null;
    active_upstream_label?: string | null;
    active_session_id?: string | null;
    provider_health?: Record<string, { ok: boolean; last_checked_at?: string; last_error?: string | null }>;
    recent_switches?: ProxySwitchAuditItem[];
    last_switch_reason?: string;
    last_switch_evidence?: string;
    last_switched_at?: string;
    last_error?: string;
    last_health_latency_ms?: number;
    last_health_checked_at?: string;
    consecutive_health_failures: number;
    last_health_error?: string;
    last_incident_at?: string;
    last_incident_error?: string;
    last_recovered_at?: string;
  };
  monitor: {
    status: string;
    healthy: boolean;
    stale: boolean;
    started_at?: string;
    heartbeat_at?: string;
    last_cycle_started_at?: string;
    last_cycle_completed_at?: string;
    last_error?: string;
    last_incident_at?: string;
    last_incident_error?: string;
    last_recovered_at?: string;
    restart_count: number;
    stale_after_seconds: number;
  };
  telemetry: {
    window_seconds: number;
    window_samples: number;
    window_successes: number;
    window_failures: number;
    failure_rate: number;
    consecutive_transport_failures: number;
  };
  static_stats: Record<string, { total: number; remaining: number; cursor: number; mode: StaticConsumptionMode }>;
  effective_auto_bypass_hosts?: string[];
  effective_direct_rules?: string[];
  default_direct_bypass_rules?: string[];
  presets: ProxyPreset[];
}
