import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import api from "../../api/client";
import AgentsTab from "./AgentsTab";
import IntentsTab from "./IntentsTab";
import TraceTab from "./TraceTab";

function render(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

afterEach(() => vi.restoreAllMocks());

it("expands agent results inline and distinguishes recovery from failure", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { items: [
    { id: 1, agent_type: "分析执行者", status: "RUNNING", intent_id: 9 },
    { id: 2, agent_type: "复核执行者", status: "FAILED", result_summary: "完整结果正文", error_message: "连接中断", recovery_source: "same_intent", recovered_by_agent_id: 3 },
  ] } });
  render(<AgentsTab taskId={1} />);
  await screen.findByRole("heading", { name: /分析执行者/ });
  expect(screen.queryByRole("region", { name: "Agent #2详情" })).not.toBeInTheDocument();
  expect(screen.getByText(/Agent #3 接续完成/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "展开Agent #2" }));
  const detail = screen.getByRole("region", { name: "Agent #2详情" });
  expect(within(detail).getByText("完整结果正文")).toBeVisible();
  expect(within(detail).getByText("连接中断")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "收起Agent #2" }));
  expect(screen.queryByRole("region", { name: "Agent #2详情" })).not.toBeInTheDocument();
});

it("renders HANDED_OFF closure_kind as positive 已交接 badge", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { items: [
    { id: 2395, agent_type: "ReconAgent", status: "DONE", closure_kind: "HANDED_OFF", intent_id: 55162, result_summary: "已通过 checkpoint_progress(HANDOFF) 交回调度器" },
  ] } });
  render(<AgentsTab taskId={1} />);
  await screen.findByRole("heading", { name: "ReconAgent" });
  expect(screen.getAllByText("已交接").length).toBeGreaterThanOrEqual(1);
});

it("shows intent rationale upfront and filters the queue", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { items: [
    { id: 1, direction: "校验入口", suggested_agent: "执行者 A", status: "pending", priority: 5, reasoning: "来自入口证据", trigger_finding_id: 4 },
    { id: 2, direction: "复核结果", suggested_agent: "执行者 B", status: "done", priority: 2, reasoning: "核验完成" },
  ] } });
  render(<IntentsTab taskId={1} />);
  expect(await screen.findByText("来自入口证据")).toBeVisible();
  expect(screen.getByText("触发发现 #4")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "展开意图 #1" }));
  expect(screen.getByRole("region", { name: "意图 #1详情" })).toHaveTextContent("来自入口证据");
  fireEvent.click(screen.getByRole("button", { name: "完成1" }));
  expect(screen.getByText("核验完成")).toBeVisible();
  expect(screen.queryByText("来自入口证据")).not.toBeInTheDocument();
});

it("orders decision events chronologically and retains unknown event types", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: [
    { id: 2, timestamp: "2026-11-02T12:00:00Z", level: "INFO", module: "worker", event_type: "WORKER_DONE", message: "已完成复核" },
    { id: 1, timestamp: "2026-11-02T11:00:00Z", level: "INFO", module: "scheduler", event_type: "NEW_DOMAIN_EVENT", message: "新增领域事件" },
  ] });
  render(<TraceTab taskId={1} />);
  await screen.findByText("已完成复核");
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("新增领域事件");
  fireEvent.click(screen.getByRole("button", { name: "最早在前 ↑" }));
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("已完成复核");
  expect(screen.getByRole("option", { name: "NEW_DOMAIN_EVENT" })).toBeInTheDocument();
});

it("sends both decision filters to the server", async () => {
  const get = vi.spyOn(api, "get").mockResolvedValue({ data: [] });
  render(<TraceTab taskId={1} />);
  fireEvent.click(screen.getByRole("button", { name: "治理事件" }));
  fireEvent.change(screen.getByLabelText("事件类型"), { target: { value: "TASK_TIMEOUT" } });
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/api/tasks/1/trace?event=TASK_TIMEOUT&event_group=governance", { signal: expect.any(AbortSignal) })
  );
});

it("shows load failures instead of an empty state", async () => {
  vi.spyOn(api, "get").mockRejectedValue(new Error("服务不可用"));
  render(<AgentsTab taskId={1} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("服务不可用");
  expect(screen.queryByText("暂无 Agent 执行记录")).not.toBeInTheDocument();
});


it("filters agent statuses without hiding the status options", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { items: [
    { id: 1, agent_type: "分析执行者", status: "RUNNING" },
    { id: 2, agent_type: "复核执行者", status: "FAILED" },
  ] } });
  render(<AgentsTab taskId={1} />);
  await screen.findByRole("heading", { name: "分析执行者" });
  fireEvent.click(screen.getByRole("button", { name: "失败1" }));
  expect(screen.queryByRole("heading", { name: "分析执行者" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "复核执行者" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "全部2" }));
  expect(screen.getByRole("heading", { name: "分析执行者" })).toBeVisible();
});

it("allows comparing multiple intent details inline", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { items: [
    { id: 1, direction: "入口验证", status: "pending", priority: 4, reasoning: "入口证据" },
    { id: 2, direction: "影响复核", status: "running", priority: 3, reasoning: "影响证据" },
  ] } });
  render(<IntentsTab taskId={1} />);
  await screen.findByRole("heading", { name: "入口验证" });
  fireEvent.click(screen.getByRole("button", { name: "展开意图 #1" }));
  fireEvent.click(screen.getByRole("button", { name: "展开意图 #2" }));
  expect(screen.getByRole("region", { name: "意图 #1详情" })).toHaveTextContent("入口证据");
  expect(screen.getByRole("region", { name: "意图 #2详情" })).toHaveTextContent("影响证据");
});
