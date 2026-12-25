import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfirmProvider } from "../../ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProjectsView } from "./ChatViews";
import WorkDetail from "./WorkDetail";
import ProjectExecutionDialog from "./ProjectExecutionDialog";
import type { ProjectDetail, WorkBootstrap, WorkSnapshot } from "../../api/chat";

// Portal 弹窗 + 富 label(星号/hint span)的统一查询:textContent 以目标词开头的 label 关联 input。
function fieldInput(label: string): HTMLInputElement {
  const elements = Array.from(document.querySelectorAll("label"));
  const target = elements.find((element) => (element.textContent ?? "").trimStart().startsWith(label));
  if (!target) throw new Error(`label not found: ${label}`);
  const input = target.querySelector("input, textarea, select");
  if (!input) throw new Error(`input not found under label: ${label}`);
  return input as HTMLInputElement;
}


function waitLabel(label: string) {
  return screen.getByLabelText(label);
}
vi.mock("../../api/projectExecutionRecords", () => ({ getProjectExecutionRecords: vi.fn().mockResolvedValue({ items: [], total: 0, status_counts: {} }), executionRecordUrl: (id: number, inConsole = false) => inConsole ? `/tasks/${id}` : `/chat/execution-runs/${id}` }));

vi.mock("../../api/projectAssets", () => ({ getProjectAssets: vi.fn().mockResolvedValue({ items: [], total: 0, summary: { total: 0, by_type: {}, by_status: {} } }) }));

const mocks = vi.hoisted(() => ({ get: vi.fn(), getProject: vi.fn(), index: vi.fn(), works: vi.fn(), create: vi.fn(), operation: vi.fn(), work: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { get: mocks.get } }));
vi.mock("../../api/chat", () => ({ listProjectRequests: async () => (await mocks.get()).data, getProject: mocks.getProject, getProjectIndex: mocks.index, listWorks: mocks.works,
  createWork: mocks.create, performOperation: mocks.operation, getWork: mocks.work, decideAction: vi.fn() }));
const project = { id: 7, name: "客户服务系统", status: "ACTIVE", member_role: "manager", can_manage_authorization: true,
  business_owner: "业务负责人", execution_access: { allowed: true, reasons: [] }, work_count: 1, active_work_count: 1, pending_request_count: 0 };
const detail = { project, scope: { version: 1, enabled: true, rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "customer.example.test" }], denied: [] } },
  tasks: [], assets: [], cases: [], reports: [], monitors: [] } as ProjectDetail;
const bootstrap = { user: { id: 1, role: "admin", workbench_capabilities: ["work.execute"] }, projects: [project], operations: [{ name: "project_scope_update" }] } as unknown as WorkBootstrap;
const created = { id: 51, project_id: 7, status: "QUEUED", spec: { name: "上线快扫", kind: "SRC", stop_at_control: true }, tasks: [], environments: [], events: [] } as unknown as WorkSnapshot;
const createClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
let queryClient = createClient();
function wrap(children: React.ReactNode) { return <MemoryRouter><QueryClientProvider client={queryClient}><ConfirmProvider>{children}</ConfirmProvider></QueryClientProvider></MemoryRouter>; }
beforeEach(() => { queryClient = createClient(); vi.clearAllMocks(); mocks.getProject.mockResolvedValue(detail); mocks.index.mockResolvedValue({ items: [project], total: 1, page: 1, page_size: 25, summary: { total_projects: 1, executable_projects: 1, active_works: 1, pending_requests: 0 } });
  mocks.works.mockResolvedValue([]); mocks.get.mockResolvedValue({ data: [] }); mocks.create.mockResolvedValue(created); });
afterEach(cleanup);

it("creates a bounded SRC batch work through the shared work API", async () => {
  render(wrap(<ProjectExecutionDialog project={project} onClose={vi.fn()} onStarted={vi.fn()} />));
  fireEvent.click(await screen.findByText("SRC 漏洞挖掘"));
  fireEvent.click(screen.getByText("点到为止合规边界（stop_at_control）"));
  fireEvent.change(fieldInput("工作名称"), { target: { value: "上线快扫" } });
  fireEvent.change(fieldInput("授权目标"), { target: { value: "https://customer.example.test/a\nhttps://customer.example.test/b" } });
  fireEvent.change(fieldInput("目标与验收要求"), { target: { value: "验证可报告漏洞" } });
  expect(mocks.create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "创建工作" }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
    project_id: 7, kind: "SRC", stop_at_control: true, targets: ["https://customer.example.test/a", "https://customer.example.test/b"], cadence: { mode: "ONCE", interval_seconds: null },
  }), expect.any(String)));
});

it("reuses one idempotency key after a network error", async () => {
  mocks.create.mockRejectedValueOnce(new Error("connection interrupted"));
  render(wrap(<ProjectExecutionDialog project={project} onClose={vi.fn()} onStarted={vi.fn()} />));
  fireEvent.change(fieldInput("工作名称"), { target: { value: "检查" } });
  fireEvent.change(fieldInput("授权目标"), { target: { value: "https://customer.example.test" } });
  fireEvent.change(fieldInput("目标与验收要求"), { target: { value: "检查上线风险" } });
  fireEvent.click(screen.getByRole("button", { name: "创建工作" }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "创建工作" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "创建工作" }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
  expect(mocks.create.mock.calls[1]).toEqual(mocks.create.mock.calls[0]);
});

it("shows the compact project table and server authorization reason", async () => {
  render(wrap(<ProjectsView bootstrap={bootstrap} onWork={vi.fn()} />));
  expect(await screen.findByRole("columnheader", { name: "授权状态" })).toBeVisible();
  expect(await screen.findByRole("button", { name: "客户服务系统" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "查看项目 →" }));
  expect(await screen.findByRole("heading", { name: "客户服务系统", level: 1 })).toBeVisible();
  expect(screen.getByRole("button", { name: "发起对话" })).toBeEnabled();
  fireEvent.keyDown(screen.getByRole("button", { name: "高级操作" }), { key: "Enter" });
  expect(await screen.findByRole("menuitem", { name: "新建工作" })).not.toHaveAttribute("aria-disabled", "true");
});

it("disables launch when the server denies execution while retaining scope review", async () => {
  mocks.getProject.mockResolvedValue({ ...detail, project: { ...project, execution_access: { allowed: false, reasons: ["授权有效期已结束"] } } });
  render(wrap(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />));
  await screen.findByRole("button", { name: "高级操作" });
  fireEvent.keyDown(screen.getByRole("button", { name: "高级操作" }), { key: "Enter" });
  expect(await screen.findByRole("menuitem", { name: "新建工作" })).toHaveAttribute("aria-disabled", "true");
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(screen.getAllByText("授权有效期已结束").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "设置" }));
  fireEvent.click(screen.getByRole("button", { name: "授权范围" }));
  expect(screen.getByText("精确域名")).toBeVisible();
  expect(screen.getByText("customer.example.test")).toBeVisible();
});

it("ignores an outdated project response after navigation", async () => {
  let resolveOld: (value: ProjectDetail) => void = () => {};
  mocks.getProject.mockImplementation((id: number) => id === 7 ? new Promise<ProjectDetail>((resolve) => { resolveOld = resolve; }) : Promise.resolve({ ...detail, project: { ...project, id: 8, name: "支付系统" } }));
  const { rerender } = render(wrap(<ProjectsView bootstrap={bootstrap} initialProjectId={7} onWork={vi.fn()} />));
  rerender(wrap(<ProjectsView bootstrap={bootstrap} initialProjectId={8} onWork={vi.fn()} />));
  expect(await screen.findByRole("heading", { name: "支付系统", level: 1 })).toBeVisible();
  resolveOld(detail);
  await waitFor(() => expect(screen.queryByRole("heading", { name: "客户服务系统", level: 1 })).toBeNull());
});


it("rejects a work deep link that belongs to another project", async () => {
  mocks.work.mockResolvedValue({ ...created, project_id: 8 });
  render(wrap(<WorkDetail id={51} expectedProjectId={7} onBack={vi.fn()} />));
  expect(await screen.findByRole("alert")).toHaveTextContent("此工作不属于当前项目");
  expect(screen.getByRole("button", { name: "返回工作列表" })).toBeVisible();
});

it("submits internal_pentest and internal_scope_cidrs when creating a PENTEST work", async () => {
  render(wrap(<ProjectExecutionDialog project={project} onClose={vi.fn()} onStarted={vi.fn()} />));
  fireEvent.click(await screen.findByText("渗透测试"));
  fireEvent.change(fieldInput("工作名称"), { target: { value: "内网横向渗透" } });
  fireEvent.change(fieldInput("授权目标"), { target: { value: "10.10.0.5" } });
  fireEvent.change(fieldInput("目标与验收要求"), { target: { value: "抵达核心网段" } });
  fireEvent.click(screen.getByLabelText(/启用内网渗透模式/));
  fireEvent.change(fieldInput("额外授权内网网段"), { target: { value: "999.0.0.1/24" } });
  fireEvent.click(screen.getByRole("button", { name: "创建工作" }));
  expect(mocks.create).not.toHaveBeenCalled();

  fireEvent.change(fieldInput("额外授权内网网段"), { target: { value: "10.20.0.0/16\n172.16.1.0/24" } });
  fireEvent.click(screen.getByRole("button", { name: "创建工作" }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
    kind: "PENTEST",
    internal_pentest: true,
    internal_scope_cidrs: ["10.20.0.0/16", "172.16.1.0/24"],
  }), expect.any(String)));
});
