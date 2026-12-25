import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import * as inventory from "../../api/projectAssets";
import type { ProjectDetail } from "../../api/chat";
import type { Asset } from "../../api/types";
import ProjectAssets from "./ProjectAssets";
import ProjectOverview from "./ProjectOverview";

vi.mock("../HostInventoryPanel", () => ({ default: () => null }));

vi.mock("../../api/projectExecutionRecords", () => ({ getProjectExecutionRecords: vi.fn().mockResolvedValue({ items: [], total: 0, status_counts: {} }), executionRecordUrl: (id: number, inConsole = false) => inConsole ? `/tasks/${id}` : `/chat/execution-runs/${id}` }));

const asset = { id: 12, project_id: 7, asset_type: "DOMAIN", display_value: "api.example.test", canonical_key: "domain:api.example.test", status: "ACTIVE", source: "已授权采集", tags: ["业务入口"], service_count: 2, endpoint_count: 8, finding_count: 3 } as Asset;
const page = { items: [asset], total: 106, page: 1, page_size: 20, summary: { total: 106, by_type: { DOMAIN: 105, URL: 1 }, by_status: { ACTIVE: 106 } } };
const detail = { project: { id: 7, name: "业务项目", member_role: "viewer", status: "ACTIVE", work_count: 2, active_work_count: 1, execution_access: { allowed: false, reasons: ["尚未获得执行权限"] }, budget_sources: { project: { used_tokens: 123, limits: {}, remaining_tokens: null } } }, tasks: [], assets: [], cases: [], reports: [], monitors: [], materials: [], scope: { version: 2, enabled: true, rules: { allowed: [{ kind: "DOMAIN_EXACT", value: "api.example.test" }] } } } as ProjectDetail;
const clients: QueryClient[] = [];
afterEach(() => { clients.forEach((client) => client.clear()); clients.length = 0; vi.restoreAllMocks(); });
function mount(node: React.ReactNode, path = "/projects/7?tab=assets") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client);
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{node}</MemoryRouter></QueryClientProvider>);
}

it("uses the complete project asset total in overview and navigates to inventory", async () => {
  vi.spyOn(inventory, "getProjectAssets").mockResolvedValue(page);
  const navigate = vi.fn();
  mount(<ProjectOverview detail={detail} actorId={2} onNavigate={navigate} onOpenExecution={vi.fn()} />);
  await screen.findByText("api.example.test");
  const metric = screen.getByRole("button", { name: "106项目资产 · 主机/服务" });
  fireEvent.click(metric);
  expect(navigate).toHaveBeenCalledWith("assets");
  expect(screen.getByText("尚未获得执行权限")).toBeVisible();
});

it("restores asset filters and pagination and expands asset facts inline", async () => {
  const get = vi.spyOn(inventory, "getProjectAssets").mockResolvedValue(page);
  vi.spyOn(inventory, "getProjectAssetChanges").mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 });
  mount(<ProjectAssets projectId={7} actorId={2} onScope={vi.fn()} />, "/projects/7?tab=assets&asset_page=3&asset_type=DOMAIN&asset_status=ACTIVE");
  await screen.findByRole("button", { name: "api.example.test" });
  expect(get).toHaveBeenCalledWith(7, { q: "", asset_type: "DOMAIN", status: "ACTIVE", page: 3, page_size: 20 });
  fireEvent.click(screen.getByRole("button", { name: "api.example.test" }));
  expect(screen.getByRole("region", { name: "资产 #12详情" })).toHaveTextContent("domain:api.example.test");
  expect(screen.getByRole("region", { name: "资产 #12详情" })).toHaveTextContent("业务入口");
  fireEvent.click(screen.getByRole("button", { name: "下一页" }));
  await waitFor(() => expect(get).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 4 })));
});

it("searches the whole inventory and resets pagination", async () => {
  const get = vi.spyOn(inventory, "getProjectAssets").mockResolvedValue(page);
  mount(<ProjectAssets projectId={7} actorId={2} onScope={vi.fn()} />, "/projects/7?tab=assets&asset_page=3");
  await screen.findByText("api.example.test");
  fireEvent.change(screen.getByLabelText("搜索项目资产"), { target: { value: "api" } });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith(7, expect.objectContaining({ q: "api", page: 1 })));
});

it("opens change history from the badge and shows actual before/after fields", async () => {
  vi.spyOn(inventory, "getProjectAssets").mockResolvedValue({ ...page, items: [{ ...asset, latest_change: { change_type: "SERVICE_CHANGED" } }] });
  const changes = vi.spyOn(inventory, "getProjectAssetChanges").mockResolvedValue({ items: [{
    id: 81, change_type: "SERVICE_CHANGED", service_id: 3,
    before: { port: 8443, product: "gateway", version: "1.0", tls: { enabled: false } },
    after: { port: 8443, product: "gateway", version: "2.0", tls: { enabled: true } },
  }], total: 11, page: 1, page_size: 10 });
  mount(<ProjectAssets projectId={7} actorId={2} onScope={vi.fn()} />);
  const badge = await screen.findByRole("button", { name: "查看资产变更：服务变化" });
  expect(changes).not.toHaveBeenCalled();
  fireEvent.click(badge);
  const history = await screen.findByRole("region", { name: "资产变更记录" });
  await within(history).findByText("1.0");
  expect(within(history).getByText("2.0")).toBeVisible();
  expect(within(history).getByText("tls / enabled")).toBeVisible();
  expect(within(history).queryByRole("rowheader", { name: "端口" })).not.toBeInTheDocument();
  expect(changes).toHaveBeenCalledWith(7, 12, 1);
  fireEvent.click(within(history).getByRole("button", { name: "下一页" }));
  await waitFor(() => expect(changes).toHaveBeenLastCalledWith(7, 12, 2));
});

it("labels new services as asset changes and does not invent missing old values", async () => {
  vi.spyOn(inventory, "getProjectAssets").mockResolvedValue({ ...page, items: [{ ...asset, latest_change: { change_type: "NEW_SERVICE" } }] });
  vi.spyOn(inventory, "getProjectAssetChanges").mockResolvedValue({ items: [{ id: 82, change_type: "NEW_SERVICE", before: null, after: { port: 9443 } }], total: 1, page: 1, page_size: 10 });
  mount(<ProjectAssets projectId={7} actorId={2} onScope={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "查看资产变更：新增服务" }));
  const history = await screen.findByRole("region", { name: "资产变更记录" });
  expect(await within(history).findByText("9443")).toBeVisible();
  expect(within(history).getByText("未记录变更前快照，以下展示变更后记录。")).toBeVisible();
  expect(screen.queryByText("新发现")).not.toBeInTheDocument();
});

it("reports history failures with a retry instead of an empty history", async () => {
  vi.spyOn(inventory, "getProjectAssets").mockResolvedValue(page);
  vi.spyOn(inventory, "getProjectAssetChanges").mockRejectedValue(new Error("变更服务暂不可用"));
  mount(<ProjectAssets projectId={7} actorId={2} onScope={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "api.example.test" }));
  const history = await screen.findByRole("region", { name: "资产变更记录" });
  expect(await within(history).findByRole("alert")).toHaveTextContent("变更服务暂不可用");
  expect(within(history).queryByText("暂无资产变更记录。")).not.toBeInTheDocument();
});

it("does not present failed inventory reads as zero assets", async () => {
  vi.spyOn(inventory, "getProjectAssets").mockRejectedValue(new Error("资产接口不可用"));
  mount(<ProjectOverview detail={detail} actorId={2} onNavigate={vi.fn()} onOpenExecution={vi.fn()} />);
  const area = screen.getByRole("heading", { name: "资产概况" }).closest("section")!;
  expect(await within(area).findByRole("alert")).toHaveTextContent("资产接口不可用");
  expect(within(area).queryByText("暂无项目资产")).not.toBeInTheDocument();
});
