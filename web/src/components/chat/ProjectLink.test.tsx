import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkState } from "../../api/chat";
import {
  resolveConversationProject,
  resolveProjectName,
  resolveTurnProjects,
} from "../../utils/projectNavigation";
import ProjectLink from "./ProjectLink";

afterEach(cleanup);

function PathEcho() {
  return <output aria-label="当前路径">{useLocation().pathname}</output>;
}

describe("ProjectLink", () => {
  it("routes to /projects/:id inside workbench context", () => {
    render(
      <MemoryRouter initialEntries={["/chat/conversations/12"]}>
        <Routes>
          <Route
            path="/chat/conversations/:id"
            element={<ProjectLink projectId={5} projectName="核心业务系统" variant="header" />}
          />
          <Route path="/projects/:id" element={<div>项目详情页</div>} />
        </Routes>
        <PathEcho />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "核心业务系统" });
    expect(link).toHaveAttribute("href", "/projects/5");
    fireEvent.click(link);
    expect(screen.getByText("项目详情页")).toBeVisible();
    expect(screen.getByLabelText("当前路径")).toHaveTextContent("/projects/5");
  });

  it("falls back to anchor element outside Router and stops click propagation", () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <ProjectLink
          projectId={3}
          projects={[{ id: 3, name: "兜底列表项目" }]}
          variant="pill"
          onClick={(e) => e.preventDefault()}
        />
      </div>,
    );
    const link = screen.getByRole("link", { name: "兜底列表项目" });
    expect(link).toHaveAttribute("href", "/projects/3");
    fireEvent.click(link);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("renders banner variant with badge and accessible project name", () => {
    render(
      <MemoryRouter initialEntries={["/chat/conversations/12"]}>
        <Routes>
          <Route
            path="/chat/conversations/:id"
            element={
              <ProjectLink
                projectId={8}
                projectName="核心测试靶场"
                variant="banner"
                badge="当前项目"
              />
            }
          />
          <Route path="/projects/:id" element={<div>靶场详情</div>} />
        </Routes>
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "核心测试靶场" });
    expect(link).toHaveClass("ws-project-link", "is-banner");
    expect(screen.getByText("当前项目")).toBeVisible();
    expect(screen.getByText("核心测试靶场")).toBeVisible();
    fireEvent.click(link);
    expect(screen.getByText("靶场详情")).toBeVisible();
  });
});

describe("resolveProjectName & resolveConversationProject", () => {
  const projects = [
    { id: 1, name: "项目一" },
    { id: 2, name: "项目二" },
  ];

  it("prefers explicit backend project_name over projects list and fallback ID", () => {
    expect(resolveProjectName(1, "实时更新名", projects)).toBe("实时更新名");
    expect(resolveProjectName(1, null, projects)).toBe("项目一");
    expect(resolveProjectName(99, undefined, projects)).toBe("项目 #99");
  });

  it("returns explicit conversation project when bound", () => {
    const state = {
      conversation: { id: 1, title: "对话", project_id: 1, project_name: "项目一（实时）" },
      works: [{ id: 10, project_id: 2, project_name: "项目二", tasks: [] }],
      tasks: [],
    } as unknown as WorkState;
    expect(resolveConversationProject(state, undefined, projects)).toEqual({
      id: 1,
      name: "项目一（实时）",
      inferred: false,
    });
  });

  it("infers single project when generic conversation has works/tasks in one project", () => {
    const state = {
      conversation: { id: 2, title: "通用对话", project_id: null },
      works: [
        { id: 11, project_id: 2, project_name: "项目二", tasks: [{ id: 101, project_id: 2 }] },
      ],
      tasks: [{ id: 101, project_id: 2 }],
    } as unknown as WorkState;
    expect(resolveConversationProject(state, undefined, projects)).toEqual({
      id: 2,
      name: "项目二",
      inferred: true,
    });
  });

  it("returns undefined when generic conversation spans multiple projects", () => {
    const state = {
      conversation: { id: 3, title: "跨项目对话", project_id: null },
      works: [
        { id: 11, project_id: 1, project_name: "项目一", tasks: [] },
        { id: 12, project_id: 2, project_name: "项目二", tasks: [] },
      ],
      tasks: [],
    } as unknown as WorkState;
    expect(resolveConversationProject(state, undefined, projects)).toBeUndefined();
  });

  it("uses draftProjectId for new unsaved draft", () => {
    expect(resolveConversationProject(undefined, 1, projects)).toEqual({
      id: 1,
      name: "项目一",
      inferred: false,
    });
  });
});

describe("resolveTurnProjects", () => {
  const projects = [
    { id: 1, name: "项目一" },
    { id: 2, name: "项目二" },
  ];

  it("resolves projects from turn works and falls back to conversation or draft project", () => {
    const state = {
      conversation: { id: 3, title: "跨项目对话", project_id: null },
      works: [
        { id: 11, project_id: 1, project_name: "项目一", tasks: [] },
        { id: 12, project_id: 2, project_name: "项目二", tasks: [] },
      ],
      tasks: [],
    } as unknown as WorkState;

    expect(
      resolveTurnProjects({ works: [state.works[1]] }, state, undefined, projects),
    ).toEqual([{ id: 2, name: "项目二", inferred: true }]);

    const boundState = {
      conversation: { id: 4, title: "绑定对话", project_id: 1, project_name: "项目一" },
      works: [],
      tasks: [],
    } as unknown as WorkState;
    expect(resolveTurnProjects(undefined, boundState, undefined, projects)).toEqual([
      { id: 1, name: "项目一", inferred: false },
    ]);

    expect(resolveTurnProjects(undefined, undefined, 2, projects)).toEqual([
      { id: 2, name: "项目二", inferred: false },
    ]);

    const emptyGeneric = {
      conversation: { id: 5, title: "通用咨询", project_id: null },
      works: [],
      tasks: [],
    } as unknown as WorkState;
    expect(resolveTurnProjects(undefined, emptyGeneric, undefined, projects)).toEqual([]);
  });
});
