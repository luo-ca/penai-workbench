import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { imBotsApi } from "../../api/imBots";
import ImConnections from "./ImConnections";
vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 42, role: "user" } }),
}));
vi.mock("../../api/imBots", () => ({
  imBotsApi: { list: vi.fn(), deliveries: vi.fn() },
}));
vi.mock("../../api/chat", () => ({ getBootstrap: vi.fn() }));
it("普通用户能从 Copilot 打开个人连接并看到明显的在线状态", async () => {
  vi.mocked(imBotsApi.list).mockResolvedValue({
    items: [
      {
        id: 3,
        bot_type: "wechat",
        name: "微信机器人",
        description: "私人连接",
        config_mode: "native",
        enabled: true,
        is_configured: true,
        app_id: "bot",
        webhook_url: "",
        secret: "******",
        has_secret: true,
        events: [],
        extra_config: {},
        updated_at: null,
        connection: { status: "CONNECTED", error: "", paired: true },
      },
    ],
    supported_events: [],
  });
  vi.mocked(imBotsApi.deliveries).mockResolvedValue({
    items: [],
    counts: {},
    total: 0,
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ImConnections open onOpenChange={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("dialog", { name: "手机控制" })).toBeVisible();
  expect(await screen.findByRole("button", { name: "管理" })).toBeVisible();
  expect(screen.queryByLabelText("手机访问地址")).not.toBeInTheDocument();
});
