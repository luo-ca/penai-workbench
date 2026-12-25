import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfirmProvider } from "../../ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ProjectHub from "./ProjectHub";
import type { WorkBootstrap, WorkRequest } from "../../api/chat";

// Portal 弹窗 + 富 label(星号/hint span)的统一查询:textContent 以目标词开头的 label 关联 input。
function fieldInput(label: string): HTMLInputElement {
  const elements = Array.from(document.querySelectorAll("label"));
  const target = elements.find((element) => (element.textContent ?? "").trimStart().startsWith(label));
  if (!target) throw new Error(`label not found: ${label}`);
  const input = target.querySelector("input, textarea, select");
  if (!input) throw new Error(`input not found under label: ${label}`);
  return input as HTMLInputElement;
}

vi.mock("../../api/projectExecutionRecords", () => ({ getProjectExecutionRecords: vi.fn().mockResolvedValue({ items: [], total: 0, status_counts: {} }), executionRecordUrl: (id: number, inConsole = false) => inConsole ? `/tasks/${id}` : `/chat/execution-runs/${id}` }));

vi.mock("../../api/projectAssets", () => ({ getProjectAssets: vi.fn().mockResolvedValue({ items: [], total: 0, summary: { total: 0, by_type: {}, by_status: {} } }) }));

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), getProject: vi.fn(), index: vi.fn(), works: vi.fn(), operation: vi.fn(), decision: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock("../../api/chat", () => ({ listProjectRequests: async () => (await mocks.get()).data, getProject: mocks.getProject, getProjectIndex: mocks.index, listWorks: mocks.works,
  performOperation: mocks.operation, decideAction: mocks.decision }));
const bootstrap = { user: { id: 2, workbench_capabilities: ["work.execute"] }, projects: [{ id: 7, name: "客户服务系统", status: "ACTIVE", member_role: "operator", can_manage_authorization: false }], operations: [{ name: "request_submit" }], can_administer: false } as unknown as WorkBootstrap;
const approved = { id: 3, requester_id: 2, title: "客户服务系统", kind: "PROJECT", reason: "检查上线风险并每周复测", status: "APPROVED", project_id: 7, decision_reason: null, created_at: "2026-10-24T00:00:00Z", payload: { targets: [], approved_targets: ["=customer.example.test"], business_owner: "业务负责人" } } as WorkRequest;
beforeEach(() => { vi.clearAllMocks(); mocks.get.mockResolvedValue({ data: [] }); mocks.post.mockResolvedValue({ data: {} }); mocks.index.mockResolvedValue({ items: bootstrap.projects, total: 1, page: 1, page_size: 25, summary: { total_projects: 1, executable_projects: 1, active_works: 1, pending_requests: 0 } }); mocks.works.mockResolvedValue([]); mocks.operation.mockResolvedValue({ id: 1, status: "WAITING_APPROVAL", preview: {}, result: {} }); mocks.getProject.mockResolvedValue({ project: bootstrap.projects[0], scope: { version: 2, rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "customer.example.test" }], denied: [] } }, tasks: [], assets: [], cases: [], reports: [], monitors: [] }); });
afterEach(cleanup);
function mount(data = bootstrap, onWork = vi.fn()) { render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><ProjectHub bootstrap={data} onRefresh={vi.fn()} onWork={onWork} /></ConfirmProvider></QueryClientProvider></MemoryRouter>); return onWork; }
it("lets employees describe a business project without selecting a technical type or knowing targets", async () => {
  mount(); fireEvent.click(screen.getByRole("button", { name: "申请项目或范围" }));
  await waitFor(() => fieldInput("已知目标"));
  expect(screen.queryByText("工作类型")).toBeNull();
  expect(screen.queryByRole("option", { name: "安全运营" })).toBeNull();
  fireEvent.change(fieldInput("项目名称"), { target: { value: "客户服务系统" } });
  fireEvent.change(fieldInput("希望完成的工作"), { target: { value: "检查上线风险并每周复测" } });
  fireEvent.click(screen.getByRole("button", { name: "提交申请" }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/api/copilot/requests", expect.objectContaining({ title: "客户服务系统", reason: "检查上线风险并每周复测", targets: [] })));
  expect(mocks.post.mock.calls[0][1]).not.toHaveProperty("project_type");
  expect(mocks.post.mock.calls[0][1]).not.toHaveProperty("work_type");
});
it("resumes the original business purpose after approval without asking the employee to retype it", async () => {
  mocks.get.mockResolvedValue({ data: [approved] }); const work = mount();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "我的申请" }));
  fireEvent.click(await screen.findByRole("button", { name: "继续本次需求 →" }));
  expect(work).toHaveBeenCalledWith(7, approved.reason);
});
it("preserves exact-host authorization when an administrator edits scope", async () => {
  mount({ ...bootstrap, can_administer: true, operations: [{ name: "project_scope_update" }] as WorkBootstrap["operations"], projects: [{ ...bootstrap.projects[0], member_role: "manager", can_manage_authorization: true }] });
  mocks.getProject.mockResolvedValue({ project: { ...bootstrap.projects[0], member_role: "manager", can_manage_authorization: true }, scope: { version: 2, enabled: true, rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "customer.example.test" }], denied: [] } }, tasks: [], assets: [], cases: [], reports: [], monitors: [] });
  fireEvent.click(await screen.findByRole("button", { name: "客户服务系统" }));
  fireEvent.click(await screen.findByRole("button", { name: "设置" }));
  fireEvent.click(screen.getByRole("button", { name: "授权范围" }));
  fireEvent.click(screen.getByRole("button", { name: "调整范围" }));
  const allowed = await waitFor(() => fieldInput("允许目标")); expect(allowed).toHaveValue("=customer.example.test");
  fireEvent.click(screen.getByRole("button", { name: "预览范围变更" }));
  await waitFor(() => expect(mocks.operation).toHaveBeenCalledWith("project_scope_update", { project_id: 7, targets: ["=customer.example.test"], denied_targets: [] }, expect.any(String)));
});

it("exposes managed applications to a limited administrator inside the workbench", async () => {
  mocks.get.mockResolvedValue({ data: [{ ...approved, id: 8, status: "PENDING", can_decide: true }] });
  mount({ ...bootstrap, user: { ...bootstrap.user, id: 4 }, can_administer: true, operations: [{ name: "request_decide" }] as WorkBootstrap["operations"] });
  fireEvent.mouseDown(screen.getByRole("tab", { name: /申请审批/ }));
  expect(await screen.findByRole("button", { name: "审核并核定范围" })).toBeVisible();
});

it("creates an administrator project after a single preview confirmation and opens its detail", async () => {
  mocks.decision.mockResolvedValue({ id: 1, status: "COMPLETED", result: { data: { project_id: 8 } } });
  mocks.getProject.mockResolvedValue({ project: { id: 8, name: "渗透测试项目", status: "ACTIVE" }, tasks: [], assets: [], cases: [], reports: [], monitors: [] });
  mount({ ...bootstrap, projects: [], can_administer: true, operations: [{ name: "project_create" }, { name: "project_budget_update" }] as WorkBootstrap["operations"] });
  fireEvent.click(screen.getByRole("button", { name: "创建项目" }));
  fireEvent.change(await waitFor(() => fieldInput("项目名称")), { target: { value: "渗透测试项目" } });
  fireEvent.change(fieldInput("业务用途"), { target: { value: "检查上线安全风险" } });
  fireEvent.change(fieldInput("业务负责人"), { target: { value: "系统负责人" } });
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  fireEvent.change(await waitFor(() => fieldInput("最终授权目标")), { target: { value: "https://service.example.test" } });
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  await screen.findByLabelText("项目成员");
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  fireEvent.click(await screen.findByRole("button", { name: "检查并启用" }));
  await waitFor(() => expect(mocks.operation).toHaveBeenCalledWith("project_create", expect.objectContaining({
    name: "渗透测试项目", business_owner: "系统负责人", targets: ["https://service.example.test"],
  }), expect.any(String)));
  expect(mocks.decision).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "确认执行" }));
  await waitFor(() => expect(mocks.getProject).toHaveBeenCalledWith(8));
  expect(mocks.decision).toHaveBeenCalledTimes(1);
});

it("does not offer project creation without the corresponding operation grant", () => {
  mount({ ...bootstrap, can_administer: true });
  expect(screen.queryByRole("button", { name: "创建项目" })).toBeNull();
});

it("keeps each project tab's filters in the page header", async () => {
  mount();
  const search = await screen.findByRole("textbox", { name: "搜索项目" });
  expect(search.closest("[data-page-header-controls]")).not.toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "我的申请" }));
  const requestStatus = await screen.findByRole("combobox", { name: "筛选申请状态" });
  expect(requestStatus.closest("[data-page-header-controls]")).not.toBeNull();
  expect(screen.queryByRole("textbox", { name: "搜索项目" })).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "全部项目" }));
  expect((await screen.findByRole("textbox", { name: "搜索项目" })).closest("[data-page-header-controls]")).not.toBeNull();
  expect(screen.queryByRole("combobox", { name: "筛选申请状态" })).toBeNull();
});

it("does not expose removed SRC 一键开局 button", () => {
  mount({ ...bootstrap, can_administer: true, operations: [{ name: "project_create" }] as WorkBootstrap["operations"] });
  expect(screen.queryByRole("button", { name: /SRC 一键开局/i })).toBeNull();
});
