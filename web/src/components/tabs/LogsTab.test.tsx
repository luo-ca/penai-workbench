import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import api from "../../api/client";
import LogsTab from "./LogsTab";

vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));

afterEach(cleanup);

it("keeps full-task download available for archived, filtered, and cleared logs", async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: [{ id: 1, timestamp: "2026-01-01T00:00:00", level: "INFO", module: "test", message: "已保存日志" }],
  });
  render(<LogsTab taskId={42} terminal />);

  expect(await screen.findByText("已保存日志")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "治理事件" }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(
    expect.stringContaining("event_group=governance"), expect.anything(),
  ));
  expect(await screen.findByText("已保存日志")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "清屏" }));

  expect(screen.queryByText("已保存日志")).not.toBeInTheDocument();
  const download = screen.getByRole("link", { name: "下载完整日志" });
  const href = download.getAttribute("href") ?? "";
  expect(href).toMatch(/^\/api\/tasks\/42\/logs\/download\?tz=.+/);
  expect(download).toHaveAttribute("download");
});
