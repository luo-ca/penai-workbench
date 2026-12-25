import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ImBotsSettings from "./ImBotsSettings";
import { imBotsApi } from "../../api/imBots";
vi.mock("../../api/imBots", () => ({
  imBotsApi: {
    list: vi.fn(),
    update: vi.fn(),
    connect: vi.fn(),
    poll: vi.fn(),
    pair: vi.fn(),
    deliveries: vi.fn(),
    retry: vi.fn(),
  },
}));
vi.mock("../../api/chat", () => ({
  getBootstrap: vi.fn().mockResolvedValue({ projects: [] }),
}));
const base = {
  id: 1,
  bot_type: "wecom" as const,
  name: "企业微信机器人",
  description: "私聊机器人",
  config_mode: "native" as const,
  enabled: false,
  is_configured: false,
  app_id: "",
  webhook_url: "",
  secret: "",
  has_secret: false,
  events: ["approval_pending"],
  extra_config: {},
  updated_at: null,
  connection: { status: "DISCONNECTED", error: "" },
};
function mount() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ImBotsSettings />
    </QueryClientProvider>,
  );
}
describe("便捷机器人连接", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(imBotsApi.list).mockResolvedValue({
      items: [base, { ...base, id: 2, bot_type: "wechat", name: "微信机器人" }],
      supported_events: [
        {
          key: "approval_pending",
          name: "高危操作待审批",
          description: "高危操作",
        },
      ],
    });
    vi.mocked(imBotsApi.deliveries).mockResolvedValue({
      items: [],
      total: 0,
      counts: {},
    });
    vi.mocked(imBotsApi.update).mockResolvedValue(base);
    vi.mocked(imBotsApi.pair).mockResolvedValue({} as never);
  });
  it("不要求用户选择三种技术接入方式，也不要求公网地址", async () => {
    mount();
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "连接" }))[0],
    );
    expect(await screen.findByLabelText("机器人 ID")).toBeInTheDocument();
    expect(screen.queryByLabelText("接入方式")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("手机访问地址")).not.toBeInTheDocument();
    expect(screen.getByText(/API 模式/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "连接机器人" })).toBeDisabled();
  });
  it("企业微信只需要 Bot ID 和 Secret 即可请求连接", async () => {
    mount();
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "连接" }))[0],
    );
    fireEvent.change(screen.getByLabelText("机器人 ID"), {
      target: { value: "bot-id" },
    });
    fireEvent.change(screen.getByLabelText("机器人 Secret"), {
      target: { value: "bot-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "连接机器人" }));
    await waitFor(() =>
      expect(imBotsApi.update).toHaveBeenCalledWith(
        "wecom",
        expect.objectContaining({
          config_mode: "native",
          app_id: "bot-id",
          secret: "bot-secret",
          enabled: true,
          extra_config: expect.objectContaining({ callback_enabled: true }),
        }),
      ),
    );
  });
  it("微信二维码必须来自官方授权请求", async () => {
    vi.mocked(imBotsApi.connect).mockResolvedValue({
      id: "device",
      qr_code_value: "https://ilinkai.weixin.qq.com/real-qr",
      interval: 5,
      expires_in: 300,
      status: "WAITING",
    });
    mount();
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "连接" }))[1],
    );
    fireEvent.click(screen.getByRole("button", { name: "扫码连接" }));
    await waitFor(() =>
      expect(imBotsApi.connect).toHaveBeenCalledWith("wechat"),
    );
    expect(
      await screen.findByText("请使用手机扫码并确认授权"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("机器人 Secret")).not.toBeInTheDocument();
  });
  it("平台网络失败明确报错，不展示伪造二维码", async () => {
    vi.mocked(imBotsApi.connect).mockRejectedValue(new Error("平台连接失败"));
    mount();
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "连接" }))[1],
    );
    fireEvent.click(screen.getByRole("button", { name: "扫码连接" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("平台连接失败");
    expect(
      screen.queryByText("请使用手机扫码并确认授权"),
    ).not.toBeInTheDocument();
  });
  it("配对时使用 IM 中的真实配对码", async () => {
    mount();
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "连接" }))[0],
    );
    fireEvent.change(screen.getByLabelText("IM 配对码"), {
      target: { value: "ABCD1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "确认配对" }));
    await waitFor(() =>
      expect(imBotsApi.pair).toHaveBeenCalledWith("wecom", "ABCD1234"),
    );
  });
});

it("连接成功且已绑定后展示完成状态，不再要求扫码和首次配对", async () => {
  vi.mocked(imBotsApi.list).mockResolvedValue({
    items: [
      {
        ...base,
        bot_type: "wechat",
        name: "微信机器人",
        enabled: true,
        is_configured: true,
        has_secret: true,
        connection: {
          status: "CONNECTED",
          error: "",
          paired: true,
          conversation_id: 3,
        },
      },
    ],
    supported_events: [],
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "管理" }));
  expect(
    await screen.findByText("已绑定本人账号，现在可以回到手机私聊 Copilot。"),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "扫码连接" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("首次配对")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "更换账号" }));
  expect(screen.getByRole("button", { name: "扫码连接" })).toBeVisible();
});

it("个人 IM 设置不提供平台地址覆盖", async () => {
  vi.mocked(imBotsApi.list).mockResolvedValue({
    items: [
      {
        ...base,
        is_configured: true,
        enabled: true,
        connection: { status: "CONNECTED", error: "", paired: true },
      },
    ],
    supported_events: [],
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "管理" }));
  fireEvent.click(
    screen.getByRole("button", { name: "更多设置：回复内容、项目范围、通知" }),
  );
  expect(screen.queryByLabelText("手机访问地址")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "保存设置" }));
  await waitFor(() => expect(imBotsApi.update).toHaveBeenCalled());
  expect(
    vi.mocked(imBotsApi.update).mock.calls[0][1].extra_config,
  ).not.toHaveProperty("public_base_url");
});
