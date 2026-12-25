import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationCenter, { resolveNotificationTarget } from "./NotificationCenter";
import { formatNotificationSummary, getNotificationPopupPolicy } from "./NotificationToast";
import type { NotificationItem } from "../api/notifications";

const mocks = vi.hoisted(() => ({
  toastCustom: vi.fn(),
  toastDismiss: vi.fn(),
  navigate: vi.fn(),
  watchNotifications: vi.fn(),
  pendingCounts: vi.fn(),
  list: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  emitEvent: null as ((event: string, data: unknown) => void) | null,
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
  };
});

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 9, username: "admin" } }),
}));

vi.mock("../ui", async () => {
  const actual = await vi.importActual<typeof import("../ui")>("../ui");
  return {
    ...actual,
    toast: {
      custom: mocks.toastCustom,
      dismiss: mocks.toastDismiss,
      info: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
      error: vi.fn(),
    },
  };
});

vi.mock("../api/notifications", () => ({
  notificationsApi: {
    pendingCounts: mocks.pendingCounts,
    list: mocks.list,
    markRead: mocks.markRead,
    markAllRead: mocks.markAllRead,
  },
  watchNotifications: (
    signal: AbortSignal,
    onEvent: (event: string, data: unknown) => void,
    onConnectionChange?: (connected: boolean) => void,
  ) => {
    mocks.emitEvent = onEvent;
    onConnectionChange?.(true);
    return mocks.watchNotifications(signal, onEvent, onConnectionChange);
  },
}));

function makeNotif(overrides: Partial<NotificationItem>): NotificationItem {
  return {
    id: 1,
    category: "approval",
    event_type: "project_request",
    title: "项目/范围或额度申请待审批",
    summary: "申请 #1",
    detail_url: "/mobile?tab=approvals&kind=project&approval=1",
    project_id: null,
    work_id: null,
    task_id: null,
    approval_kind: "project",
    approval_id: 1,
    is_read: false,
    read_at: null,
    created_at: "2026-12-03T05:00:00",
    ...overrides,
  };
}

describe("NotificationCenter & NotificationToast", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.emitEvent = null;
    mocks.markRead.mockResolvedValue({ success: true });
    mocks.pendingCounts.mockResolvedValue({
      unread_notifications: 0,
      operation_approvals: 0,
      project_requests: 0,
      human_interventions: 0,
      total_approvals: 0,
    });
    mocks.watchNotifications.mockImplementation(() => new Promise(() => {}));
  });

  afterEach(cleanup);

  it("routes project_request, approval_decided and copilot conversation notifications to workbench views", () => {
    const base = makeNotif({});

    expect(resolveNotificationTarget(base)).toBe("/projects?view=approvals");
    expect(resolveNotificationTarget({ ...base, project_id: 12 })).toBe("/projects/12?tab=requests");
    expect(resolveNotificationTarget({ ...base, event_type: "approval_decided" })).toBe("/projects?view=requests");
    expect(resolveNotificationTarget({ ...base, event_type: "approval_decided", project_id: 12 })).toBe("/projects/12");
    expect(
      resolveNotificationTarget(
        makeNotif({
          event_type: "copilot_action_pending",
          approval_kind: "copilot",
          approval_id: 5,
          project_id: 12,
          detail_url: "/mobile?tab=chat&conversation=42",
        }),
      ),
    ).toBe("/chat/conversations/42");
  });

  it("selects popup policy only for critical nodes and sanitizes markdown summary", () => {
    expect(getNotificationPopupPolicy(makeNotif({ event_type: "project_request" }))).toMatchObject({
      badge: "待审批",
      actionLabel: "去审批",
      tone: "accent",
    });
    expect(getNotificationPopupPolicy(makeNotif({ event_type: "approval_pending" }))).toMatchObject({
      badge: "高危审批",
      tone: "warn",
    });
    expect(getNotificationPopupPolicy(makeNotif({ event_type: "human_intervention_pending" }))).toMatchObject({
      badge: "人工协助",
      tone: "warn",
    });
    expect(getNotificationPopupPolicy(makeNotif({ event_type: "copilot_action_pending" }))).toMatchObject({
      badge: "待确认",
      tone: "accent",
    });
    expect(
      getNotificationPopupPolicy(
        makeNotif({ event_type: "work_terminal", title: "工作执行结果", summary: "状态：**已完成**" }),
      ),
    ).toMatchObject({ badge: "任务完成", actionLabel: "查看成果", tone: "ok" });
    expect(
      getNotificationPopupPolicy(
        makeNotif({ event_type: "work_terminal", title: "工作执行结果", summary: "状态：**执行异常** FAILED" }),
      ),
    ).toMatchObject({ badge: "执行异常", tone: "danger" });
    expect(
      getNotificationPopupPolicy(
        makeNotif({ event_type: "task_terminal", title: "任务执行结束", summary: "状态：GOAL_REACHED" }),
      ),
    ).toMatchObject({ badge: "任务完成", tone: "ok" });
    expect(getNotificationPopupPolicy(makeNotif({ event_type: "budget_paused" }))).toMatchObject({
      badge: "额度受限",
      tone: "warn",
    });
    expect(getNotificationPopupPolicy(makeNotif({ event_type: "run_attention" }))).toMatchObject({
      badge: "需要关注",
      tone: "danger",
    });

    // 非关键节点不弹窗
    for (const silentType of [
      "work_milestone",
      "reportable_finding",
      "report_ready",
      "approval_decided",
      "monitor_hit",
      "sla_alert",
      "regression_detected",
    ]) {
      expect(getNotificationPopupPolicy(makeNotif({ event_type: silentType }))).toBeNull();
    }

    expect(formatNotificationSummary("状态：**已完成**\n请查看 `report.pdf`")).toBe(
      "状态：已完成 请查看 report.pdf",
    );
  });

  it("shows custom card toast with deduplication only for critical nodes and handles action click", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <NotificationCenter />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(mocks.emitEvent).not.toBeNull());

    // 1. 非关键节点：只刷新缓存，不弹窗
    mocks.emitEvent!("notification.created", {
      type: "notification.created",
      notification: makeNotif({
        id: 77,
        category: "work",
        event_type: "work_milestone",
        title: "工作阶段进展",
        summary: "已进入 **深度渗透** 阶段",
        approval_kind: null,
        approval_id: null,
      }),
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["notifications", "list", 9] });
    });
    expect(mocks.toastCustom).not.toHaveBeenCalled();

    // 2. 关键节点（审批）：弹出一次自定义卡片（同一 ID 去重）
    const criticalPayload = {
      type: "notification.created",
      notification: makeNotif({
        id: 88,
        event_type: "project_request",
        title: "项目/范围或额度申请待审批",
        summary: "通用作用域 有新的**项目申请**（#1）",
      }),
    };
    mocks.emitEvent!("notification.created", criticalPayload);
    mocks.emitEvent!("notification.created", criticalPayload);

    await waitFor(() => expect(mocks.toastCustom).toHaveBeenCalledTimes(1));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["projects"] });

    const [renderFn, options] = mocks.toastCustom.mock.calls[0];
    expect(options).toMatchObject({
      id: "notif-88",
      toasterId: "notifications",
      duration: 12000,
    });

    // 渲染自定义卡片并测试交互
    const cardView = render(renderFn("notif-88"));
    expect(cardView.getByText("待审批")).toBeVisible();
    expect(cardView.getByText("项目/范围或额度申请待审批")).toBeVisible();
    expect(cardView.getByText("通用作用域 有新的项目申请（#1）")).toBeVisible();

    fireEvent.click(cardView.getByRole("button", { name: "去审批" }));
    expect(mocks.toastDismiss).toHaveBeenCalledWith("notif-88");
    await waitFor(() => expect(mocks.markRead).toHaveBeenCalledWith(88));
    expect(mocks.navigate).toHaveBeenCalledWith("/projects?view=approvals");

    fireEvent.click(screen.getByRole("button", { name: "关闭提醒" }));
    expect(mocks.toastDismiss).toHaveBeenCalledTimes(2);

    client.clear();
  });
});
