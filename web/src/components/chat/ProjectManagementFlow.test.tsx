import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfirmProvider } from "../../ui";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import ProjectHub from "./ProjectHub";
import { ProjectsView } from "./ChatViews";
import * as executionApi from "../../api/projectExecutionRecords";
import type { WorkAction, WorkBootstrap, WorkRequest } from "../../api/chat";
import type { HostInventory } from "../HostInventoryPanel";

vi.mock("../../api/projectExecutionRecords", () => ({ getProjectExecutionRecords: vi.fn().mockResolvedValue({ items: [], total: 0, status_counts: {} }), executionRecordUrl: (id: number, inConsole = false) => inConsole ? `/tasks/${id}` : `/chat/execution-runs/${id}` }));

vi.mock("../../api/projectAssets", () => ({ getProjectAssets: vi.fn().mockResolvedValue({ items: [], total: 0, summary: { total: 0, by_type: {}, by_status: {} } }) }));

const mocks = vi.hoisted(() => ({ index: vi.fn(), project: vi.fn(), works: vi.fn(), requests: vi.fn(), operation: vi.fn(), decision: vi.fn(), get: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { get: mocks.get } }));
vi.mock("../../api/chat", () => ({ getProjectIndex: mocks.index, getProject: mocks.project, listWorks: mocks.works, listProjectRequests: mocks.requests, performOperation: mocks.operation, decideAction: mocks.decision }));
vi.mock("./WorkDetail", () => ({ default: ({ id }: { id: number }) => <h2>工作详情 #{id}</h2>, workStage: (value: string) => value }));
const project = { id: 7, name: "客户服务系统", status: "ACTIVE", member_role: "manager", can_manage_authorization: true, business_owner: "业务团队", description: "系统安全验证", execution_access: { allowed: true, reasons: [] }, work_count: 3, active_work_count: 1, pending_request_count: 1, budget_sources: { platform: { limits: {}, remaining_tokens: null, used_tokens: 5000 }, user: { limits: {}, remaining_tokens: null, used_tokens: 2000 }, project: { limits: {}, remaining_tokens: null, used_tokens: 123 } } };
const detail = { project, scope: { version: 1, enabled: true, rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "api.example.test", ports: [443] }], denied: [] } }, assets: [], tasks: [], cases: [], reports: [], monitors: [] };
const bootstrap = { user: { id: 1, role: "admin", is_default_admin: true }, projects: [project], can_administer: true, operations: ["project_create", "project_draft_create", "project_scope_update", "project_information_update", "request_submit", "request_decide", "project_member_set"].map((name) => ({ name })) } as unknown as WorkBootstrap;
let client: QueryClient;
function Location() {
  const location = useLocation(); const navigate = useNavigate();
  return <><output aria-label="当前位置">{location.pathname}{location.search}</output><button onClick={() => navigate(-1)}>历史返回</button><button onClick={() => navigate(1)}>历史前进</button></>;
}
function mount(children: React.ReactNode, entry = "/projects/7") {
  return render(<MemoryRouter initialEntries={[entry]}><QueryClientProvider client={client}><ConfirmProvider>{children}<Location /></ConfirmProvider></QueryClientProvider></MemoryRouter>);
}
function field(label: string) {
  const container = Array.from(document.querySelectorAll("label")).find((element) => element.textContent?.trimStart().startsWith(label));
  if (!container?.querySelector("input, textarea")) throw new Error(`缺少字段 ${label}`);
  return container.querySelector("input, textarea")!;
}
beforeEach(() => {
  vi.clearAllMocks(); client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.index.mockResolvedValue({ items: [project], total: 26, page: 1, page_size: 25, summary: { total_projects: 26, executable_projects: 17, active_works: 48, pending_requests: 9 } });
  vi.mocked(executionApi.getProjectExecutionRecords).mockResolvedValue({ items: [], total: 0, status_counts: {}, page: 1, page_size: 20 });
  mocks.project.mockResolvedValue(detail); mocks.works.mockResolvedValue([]); mocks.requests.mockResolvedValue([]); mocks.get.mockResolvedValue({ data: [] });
  mocks.operation.mockResolvedValue({ id: 1, status: "WAITING_APPROVAL", preview: {}, result: {} });
});

it("restores list filters from URL and renders full-match statistics", async () => {
  mount(<ProjectsView bootstrap={bootstrap} onWork={vi.fn()} />, "/projects?project_q=服务&project_status=READY&project_page=2");
  await screen.findByRole("button", { name: "客户服务系统" });
  expect(mocks.index).toHaveBeenCalledWith("服务", "READY", 2);
  expect(screen.getByRole("textbox", { name: "搜索项目" })).toHaveValue("服务");
  expect(screen.getByText("48")).toBeVisible();
  expect(screen.getByText("17")).toBeVisible();
  expect(screen.getByText("26")).toBeVisible();
});

it("restores detail tabs on back and forward without losing list context", async () => {
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />, "/projects/7?project_q=服务&project_page=2");
  await screen.findByRole("heading", { name: "项目概览" });
  fireEvent.click(screen.getByRole("button", { name: "设置" }));
  fireEvent.click(screen.getByRole("button", { name: "授权范围" }));
  expect(await screen.findByText("精确域名")).toBeVisible();
  expect(screen.getByLabelText("当前位置")).toHaveTextContent("project_page=2&tab=scope");
  fireEvent.click(screen.getByRole("button", { name: "资源额度" }));
  fireEvent.click(screen.getByRole("button", { name: "历史返回" }));
  expect(await screen.findByText("精确域名")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "历史前进" }));
  expect(await screen.findByRole("heading", { name: "资源额度" })).toBeVisible();
});

it("shows only project token usage in the overview", async () => {
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />);
  const usage = await screen.findByRole("button", { name: "123" });
  expect(usage).toBeVisible();
  expect(screen.queryByText("7,123")).toBeNull();
  fireEvent.click(usage);
  expect(await screen.findByRole("heading", { name: "资源额度" })).toBeVisible();
});

it("preserves an edited scope during background refresh and confirms discard", async () => {
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />, "/projects/7?tab=scope");
  fireEvent.click(await screen.findByRole("button", { name: "调整范围" }));
  expect(field("允许目标")).toHaveValue("=api.example.test | 443");
  fireEvent.change(field("允许目标"), { target: { value: "=new.example.test | 8443" } });
  act(() => client.setQueryData(["projects", 1, 7, "detail"], { ...detail, scope: { ...detail.scope, version: 2 } }));
  expect(field("允许目标")).toHaveValue("=new.example.test | 8443");
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(await screen.findByRole("alertdialog")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "继续编辑" }));
  expect(field("允许目标")).toHaveValue("=new.example.test | 8443");
  mocks.operation.mockRejectedValueOnce(new Error("网络中断"));
  fireEvent.click(screen.getByRole("button", { name: "预览范围变更" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "预览范围变更" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "预览范围变更" }));
  await waitFor(() => expect(mocks.operation).toHaveBeenCalledTimes(2));
  expect(mocks.operation.mock.calls[0]).toEqual(mocks.operation.mock.calls[1]);
});

it("removes stale project content when access is revoked", async () => {
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />);
  await screen.findByRole("heading", { name: "客户服务系统", level: 1 });
  mocks.project.mockRejectedValue({ response: { status: 403, data: { detail: "项目访问已撤销" } } });
  await act(async () => { await client.invalidateQueries({ queryKey: ["projects", 1, 7, "detail"] }); });
  await waitFor(() => expect(screen.queryByRole("heading", { name: "客户服务系统", level: 1 })).toBeNull());
  expect(screen.getByRole("alert")).toHaveTextContent("项目访问已撤销");
});

it("saves the complete creation draft and enters its project", async () => {
  const selected = vi.fn(); mocks.operation.mockResolvedValue({ status: "COMPLETED", result: { data: { project_id: 8 } } });
  mount(<ProjectHub bootstrap={bootstrap} onWork={vi.fn()} onRefresh={vi.fn()} onSelect={selected} />, "/projects");
  fireEvent.click(screen.getByRole("button", { name: "创建项目" }));
  fireEvent.change(field("项目名称"), { target: { value: "项目草稿" } });
  fireEvent.change(field("业务用途"), { target: { value: "上线前检查" } });
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  expect(await screen.findByText("请输入业务负责人")).toBeVisible();
  fireEvent.change(field("业务负责人"), { target: { value: "业务团队" } });
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  fireEvent.change(field("最终授权目标"), { target: { value: "=api.example.test" } });
  fireEvent.change(field("排除目标"), { target: { value: "https://api.example.test/private" } });
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => expect(selected).toHaveBeenCalledWith(8));
  expect(mocks.operation).toHaveBeenCalledWith("project_draft_create", expect.objectContaining({ name: "项目草稿", targets: ["=api.example.test"], denied_targets: ["https://api.example.test/private"] }), expect.any(String));
});

it.each(["/projects"])("opens the newly approved project from %s", async (base) => {
  const request: WorkRequest = {
    id: 42,
    kind: "PROJECT",
    title: "新项目申请",
    reason: "客户门户上线评审",
    payload: { targets: ["https://portal.example.test/"], business_owner: "业务团队" },
    requester_id: 2,
    can_decide: true,
    project_id: null,
    status: "PENDING",
    decision_reason: null,
    created_at: "2026-10-01T00:00:00Z",
  };
  const preview: WorkAction = {
    id: 91,
    operation: "request_decide",
    status: "WAITING_APPROVAL",
    resource_version: "v1",
    preview: { before: request, after: { request_id: request.id, approve: true } },
    result: {},
  };
  const approvedProject = { ...project, id: 83, name: "客户门户" };
  mocks.requests.mockResolvedValue([request]);
  mocks.operation.mockResolvedValue(preview);
  mocks.decision.mockResolvedValueOnce({
    ...preview,
    status: "COMPLETED",
    result: { data: { id: request.id, status: "APPROVED", project_id: approvedProject.id } },
  });
  mocks.project.mockResolvedValue({ ...detail, project: approvedProject });
  const onRefresh = vi.fn();
  const onWork = vi.fn();
  const entry = `${base}?view=approvals&request_status=PENDING`;
  mount(<ProjectHub bootstrap={bootstrap} onRefresh={onRefresh} onWork={onWork} />, entry);

  fireEvent.click(await screen.findByRole("button", { name: "审核并核定范围" }));
  fireEvent.click(screen.getByRole("button", { name: "预览批准结果" }));
  const confirm = await screen.findByRole("button", { name: "确认批准并生效" });
  expect(screen.getByLabelText("当前位置")).toHaveTextContent(entry);
  expect(mocks.project).not.toHaveBeenCalled();
  fireEvent.click(confirm);

  expect(await screen.findByRole("heading", { name: approvedProject.name, level: 1 })).toBeVisible();
  expect(screen.getByLabelText("当前位置")).toHaveTextContent(`${base}/${approvedProject.id}?view=approvals`);
  expect(mocks.project).toHaveBeenCalledWith(approvedProject.id);
  expect(mocks.decision).toHaveBeenCalledWith(preview, true);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onRefresh).toHaveBeenCalledOnce();
  expect(onWork).not.toHaveBeenCalled();
});

it("scopes project requests and preselects their project", async () => {
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />, "/projects/7?tab=requests");
  fireEvent.click(await screen.findByRole("button", { name: "申请增加范围" }));
  expect(mocks.requests).toHaveBeenCalledWith(7);
  expect(screen.queryByRole("combobox", { name: "所属项目" })).toBeNull();
  expect(screen.getByRole("dialog")).toBeVisible();
});


it("keeps workbench execution links inside /chat/execution-runs even for administrators", async () => {
  vi.mocked(executionApi.getProjectExecutionRecords).mockResolvedValue({ items: [{ id: 9, project_id: 7, name: "真实执行记录", target: "https://api.example.test", status: "IN_PROGRESS" }], total: 1, status_counts: { IN_PROGRESS: 1 }, page: 1, page_size: 20 });
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />, "/projects/7?tab=executions");
  const record = await screen.findByRole("link", { name: "真实执行记录" });
  expect(record).toHaveAttribute("href", "/chat/execution-runs/9");
  expect(screen.getByRole("link", { name: "执行详情" })).toHaveAttribute("href", "/chat/execution-runs/9");
  expect(screen.getByRole("button", { name: "执行记录" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("button", { name: "工作" })).toBeNull();
});


it("keeps workbench project list and detail navigation inside its route namespace", async () => {
  mount(<ProjectHub bootstrap={bootstrap} onRefresh={vi.fn()} onWork={vi.fn()} />, "/projects?project_q=服务");
  fireEvent.click(await screen.findByRole("button", { name: "客户服务系统" }));
  expect(await screen.findByRole("heading", { name: "项目概览" })).toBeVisible();
  expect(decodeURI(screen.getByLabelText("当前位置").textContent!)).toBe("/projects/7?project_q=服务");
  fireEvent.click(screen.getByRole("button", { name: "← 项目列表" }));
  expect(await screen.findByRole("textbox", { name: "搜索项目" })).toHaveValue("服务");
  expect(decodeURI(screen.getByLabelText("当前位置").textContent!)).toBe("/projects?project_q=服务");
});


it("opens project inventory from a direct link and clears asset filters when leaving", async () => {
  const inventory: HostInventory = { hosts: [], verified_hosts: 0, address_records: 2 };
  mocks.get.mockImplementation(async (url: string) => ({
    data: url === `/api/copilot/projects/${project.id}/hosts` ? inventory : [],
  }));
  mount(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />, "/projects/7?tab=assets&asset_page=3&asset_q=api&project_page=2");
  expect(await screen.findByRole("heading", { name: "项目资产" })).toBeVisible();
  expect(await screen.findByRole("heading", { name: "已验证主机 0" })).toBeVisible();
  expect(screen.getByRole("button", { name: "项目资产" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("textbox", { name: "搜索项目资产" })).toHaveValue("api");
  fireEvent.click(screen.getByRole("button", { name: "概览" }));
  expect(await screen.findByRole("heading", { name: "项目概览" })).toBeVisible();
  expect(screen.getByLabelText("当前位置")).toHaveTextContent("project_page=2");
  expect(screen.getByLabelText("当前位置")).not.toHaveTextContent("asset_page");
  fireEvent.click(screen.getByRole("button", { name: "全部资产" }));
  expect(await screen.findByRole("heading", { name: "项目资产" })).toBeVisible();
});
