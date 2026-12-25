import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ProjectList from "./ProjectList";
import type { ProjectIndex } from "../../api/chat";

const mockGetProjectIndex = vi.fn();
const mockUpdateProject = vi.fn();
const mockDeleteProject = vi.fn();

vi.mock("../../api/chat", () => ({
  getProjectIndex: (...args: any[]) => mockGetProjectIndex(...args),
  updateProject: (...args: any[]) => mockUpdateProject(...args),
  deleteProject: (...args: any[]) => mockDeleteProject(...args),
}));

vi.mock("../../api/client", () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

const testProjectData: ProjectIndex = {
  items: [
    {
      id: 101,
      name: "财务结算核心系统",
      business_owner: "财务安全组",
      description: "支付网关与结算流程漏洞验证",
      status: "ACTIVE",
      member_role: "manager",
      starts_at: "2026-10-01T00:00:00Z",
      ends_at: "2026-10-31T23:59:59Z",
      execution_access: { allowed: true, reasons: [] },
      work_count: 2,
      active_work_count: 1,
      pending_request_count: 0,
      last_activity_at: "2026-10-25T10:00:00Z",
    },
  ],
  total: 1,
  page: 1,
  page_size: 25,
  summary: {
    total_projects: 1,
    executable_projects: 1,
    active_works: 1,
    pending_requests: 0,
  },
};

describe("ProjectList - 编辑与删除功能", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    mockGetProjectIndex.mockResolvedValue(testProjectData);
    mockUpdateProject.mockResolvedValue({ ...testProjectData.items[0], name: "财务结算核心系统(已修改)" });
    mockDeleteProject.mockResolvedValue({});
  });

  it("操作列包含查看、编辑与删除按钮", async () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <ProjectList actorId={1} onSelect={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText("财务结算核心系统")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看项目 →" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "编辑项目" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "删除项目" })).toBeInTheDocument();
  });

  it("点击编辑按钮可修改项目信息并保存", async () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <ProjectList actorId={1} onSelect={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const editBtn = await screen.findByRole("button", { name: "编辑项目" });
    fireEvent.click(editBtn);

    expect(await screen.findByRole("dialog", { name: "编辑业务项目" })).toBeVisible();

    const nameInput = screen.getByDisplayValue("财务结算核心系统");
    fireEvent.change(nameInput, { target: { value: "财务结算核心系统(更新版)" } });

    const saveBtn = screen.getByRole("button", { name: "保存更改" });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith(
        101,
        expect.objectContaining({
          name: "财务结算核心系统(更新版)",
          business_owner: "财务安全组",
          description: "支付网关与结算流程漏洞验证",
          status: "ACTIVE",
        })
      );
    });
  });

  it("点击删除按钮弹出确认对话框，确认后调用删除 API", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <ProjectList actorId={1} onSelect={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const deleteBtn = await screen.findByRole("button", { name: "删除项目" });
    fireEvent.click(deleteBtn);

    expect(await screen.findByRole("dialog", { name: "删除业务项目" })).toBeVisible();
    expect(screen.getByText(/确定要删除业务项目/)).toBeInTheDocument();
    expect(screen.getByText(/工作台对话/)).toBeInTheDocument();

    const confirmBtn = screen.getByRole("button", { name: "确认删除" });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockDeleteProject).toHaveBeenCalledWith(101);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["projects"] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["chat"] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["project-bootstrap"] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["mobile-conversations"] });
    });
  });
});
