import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ActionPreview, ValueView } from "./WorkPrimitives";
import type { WorkAction } from "../../api/chat";

const mockDecide = vi.fn();
vi.mock("../../api/chat", () => ({
  decideAction: (...args: unknown[]) => mockDecide(...args),
}));

describe("WorkPrimitives & ActionPreview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders human-readable project provision summary for project_create", async () => {
    const action: WorkAction = {
      id: 101,
      operation: "project_create",
      status: "WAITING_APPROVAL",
      resource_version: "v1",
      preview: {
        before: null,
        after: {
          name: "核心业务系统安全验证",
          description: "覆盖用户中心、结算网关及API接口边界",
          business_owner: "张经理",
          starts_at: "2026-10-30T10:00:00Z",
          ends_at: "2026-11-30T18:00:00Z",
          targets: ["https://api.example.com", "example.com"],
          denied_targets: ["https://api.example.com/internal"],
          member_ids: [1],
          member_roles: { "1": "manager" },
          limits: {
            daily_tokens: 50000,
            max_concurrent_runs: 2,
            max_runtime_seconds: 7200,
          },
        },
        scope_rules: {
          allowed: [
            { kind: "URL_PREFIX", value: "https://api.example.com" },
            { kind: "DOMAIN_SUFFIX", value: "example.com" },
          ],
          denied: [
            { kind: "URL_PREFIX", value: "https://api.example.com/internal" },
          ],
        },
        members: [
          { id: 1, username: "alice_admin", role: "manager" },
        ],
      },
      result: {},
    };

    render(<ActionPreview action={action} />);

    // 1. 验证标题与引导提示
    expect(screen.getByText("业务项目创建与授权核准")).toBeVisible();
    expect(screen.getByText("等待确认")).toBeVisible();
    expect(
      screen.getByText(/请核对以下即将生效的业务信息、授权目标与安全边界/)
    ).toBeVisible();

    // 2. 验证基本信息
    expect(screen.getByText("核心业务系统安全验证")).toBeVisible();
    expect(screen.getByText("覆盖用户中心、结算网关及API接口边界")).toBeVisible();
    expect(screen.getByText("张经理")).toBeVisible();

    // 3. 验证绝对没有暴露机器式的“变更前: 未设置”和裸英文“member_roles”
    expect(screen.queryByText("变更前")).toBeNull();
    expect(screen.queryByText("member_roles")).toBeNull();

    // 4. 验证安全授权范围与目标清单（规则类型与说明被人类化解析）
    expect(screen.getByText("已授权 2 项有效目标")).toBeVisible();
    expect(screen.getByText("URL 前缀")).toBeVisible();
    expect(screen.getByText("匹配该 URL 及其所有子路径")).toBeVisible();
    expect(screen.getByText("域名及子域")).toBeVisible();
    expect(screen.getByText("https://api.example.com")).toBeVisible();
    expect(screen.getByText("example.com")).toBeVisible();

    // 5. 验证排除目标高亮警示
    expect(screen.getByText("https://api.example.com/internal")).toBeVisible();
    expect(screen.getByText("严格阻断探测")).toBeVisible();

    // 6. 验证成员与权限角色
    expect(screen.getByText("alice_admin")).toBeVisible();
    expect(screen.getByText("项目管理者")).toBeVisible();
    expect(
      screen.getByText("具备项目完全控制权，可配置范围与成员、控制任务执行")
    ).toBeVisible();

    // 7. 验证资源配额友好格式化
    expect(screen.getByText("50,000 Tokens / 天")).toBeVisible();
    expect(screen.getByText("2 个并发工作")).toBeVisible();
    expect(screen.getByText(/7,200 秒 \(约 2 小时\)/)).toBeVisible();

    // 8. 验证操作按钮与交互
    mockDecide.mockResolvedValue({ ...action, status: "COMPLETED" });
    const confirmBtn = screen.getByRole("button", { name: /确认执行/ });
    expect(confirmBtn).toBeVisible();
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(mockDecide).toHaveBeenCalledWith(action, true);
    });
  });

  it("renders friendly empty states for unconfigured fields in project_create", () => {
    const action: WorkAction = {
      id: 102,
      operation: "project_create",
      status: "WAITING_APPROVAL",
      resource_version: "v1",
      preview: {
        before: null,
        after: {
          name: "极简项目",
          description: "",
          business_owner: "",
          starts_at: null,
          ends_at: null,
          targets: ["http://1.1.1.1"],
          denied_targets: [],
          member_ids: [],
          member_roles: {},
          limits: {
            daily_tokens: null,
            max_concurrent_runs: null,
            max_runtime_seconds: null,
          },
        },
      },
      result: {},
    };

    render(<ActionPreview action={action} />);

    // 验证空字段优雅兜底
    expect(screen.getByText("极简项目")).toBeVisible();
    expect(screen.getByText("长期有效（未限制起止时间）")).toBeVisible();
    expect(screen.getByText("未指定")).toBeVisible();
    expect(screen.getByText("未填写业务用途说明")).toBeVisible();
    expect(
      screen.getByText("未设置排除目标（全部授权目标均在许可范围内）")
    ).toBeVisible();
    expect(
      screen.getByText(
        "暂未分配成员（项目创建后可随时在“项目设置 - 成员管理”中添加人员）"
      )
    ).toBeVisible();
    expect(screen.getByText("无额外上限（遵循全局配额）")).toBeVisible();
    expect(screen.getAllByText("无额外限制").length).toBeGreaterThanOrEqual(2);
  });

  it("handles general action diff without breaking legacy views", () => {
    const action: WorkAction = {
      id: 201,
      operation: "user_grant",
      status: "WAITING_APPROVAL",
      resource_version: "v1",
      preview: {
        before: { role: "operator", daily_tokens: 1000 },
        after: { role: "admin", daily_tokens: 5000 },
      },
      result: {},
    };

    render(<ActionPreview action={action} />);

    expect(screen.getByText("变更确认")).toBeVisible();
    expect(screen.getByText("变更前（当前值）")).toBeVisible();
    expect(screen.getByText("变更后（拟调整为）")).toBeVisible();
    expect(screen.getByRole("button", { name: "确认执行" })).toBeVisible();
    expect(screen.getByRole("button", { name: "取消变更" })).toBeVisible();
  });

  it("renders human-readable request decision summary for project approval", () => {
    const action: WorkAction = {
      id: 301,
      operation: "request_decide",
      status: "WAITING_APPROVAL",
      resource_version: "v1",
      preview: {
        before: {
          id: 1,
          kind: "PROJECT",
          project_id: null,
          requester_id: 2,
          title: "vulnlab 渗透测试取 flag",
          reason: "对目标开展渗透测试并输出报告",
          payload: { targets: ["http://vulnlab.example.test:33953/"] },
          status: "PENDING",
        },
        current_scope: null,
        after: {
          request_id: 1,
          approve: true,
          reason: "",
          approved_targets: ["http://vulnlab.example.test:33953/"],
          business_owner: "admin",
          starts_at: null,
          ends_at: null,
        },
        requester: { id: 2, username: "alice_sec" },
        project: null,
        approved_scope_rules: {
          allowed: [{ kind: "URL_PREFIX", value: "http://vulnlab.example.test:33953/" }],
          denied: [],
        },
        has_pending_work: true,
      },
      result: {},
    };

    render(<ActionPreview action={action} />);

    expect(screen.getByText("批准新业务项目申请 #1")).toBeVisible();
    expect(screen.getByText("新业务项目")).toBeVisible();
    expect(screen.getByText("alice_sec")).toBeVisible();
    expect(screen.getByText("批准后新建独立项目")).toBeVisible();
    expect(screen.getByText("http://vulnlab.example.test:33953/")).toBeVisible();
    expect(screen.getByText("URL 前缀")).toBeVisible();
    expect(screen.getByText("长期有效（未限制起止时间）")).toBeVisible();
    expect(screen.getByText(/存在因等待该授权而挂起的工作请求/)).toBeVisible();
    expect(screen.getByRole("button", { name: "确认批准并生效" })).toBeVisible();
    expect(screen.getByRole("button", { name: "取消并返回编辑" })).toBeVisible();

    // 不再暴露原始内部键与生硬的变更对比标题
    expect(screen.queryByText("变更前（当前值）")).toBeNull();
    expect(screen.queryByText("approved_targets")).toBeNull();
    expect(screen.queryByText("request_id")).toBeNull();
  });

  it("renders request decision summary for scope extension, quota and rejection", () => {
    const scopeAction: WorkAction = {
      id: 302,
      operation: "request_decide",
      status: "WAITING_APPROVAL",
      resource_version: "v1",
      preview: {
        before: {
          id: 9,
          kind: "SCOPE",
          project_id: 7,
          requester_id: 3,
          title: "扩展测试域名",
          reason: "增加灰度入口",
          payload: { targets: ["=gray.example.test"] },
        },
        current_scope: { version: 2, rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "api.example.test" }] } },
        after: { request_id: 9, approve: true, reason: "核实灰度范围", approved_targets: ["=gray.example.test"] },
        requester: { id: 3, username: "bob_ops" },
        project: { id: 7, name: "支付网关" },
        approved_scope_rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "gray.example.test" }], denied: [] },
      },
      result: {},
    };
    const { rerender } = render(<ActionPreview action={scopeAction} />);
    expect(screen.getByText("批准范围扩展申请 #9")).toBeVisible();
    expect(screen.getByText("支付网关 (#7)")).toBeVisible();
    expect(screen.getByText(/将在项目当前范围 v2（已有 1 项规则）基础上追加以上目标/)).toBeVisible();

    rerender(
      <ActionPreview
        action={{
          ...scopeAction,
          id: 303,
          preview: {
            before: {
              id: 10,
              kind: "QUOTA",
              project_id: null,
              requester_id: 3,
              title: "提升个人每日额度",
              reason: "复测并发较多",
              payload: { targets: [], requested_limits: { daily_tokens: 120000, max_concurrent_runs: 3 } },
            },
            after: { request_id: 10, approve: true, reason: "同意扩容" },
            requester: { id: 3, username: "bob_ops" },
          },
        }}
      />,
    );
    expect(screen.getByText("批准额度调整申请 #10")).toBeVisible();
    expect(screen.getByText("120,000 Tokens / 天")).toBeVisible();
    expect(screen.getByText("3 个并发工作")).toBeVisible();

    rerender(
      <ActionPreview
        action={{
          ...scopeAction,
          id: 304,
          preview: {
            before: {
              id: 11,
              kind: "PROJECT",
              project_id: null,
              requester_id: 3,
              title: "未获授权域名",
              reason: "测试第三方站点",
              payload: { targets: ["other.test"] },
            },
            after: { request_id: 11, approve: false, reason: "缺少业务方书面授权" },
            requester: { id: 3, username: "bob_ops" },
          },
        }}
      />,
    );
    expect(screen.getByText("拒绝新业务项目申请 #11")).toBeVisible();
    expect(screen.getByText("缺少业务方书面授权")).toBeVisible();
    expect(screen.getByRole("button", { name: "确认拒绝申请" })).toBeVisible();
  });
});
