import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import * as executions from "../../api/projectExecutionRecords";
import ProjectExecutionRecords from "./ProjectExecutionRecords";

const record = { id: 19, project_id: 7, name: "真实执行任务", target: "https://example.test/", status: "IN_PROGRESS" };
const data = { items: [record], total: 105, status_counts: { IN_PROGRESS: 2, PENDING: 103 }, page: 1, page_size: 20 };
const clients: QueryClient[] = [];
afterEach(() => { clients.forEach((client) => client.clear()); clients.length = 0; vi.restoreAllMocks(); });
function mount(path = "/projects/7?tab=executions") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client);
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><ProjectExecutionRecords projectId={7} actorId={2} /></MemoryRouter></QueryClientProvider>);
  return client;
}
it("opens workbench execution details directly when inside the workbench project workspace", async () => {
  vi.spyOn(executions, "getProjectExecutionRecords").mockResolvedValue(data);
  mount();
  expect(await screen.findByRole("link", { name: "真实执行任务" })).toHaveAttribute("href", "/chat/execution-runs/19");
  expect(screen.getByRole("link", { name: "执行详情" })).toHaveAttribute("href", "/chat/execution-runs/19");
  expect(screen.getByRole("link", { name: "本次成果" })).toHaveAttribute("href", "/projects/7?tab=results&task_id=19");
});
it("restores pagination and resets it after a status change", async () => {
  const get = vi.spyOn(executions, "getProjectExecutionRecords").mockResolvedValue(data);
  mount("/projects/7?tab=executions&execution_page=3");
  expect(await screen.findByRole("link", { name: "真实执行任务" })).toHaveAttribute("href", "/chat/execution-runs/19");
  expect(get).toHaveBeenCalledWith(7, { q: "", status: "", page: 3, page_size: 20 });
  fireEvent.change(screen.getByLabelText("执行状态"), { target: { value: "PENDING" } });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "PENDING", page: 1 })));
});
it("removes cached project execution records after access is revoked", async () => {
  const get = vi.spyOn(executions, "getProjectExecutionRecords").mockResolvedValue(data);
  const client = mount();
  await screen.findByRole("link", { name: "真实执行任务" });
  get.mockRejectedValue({ response: { status: 403, data: { detail: "项目访问已撤销" } } });
  await act(async () => { await client.invalidateQueries({ queryKey: ["projects", 2, 7, "execution-runs"] }); });
  expect(await screen.findByRole("alert")).toHaveTextContent("项目访问已撤销");
  expect(screen.queryByRole("link", { name: "真实执行任务" })).toBeNull();
});
