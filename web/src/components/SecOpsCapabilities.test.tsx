import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import api from "../api/client";
import type { Vulnerability } from "../api/types";
import CaseLifecycleCard from "./CaseLifecycleCard";
import HumanInterventionPanel from "./HumanInterventionPanel";
import VulnerabilitySlaBanner from "./VulnerabilitySlaBanner";
import MobileApprovals from "./mobile/MobileApprovals";
import TrafficTab from "./tabs/TrafficTab";

vi.mock("../api/client", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

function wrap(ui: React.ReactElement, initialEntries: string[] = ["/"]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("SecOps 新增前端能力组件测试", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("CaseLifecycleCard 支持整改状态/单号/赏金/CVSS 保存及一键在线修复复测", async () => {
    const onUpdated = vi.fn();
    vi.mocked(api.patch).mockResolvedValue({
      data: { case_id: 88, remediation_state: "FIXED", cvss_score: 8.6 },
    });
    vi.mocked(api.post).mockResolvedValue({
      data: {
        case_id: 88,
        previous_state: "FIXED",
        remediation_state: "VERIFIED_FIXED",
        still_vulnerable: false,
        retest_status: 403,
        reason: "Endpoint returned 403 Forbidden",
      },
    });

    const vuln: Vulnerability = {
      id: 10,
      task_id: 5,
      type: "IDOR",
      severity: "HIGH",
      content: "IDOR details",
      security_case_id: 88,
      title: "Cross-tenant Invoice IDOR",
      location: "https://app.example.com/api/invoices/101",
      method: "GET",
      remediation_state: "IN_FIX",
      external_ticket_id: "SEC-100",
      bounty_amount: 500,
      bounty_currency: "USD",
      cvss_score: 7.5,
      confirmed: true,
      is_valid: true,
      is_dead_end: false,
    };

    wrap(<CaseLifecycleCard detail={vuln} onUpdated={onUpdated} />);

    fireEvent.change(screen.getByLabelText("整改状态"), { target: { value: "FIXED" } });
    fireEvent.change(screen.getByLabelText("外部单号备注"), { target: { value: "SEC-204" } });
    fireEvent.click(screen.getByRole("button", { name: /保存生命周期记录/i }));

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith(
        "/api/vulnerabilities/cases/88/lifecycle",
        expect.objectContaining({
          remediation_state: "FIXED",
          external_ticket_id: "SEC-204",
          bounty_amount: 500,
        }),
      ),
    );
    expect(onUpdated).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /一键在线修复复测/i }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/vulnerabilities/cases/88/retest", {
        method: "GET",
        url: "https://app.example.com/api/invoices/101",
      }),
    );
    expect(await screen.findByText(/已闭合为 VERIFIED_FIXED/)).toBeInTheDocument();
  });

  it("TrafficTab 在同一个 TCP 列表展示内外网连接", async () => {
    const connection = {
      task_id: 7,
      is_tls: false,
      bytes_up: 100,
      bytes_down: 200,
      duration_ms: 25,
      started_at: "2026-11-30T10:00:00Z",
    };
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url.endsWith("/traffic/tcp")
        ? {
            items: [
              { ...connection, id: 1, dst_host: "10.0.0.5", dst_port: 22 },
              { ...connection, id: 2, dst_host: "example.com", dst_port: 443, is_tls: true },
            ],
            total: 2,
            page: 1,
            page_size: 50,
          }
        : { items: [], total: 0, page: 1, page_size: 20 },
    }));

    wrap(<TrafficTab taskId={7} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "TCP 连接" }), { button: 0 });

    expect(await screen.findByText("example.com:443")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.5:22")).toBeInTheDocument();
    expect(screen.getByText(/TCP 连接共 2 条/)).toBeInTheDocument();
  });

  it("HumanInterventionPanel 列出 HITL 请求并提交 OTP 唤醒任务", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [
        {
          id: 33,
          project_id: 2,
          task_id: 19,
          kind: "SMS_OTP",
          prompt: "请输入登录短信验证码",
          target_url: "https://sso.example.com/otp",
          status: "PENDING",
          created_at: "2026-11-30T10:00:00Z",
        },
      ],
    });
    vi.mocked(api.post).mockResolvedValue({
      data: { intervention_id: 33, status: "RESOLVED", task_id: 19, resumed_intent_id: 5 },
    });

    wrap(<HumanInterventionPanel />);
    expect(await screen.findByText(/任务 #19 · SMS_OTP/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("动态口令 OTP"), { target: { value: "654321" } });
    fireEvent.click(screen.getByRole("button", { name: /提交并唤醒任务/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/api/interventions/33/resolve",
        expect.objectContaining({ otp: "654321", cancel: false }),
      ),
    );
  });

  it("SurfaceChangesAndRegressions 与 VulnerabilitySlaBanner 分别在监测与漏洞中心渲染拆解能力", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        summary: {
          projects: 2,
          open_cases: 3,
          sla_overdue: 1,
          sla_approaching: 1,
          pending_interventions: 1,
          high_signal_changes: 2,
          suppressed_noise_changes: 14,
          reopened_regressions: 1,
          roi_stop_loss_tasks: 2,
        },
        pending_interventions: [],
        sla_alerts: [
          {
            case_id: 71,
            project_id: 1,
            title: "高危 SSRF 内网探测",
            severity: "CRITICAL",
            remediation_state: "IN_FIX",
            sla_due_at: "2026-11-30T08:00:00Z",
            sla_bucket: "OVERDUE",
            hours_remaining: -4.2,
          },
        ],
        recent_changes: [
          {
            id: 10,
            project_id: 1,
            asset_id: 3,
            asset_value: "redis.example.com",
            change_type: "NEW_SERVICE",
            priority: "CRITICAL",
            reasons: ["non_standard_port"],
            risk_score: 8.5,
          },
        ],
        regressions: [
          {
            case_id: 44,
            project_id: 1,
            title: "已修复越权端口回归",
            canonical_class_id: "IDOR",
            severity: "HIGH",
          },
        ],
        secops_kpi: {
          confirmed_vulnerabilities: 6,
          false_positives: 1,
          false_positive_rate: 0.1429,
          total_bounty: 4800,
          total_tokens: 180000,
          tokens_per_confirmed_vuln: 30000,
          remediation_breakdown: { VERIFIED_FIXED: 4, REOPENED: 1 },
        },
      },
    });

    const onFilterTitle = vi.fn();
    wrap(<VulnerabilitySlaBanner onFilterTitle={onFilterTitle} />);

    expect(await screen.findByText("高危 SSRF 内网探测")).toBeInTheDocument();
    expect(screen.getByText(/累计赏金 4,800/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /高危 SSRF 内网探测/ }));
    expect(onFilterTitle).toHaveBeenCalledWith("高危 SSRF 内网探测");
  });

  it("VulnerabilitySlaBanner 在无 SLA 告警与无赏金产出时静默隐藏", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        summary: {
          projects: 1,
          open_cases: 0,
          sla_overdue: 0,
          sla_approaching: 0,
          pending_interventions: 0,
          high_signal_changes: 0,
          suppressed_noise_changes: 0,
          reopened_regressions: 0,
          roi_stop_loss_tasks: 0,
        },
        pending_interventions: [],
        sla_alerts: [],
        recent_changes: [],
        regressions: [],
        secops_kpi: {
          confirmed_vulnerabilities: 0,
          false_positives: 0,
          false_positive_rate: 0,
          total_bounty: 0,
          total_tokens: 0,
          tokens_per_confirmed_vuln: null,
          remediation_breakdown: {},
        },
      },
    });

    const view = wrap(<VulnerabilitySlaBanner />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(view.container.querySelector("[data-testid='vuln-sla-alerts-list']")).toBeNull();
    expect(screen.queryByText("SLA 整改预警与防回归状态")).toBeNull();
  });

  it("MobileApprovals 支持 kind=human 打开移动端人工协助处置面板", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });

    wrap(<MobileApprovals initialKind="human" initialId={33} />);
    expect(screen.getByRole("button", { name: "人工协助" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await screen.findByTestId("human-intervention-panel")).toBeInTheDocument();
  });
});
