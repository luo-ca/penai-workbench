import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../../api/client";
import { ConfirmProvider } from "../../ui";
import ProjectEditDialog from "./ProjectEditDialog";
import {
  ProjectCreateDialog,
  RequestDecisionDialog,
  RequestDialog,
  projectFormPayload,
  targetLines,
  validateBusiness,
} from "./ProjectForms";

vi.mock("../../api/chat", () => ({
  updateProject: vi.fn().mockResolvedValue({}),
  performOperation: vi.fn(),
}));
import { performOperation } from "../../api/chat";

const projectFixture = {
  id: 12,
  name: "统一认证中心",
  business_owner: "王负责人",
  description: "单点登录与令牌签发网关",
  status: "ACTIVE",
  role: "manager",
  can_manage_scope: true,
  can_manage_authorization: true,
  can_configure_budget: true,
  targets: ["https://sso.example.test"],
  limits: { daily_tokens: 10000 },
  starts_at: null,
  ends_at: null,
  created_at: "2026-10-01T00:00:00Z",
} as any;

describe("ProjectManagement & split ProjectForms", () => {
  beforeEach(() => {
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (url.endsWith("/scope-policies")) {
        return { data: [{ id: 1, version: 1, rules: { allowed: [{ kind: "URL_PREFIX", value: "https://sso.example.test" }], denied: [] } }] };
      }
      if (url.endsWith("/members")) {
        return { data: [{ user_id: 2, username: "alice", role: "operator" }] };
      }
      if (url.endsWith("/budget-policies")) {
        return { data: [{ id: 3, max_tokens_per_day: 10000, max_concurrent_runs: 2, max_runtime_seconds: 3600 }] };
      }
      return { data: [{ id: 2, username: "alice" }] };
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("拆分后的 ProjectForms 工具函数与弹窗导出完整且工作正常", () => {
    expect(targetLines(" a.com \n\n b.com ")).toEqual(["a.com", "b.com"]);
    expect(validateBusiness({ name: "", description: "" })).toMatchObject({
      name: "请输入项目名称",
      description: "请描述业务用途",
    });
    expect(
      projectFormPayload({
        name: "P",
        targets: "example.com",
        member_ids: [2],
        member_roles: { "2": "manager", "99": "viewer" },
      }),
    ).toMatchObject({
      targets: ["example.com"],
      member_roles: { "2": "manager" },
    });
    expect(ProjectCreateDialog).toBeTypeOf("function");
    expect(RequestDialog).toBeTypeOf("function");
    expect(RequestDecisionDialog).toBeTypeOf("function");
  });

  it("ProjectEditDialog 在修改项目字段后关闭时弹出未保存确认提示", async () => {
    const onClose = vi.fn();
    render(
      <ConfirmProvider>
        <ProjectEditDialog
          project={projectFixture}
          open
          onClose={onClose}
          onUpdated={vi.fn()}
        />
      </ConfirmProvider>,
    );

    const nameInput = await screen.findByDisplayValue("统一认证中心");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "保存更改" })).toBeEnabled(),
    );

    fireEvent.change(nameInput, { target: { value: "统一认证中心 V2" } });
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    expect(await screen.findByText("放弃未保存的修改？")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "继续编辑" }));
    await waitFor(() => expect(screen.queryByText("放弃未保存的修改？")).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("RequestDecisionDialog 在申请未填业务负责人时默认使用申请人用户名且无需管理员手填", async () => {
    vi.mocked(performOperation).mockResolvedValue({
      id: 99,
      operation: "request_decide",
      status: "WAITING_APPROVAL",
      resource_version: "v1",
      preview: {
        before: {
          id: 8,
          kind: "PROJECT",
          project_id: null,
          requester_id: 1,
          title: "vulnlab.ccssoft.com.cn:24670 渗透测试取flag",
          reason: "开展系统安全渗透测试",
          payload: { targets: ["http://vulnlab.ccssoft.com.cn:24670/"] },
          status: "PENDING",
        },
        after: {
          request_id: 8,
          approve: true,
          reason: "",
          approved_targets: ["http://vulnlab.ccssoft.com.cn:24670/"],
          business_owner: "admin",
        },
        requester: { id: 1, username: "admin" },
      },
      result: {},
    } as any);

    render(
      <ConfirmProvider>
        <RequestDecisionDialog
          request={{
            id: 8,
            kind: "PROJECT",
            title: "vulnlab.ccssoft.com.cn:24670 渗透测试取flag",
            reason: "开展系统安全渗透测试",
            payload: { targets: ["http://vulnlab.ccssoft.com.cn:24670/"] },
            requester_id: 1,
            requester_username: "admin",
            project_id: null,
            status: "PENDING",
            decision_reason: null,
            created_at: "2026-12-03T07:02:00Z",
          }}
          onClose={vi.fn()}
          onDone={vi.fn()}
        />
      </ConfirmProvider>,
    );

    const fieldInput = (prefix: string) =>
      Array.from(document.querySelectorAll("label"))
        .find((el) => el.textContent?.trimStart().startsWith(prefix))
        ?.querySelector("input") as HTMLInputElement;

    const ownerInput = fieldInput("业务负责人");
    expect(ownerInput.value).toBe("admin");

    const startInput = fieldInput("授权开始时间");
    const endInput = fieldInput("授权结束时间");
    expect(startInput).toBeDisabled();
    expect(startInput.value).toContain("2026-12-03");
    expect(endInput.value).toContain("2027-06-03");

    // 即使清空负责人输入框，提交时仍自动回落为申请发起人，并带上申请时间及6个月后的结束时间
    fireEvent.change(ownerInput, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "预览批准结果" }));

    await waitFor(() =>
      expect(performOperation).toHaveBeenCalledWith(
        "request_decide",
        expect.objectContaining({
          request_id: 8,
          approve: true,
          business_owner: "admin",
          starts_at: "2026-12-03T07:02:00.000Z",
          ends_at: "2027-06-03T07:02:00.000Z",
          approved_targets: ["http://vulnlab.ccssoft.com.cn:24670/"],
        }),
        expect.any(String),
      ),
    );
  });
});
