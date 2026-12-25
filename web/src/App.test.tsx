import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Outlet, useLocation, useParams } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "./api/types";

const auth = vi.hoisted(() => ({
  user: null as User | null,
  authMode: "multi_user" as const,
  upstreamConfigured: true,
  upstreamUrl: null as string | null,
  tokenInfo: null,
  loading: false,
  connectWithToken: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("./hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => auth,
}));
vi.mock("./components/ConfigurationReview", () => ({ default: () => null }));
vi.mock("./shell/ChatShell", () => ({ default: () => <Outlet /> }));
vi.mock("./pages/Chat", () => ({ default: () => <h1>员工工作台</h1> }));
vi.mock("./pages/ProjectManagement", () => ({ default: () => <h1>统一项目管理</h1> }));
vi.mock("./pages/TaskDetail", () => ({
  default: ({ readOnly }: { readOnly?: boolean }) => (
    <h1>
      {readOnly ? "只读执行详情" : "执行详情"} #{useParams().id}
    </h1>
  ),
}));
vi.mock("./pages/ReportReader", () => ({ default: () => <h1>报告详情 #{useParams().taskId}</h1> }));
vi.mock("./pages/McpServices", () => ({ default: () => <h1>MCP 服务</h1> }));
vi.mock("./pages/SkillLibrary", () => ({ default: () => <h1>Skill 库</h1> }));
import App from "./App";

const employee = {
  id: 2,
  username: "employee",
  role: "user",
  is_default_admin: false,
  is_active: true,
  must_change_password: false,
} as User;

function Location() {
  return <output aria-label="当前地址">{useLocation().pathname}</output>;
}
function mount(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Location />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  auth.user = null;
  auth.loading = false;
  vi.clearAllMocks();
});
afterEach(cleanup);

it("redirects unauthenticated users from site root to the token connect page", async () => {
  mount("/");
  expect(await screen.findByRole("heading", { name: "连接 PenAI Chat" })).toBeVisible();
  expect(screen.getByLabelText("当前地址")).toHaveTextContent("/connect");
});

it("submits token on connect page and enters the workbench", async () => {
  auth.connectWithToken.mockImplementation(async () => {
    auth.user = employee;
    return employee;
  });
  mount("/connect");
  await screen.findByRole("heading", { name: "连接 PenAI Chat" });
  fireEvent.change(screen.getByLabelText(/访问令牌/), {
    target: { value: "pai_chat_demo_secret" },
  });
  fireEvent.click(screen.getByRole("button", { name: "连接 PenAI Chat" }));
  await waitFor(() => expect(auth.connectWithToken).toHaveBeenCalledWith("pai_chat_demo_secret", undefined));
  expect(await screen.findByRole("heading", { name: "员工工作台" })).toBeVisible();
  expect(screen.getByLabelText("当前地址")).toHaveTextContent("/chat");
});

it("opens project management, read-only execution details, skills, mcp and reports inside workbench", async () => {
  auth.user = employee;
  mount("/projects/7");
  expect(await screen.findByRole("heading", { name: "统一项目管理" })).toBeVisible();
  cleanup();

  mount("/chat/execution-runs/9");
  expect(await screen.findByRole("heading", { name: "只读执行详情 #9" })).toBeVisible();
  cleanup();

  mount("/reports/12");
  expect(await screen.findByRole("heading", { name: "报告详情 #12" })).toBeVisible();
  cleanup();

  mount("/chat/skills");
  expect(await screen.findByRole("heading", { name: "Skill 库" })).toBeVisible();
  cleanup();

  mount("/chat/mcp");
  expect(await screen.findByRole("heading", { name: "MCP 服务" })).toBeVisible();
});

it("renders 404 for unknown admin paths instead of exposing admin routes", async () => {
  auth.user = employee;
  mount("/admin");
  expect(await screen.findByText(/404 · PAGE NOT FOUND/)).toBeVisible();
});
