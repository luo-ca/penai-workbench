import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Connect from "./Connect";
import { ThemeProvider } from "../ui/theme";
import type { User } from "../api/types";

const mockAuth = vi.hoisted(() => ({
  user: null as User | null,
  authMode: "multi_user" as "multi_user" | "single_token",
  upstreamConfigured: true,
  upstreamUrl: null as string | null,
  tokenInfo: null,
  loading: false,
  connectWithToken: vi.fn(),
  logout: vi.fn(),
  setUser: vi.fn(),
}));

const mockNavigate = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockAuth,
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const employeeUser = {
  id: 2,
  username: "alice",
  role: "user",
  is_default_admin: false,
  is_active: true,
  must_change_password: false,
} as User;

function renderConnect() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <Connect />
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("PenAI Chat Connect Page", () => {
  beforeEach(() => {
    localStorage.clear();
    mockAuth.user = null;
    mockAuth.authMode = "multi_user";
    mockAuth.upstreamConfigured = true;
    mockAuth.upstreamUrl = null;
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders PenAI Core address, token input, remember checkbox, and theme toggle", () => {
    renderConnect();

    expect(screen.getByRole("heading", { name: "连接 PenAI Chat" })).toBeInTheDocument();
    expect(screen.getByText("AI自动化安全检测平台")).toBeInTheDocument();
    expect(screen.getByText("自然语言编排与多 Agent 协同")).toBeInTheDocument();
    expect(screen.getByText("确定性验证与全量流量审计")).toBeInTheDocument();
    expect(screen.getByText("实战 Skill 库与 MCP 工具生态")).toBeInTheDocument();
    expect(screen.getByText("全渠道 IM 协同与专业报告交付")).toBeInTheDocument();
    expect(screen.getByLabelText(/PenAI Core 地址/)).toBeInTheDocument();
    expect(screen.getByLabelText(/访问令牌/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "记住服务地址与令牌" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /切换为/ })).toBeInTheDocument();
  });

  it("submits normalized custom PenAI Core address and token", async () => {
    mockAuth.connectWithToken.mockResolvedValueOnce(employeeUser);
    renderConnect();

    fireEvent.change(screen.getByLabelText(/PenAI Core 地址/), {
      target: { value: "  https://core.internal:8443/  " },
    });
    fireEvent.change(screen.getByLabelText(/访问令牌/), {
      target: { value: "pai_chat_custom_token" },
    });
    fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));

    await waitFor(() => {
      expect(mockAuth.connectWithToken).toHaveBeenCalledWith(
        "pai_chat_custom_token",
        "https://core.internal:8443",
      );
      expect(mockNavigate).toHaveBeenCalledWith("/chat");
    });
  });

  it("allows empty address when gateway already has a default upstream", async () => {
    mockAuth.upstreamConfigured = true;
    mockAuth.connectWithToken.mockResolvedValueOnce(employeeUser);
    renderConnect();

    fireEvent.change(screen.getByLabelText(/访问令牌/), {
      target: { value: "pai_chat_default_upstream" },
    });
    fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));

    await waitFor(() => {
      expect(mockAuth.connectWithToken).toHaveBeenCalledWith("pai_chat_default_upstream", undefined);
    });
  });

  it("requires PenAI Core address when upstreamConfigured is false and validates format", async () => {
    mockAuth.upstreamConfigured = false;
    renderConnect();

    fireEvent.change(screen.getByLabelText(/访问令牌/), {
      target: { value: "pai_chat_token" },
    });
    fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));

    expect(await screen.findByText("请输入 PenAI Core 服务地址")).toBeInTheDocument();
    expect(mockAuth.connectWithToken).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/PenAI Core 地址/), {
      target: { value: "https://core.internal:8000/api" },
    });
    fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));

    expect(await screen.findByText("请输入 PenAI Core 服务根地址（不要包含接口路径）")).toBeInTheDocument();
    expect(mockAuth.connectWithToken).not.toHaveBeenCalled();
  });

  it("remembers address and token on success, restores them on remount, and supports clearing or unchecking", async () => {
    mockAuth.connectWithToken.mockResolvedValue(employeeUser);
    renderConnect();

    fireEvent.change(screen.getByLabelText(/PenAI Core 地址/), {
      target: { value: "https://core.team.local:8000" },
    });
    fireEvent.change(screen.getByLabelText(/访问令牌/), {
      target: { value: "pai_chat_saved_123" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "记住服务地址与令牌" }));
    fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));

    await waitFor(() => {
      expect(mockAuth.connectWithToken).toHaveBeenCalledWith(
        "pai_chat_saved_123",
        "https://core.team.local:8000",
      );
    });
    expect(localStorage.getItem("penai_chat_remembered_connection")).toContain("https://core.team.local:8000");

    // Remount and verify auto-fill
    cleanup();
    renderConnect();
    expect(screen.getByLabelText(/PenAI Core 地址/)).toHaveValue("https://core.team.local:8000");
    expect(screen.getByLabelText(/访问令牌/)).toHaveValue("pai_chat_saved_123");
    expect(screen.getByRole("checkbox", { name: "记住服务地址与令牌" })).toHaveAttribute("aria-checked", "true");

    // Unchecking and connecting clears saved credentials
    fireEvent.click(screen.getByRole("checkbox", { name: "记住服务地址与令牌" }));
    fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));
    await waitFor(() => {
      expect(localStorage.getItem("penai_chat_remembered_connection")).toBeNull();
    });

    // Save again and test "清除已保存"
    cleanup();
    localStorage.setItem(
      "penai_chat_remembered_connection",
      JSON.stringify({ upstreamUrl: "https://core2.local:8000", token: "pai_chat_saved_456" }),
    );
    renderConnect();
    expect(screen.getByLabelText(/PenAI Core 地址/)).toHaveValue("https://core2.local:8000");
    fireEvent.click(screen.getByRole("button", { name: "清除已保存" }));
    expect(screen.getByLabelText(/PenAI Core 地址/)).toHaveValue("");
    expect(screen.getByLabelText(/访问令牌/)).toHaveValue("");
    expect(localStorage.getItem("penai_chat_remembered_connection")).toBeNull();
  });
});
