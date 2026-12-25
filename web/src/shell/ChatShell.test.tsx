import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "../api/types";
import { ThemeProvider } from "../ui/theme";
import ChatShell from "./ChatShell";

const mocks = vi.hoisted(() => ({
  user: {
    id: 2,
    username: "tester",
    role: "user",
    is_active: true,
    must_change_password: false,
    is_default_admin: false,
  } as User,
  authMode: "multi_user" as "multi_user" | "single_token",
  upstreamUrl: "https://core.example.com:8000" as string | null,
  tokenInfo: {
    id: 10,
    name: "日常工作台",
    token_prefix: "pai_chat_aabbccdd",
    expires_at: null,
    scopes: null,
    allowed_project_ids: null,
  },
  pendingCounts: {
    unread_notifications: 0,
    operation_approvals: 0,
    project_requests: 0,
    human_interventions: 0,
    total_approvals: 0,
  },
  logout: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    user: mocks.user,
    authMode: mocks.authMode,
    upstreamUrl: mocks.upstreamUrl,
    tokenInfo: mocks.tokenInfo,
    logout: mocks.logout,
  }),
}));
vi.mock("../api/chat", () => ({
  getBootstrap: async () => ({
    user: mocks.user,
    projects: [],
    operations: [],
    model_access: true,
    usage: { today_tokens: 0, limits: {} },
    can_administer: false,
  }),
}));
vi.mock("../components/chat/ConversationHistory", () => ({
  default: () => <div>历史对话</div>,
}));
vi.mock("../components/chat/ImConnections", () => ({
  default: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="手机控制">个人 IM 连接</div> : null,
}));
vi.mock("../components/NotificationCenter", () => ({
  default: () => <button type="button" aria-label="通知中心">通知</button>,
  usePendingCounts: () => ({ data: mocks.pendingCounts }),
}));

function mountShell(initialEntry = "/chat") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={client}>
        <ThemeProvider>
          <Routes>
            <Route element={<ChatShell />}>
              <Route path="*" element={<div>主内容区</div>} />
            </Route>
          </Routes>
        </ThemeProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { view, client };
}

beforeEach(() => {
  localStorage.removeItem("penai_chat_nav_collapsed");
  localStorage.removeItem("penai_chat_func_nav_open");
  localStorage.removeItem("penai_chat_sidebar_width");
  mocks.authMode = "multi_user";
  mocks.pendingCounts = {
    unread_notifications: 0,
    operation_approvals: 0,
    project_requests: 0,
    human_interventions: 0,
    total_approvals: 0,
  };
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

it("renders workbench navigation groups without any admin entries", async () => {
  const { client } = mountShell("/chat/skills");
  await screen.findByText("主内容区");

  const aside = document.querySelector("aside.ws-sidebar") as HTMLElement;
  expect(within(aside).getByText("安全作业")).toBeVisible();
  expect(within(aside).getByText("能力扩展")).toBeVisible();
  expect(within(aside).queryByText("平台管理")).toBeNull();
  expect(within(aside).queryByRole("link", { name: "账号与授权" })).toBeNull();
  expect(within(aside).queryByRole("link", { name: "专业控制台" })).toBeNull();

  expect(within(aside).getByRole("link", { name: "项目" })).toHaveAttribute("href", "/projects");
  expect(within(aside).getByRole("link", { name: "成果" })).toHaveAttribute("href", "/chat/results");
  expect(within(aside).getByRole("link", { name: "操作审批" })).toHaveAttribute("href", "/operation-approvals");
  expect(within(aside).getByRole("link", { name: "Skill 库" })).toHaveAttribute("aria-current", "page");
  expect(within(aside).getByRole("link", { name: "MCP 服务" })).toHaveAttribute("href", "/chat/mcp");

  client.clear();
});

it("opens token connection modal and remote control from account menu", async () => {
  const { client } = mountShell();
  await screen.findByText("主内容区");
  const aside = document.querySelector("aside.ws-sidebar") as HTMLElement;
  fireEvent.pointerDown(within(aside).getByRole("button", { name: "账户菜单" }), {
    button: 0,
    ctrlKey: false,
  });
  expect(await screen.findByText("工作台连接与偏好")).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "密码修改" })).toBeNull();
  fireEvent.click(await screen.findByRole("menuitem", { name: "连接与令牌信息" }));
  expect(await screen.findByText("https://core.example.com:8000")).toBeVisible();
  expect(await screen.findByText("pai_chat_aabbccdd…")).toBeVisible();
  client.clear();
});

it("renders role label for project manager without department noise", async () => {
  const prev = mocks.user;
  mocks.user = { ...prev, role: "manager" };
  const { client } = mountShell();
  await screen.findByText("主内容区");
  const aside = document.querySelector("aside.ws-sidebar") as HTMLElement;
  expect(within(aside).getByText("项目管理员")).toBeVisible();
  mocks.user = prev;
  client.clear();
});

it("supports resizing and persisting the left sidebar width", async () => {
  const { view, client } = mountShell();
  await screen.findByText("主内容区");
  const resizer = screen.getByRole("separator", { name: "调节左侧历史栏宽度" });
  const aside = view.container.querySelector("aside.ws-sidebar") as HTMLElement;
  expect(aside.style.width).toBe("280px");
  fireEvent.keyDown(resizer, { key: "ArrowRight" });
  expect(aside.style.width).toBe("296px");
  expect(localStorage.getItem("penai_chat_sidebar_width")).toBe("296");
  client.clear();
});
