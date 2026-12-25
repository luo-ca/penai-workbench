import api from "./client";

export type SrcPlatform = "hackerone" | "bugcrowd" | "butian" | "vulbox" | "jira" | "sarif";

export const SRC_PLATFORMS: { value: SrcPlatform; label: string; ext: string }[] = [
  { value: "hackerone", label: "HackerOne (MD)", ext: "md" },
  { value: "bugcrowd", label: "Bugcrowd (MD)", ext: "md" },
  { value: "butian", label: "补天 SRC (MD)", ext: "md" },
  { value: "vulbox", label: "漏洞盒子 (MD)", ext: "md" },
  { value: "jira", label: "Jira 研发单 (MD)", ext: "md" },
  { value: "sarif", label: "SARIF 2.1.0 (JSON)", ext: "sarif" },
];

export const REMEDIATION_STATES = [
  { value: "NEW", label: "新发现" },
  { value: "SUBMITTED", label: "已提交" },
  { value: "TRIAGED", label: "已研判" },
  { value: "IN_FIX", label: "修复中" },
  { value: "FIXED", label: "已修复待复测" },
  { value: "RETESTING", label: "复测中" },
  { value: "VERIFIED_FIXED", label: "已验证闭合" },
  { value: "REOPENED", label: "回归重开" },
  { value: "WONT_FIX", label: "暂不修复" },
] as const;

export interface SecopsKpiSummary {
  confirmed_vulnerabilities: number;
  false_positives: number;
  false_positive_rate: number;
  total_bounty: number;
  total_tokens: number;
  tokens_per_confirmed_vuln: number | null;
  remediation_breakdown: Record<string, number>;
}

export interface SecopsCockpitData {
  summary: {
    projects: number;
    open_cases: number;
    sla_overdue: number;
    sla_approaching: number;
    pending_interventions: number;
    high_signal_changes: number;
    suppressed_noise_changes: number;
    reopened_regressions: number;
    roi_stop_loss_tasks: number;
  };
  pending_interventions: {
    id: number;
    project_id: number;
    task_id: number;
    kind: string;
    prompt: string;
    target_url?: string | null;
    status: string;
    created_at?: string | null;
  }[];
  sla_alerts: {
    case_id: number;
    project_id: number;
    title: string;
    severity: string;
    remediation_state: string;
    sla_due_at: string;
    sla_bucket: "OVERDUE" | "APPROACHING";
    hours_remaining: number;
  }[];
  recent_changes: {
    id: number;
    project_id: number;
    asset_id: number;
    asset_value?: string | null;
    change_type: string;
    priority: string;
    reasons: string[];
    risk_score: number;
    detected_at?: string | null;
  }[];
  regressions: {
    case_id: number;
    project_id: number;
    title: string;
    canonical_class_id: string;
    severity: string;
    last_retest?: {
      checked_at?: string;
      url?: string;
      retest_status?: number;
      reason?: string;
    } | null;
    updated_at?: string | null;
  }[];
  secops_kpi: SecopsKpiSummary;
}

export async function fetchSecopsCockpit(projectId?: number, signal?: AbortSignal): Promise<SecopsCockpitData> {
  const res = await api.get<SecopsCockpitData>("/api/src-operations/cockpit", {
    params: projectId ? { project_id: projectId } : {},
    signal,
  });
  return res.data;
}

export async function updateCaseLifecycle(
  caseId: number,
  patch: {
    remediation_state?: string;
    external_ticket_id?: string;
    bounty_amount?: number;
    bounty_currency?: string;
    cwe_id?: string;
    cvss_vector?: string;
  },
) {
  const res = await api.patch(`/api/vulnerabilities/cases/${caseId}/lifecycle`, patch);
  return res.data;
}

export async function retestSecurityCase(
  caseId: number,
  pocRequest?: { method?: string; url?: string; baseline_status?: number; expected_markers?: string[] },
) {
  const res = await api.post<{
    case_id: number;
    previous_state: string;
    remediation_state: string;
    still_vulnerable: boolean;
    retest_status: number;
    reason: string;
  }>(`/api/vulnerabilities/cases/${caseId}/retest`, pocRequest ?? null);
  return res.data;
}

export async function downloadSrcExportReport(
  taskId: number,
  platform: SrcPlatform,
  redactSecrets = true,
) {
  return api.get(`/api/tasks/${taskId}/report/src-export`, {
    params: { platform, redact_secrets: redactSecrets },
    responseType: "blob",
  });
}
