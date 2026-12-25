import { useLocation, useMatch, useNavigate } from "react-router-dom";
import type { WorkState } from "../api/chat";
import { APP_ROUTES } from "../product";

export function isConsolePath(_pathname: string): boolean {
  return false;
}

export function projectBasePath(_pathname: string): string {
  return APP_ROUTES.projects;
}
export function getProjectUrl(
  projectId: number | string,
  base: string = APP_ROUTES.projects,
): string {
  return `${base}/${projectId}`;
}

export function projectDetailUrl(projectId: number | string, _inConsole?: boolean): string {
  return getProjectUrl(projectId, APP_ROUTES.projects);
}

export interface TurnProjectSource {
  works?: WorkState["works"];
  requests?: WorkState["authorization_requests"];
}

export interface ProjectSummaryLike {
  id: number;
  name: string;
}

export interface ResolvedProjectRef {
  id: number;
  name: string;
  inferred: boolean;
}

export function resolveProjectName(
  projectId: number,
  explicitName?: string | null,
  projects?: ProjectSummaryLike[],
): string {
  const trimmed = explicitName?.trim();
  if (trimmed) return trimmed;
  const matched = projects?.find((item) => item.id === projectId)?.name?.trim();
  return matched || `项目 #${projectId}`;
}

function addProjectCandidate(
  candidates: Map<number, string | null | undefined>,
  id?: number | null,
  name?: string | null,
) {
  if (id == null) return;
  const existing = candidates.get(id)?.trim();
  const next = name?.trim();
  candidates.set(id, existing || next || candidates.get(id));
}

function collectConversationProjectCandidates(
  data: WorkState,
): Map<number, string | null | undefined> {
  const candidates = new Map<number, string | null | undefined>();
  for (const work of data.works ?? []) {
    addProjectCandidate(candidates, work.project_id, work.project_name);
    for (const task of work.tasks ?? []) {
      addProjectCandidate(candidates, task.project_id, task.project_name);
    }
  }
  for (const task of data.tasks ?? []) {
    addProjectCandidate(candidates, task.project_id, task.project_name);
  }
  if (candidates.size === 0) {
    for (const req of data.authorization_requests ?? []) {
      addProjectCandidate(candidates, req.brief?.project_id, undefined);
    }
  }
  return candidates;
}

export function hasMultipleConversationProjects(data?: WorkState): boolean {
  if (!data || data.conversation.project_id != null) return false;
  return collectConversationProjectCandidates(data).size > 1;
}

/**
 * 解析当前对话顶部与状态栏应展示的项目归属：
 * - 若会话显式绑定了 project_id，直接返回（inferred: false）
 * - 若为通用对话（project_id 为空），当所有关联工作、任务或申请均归属同一个项目时自动推导（inferred: true）；跨多项目时返回 undefined
 * - 新建草稿态时采用已选定的 draftProjectId
 */
export function resolveConversationProject(
  data?: WorkState,
  draftProjectId?: number,
  projects?: ProjectSummaryLike[],
): ResolvedProjectRef | undefined {
  if (data) {
    if (data.conversation.project_id != null) {
      return {
        id: data.conversation.project_id,
        name: resolveProjectName(
          data.conversation.project_id,
          data.conversation.project_name,
          projects,
        ),
        inferred: false,
      };
    }
    const candidates = collectConversationProjectCandidates(data);
    if (candidates.size === 1) {
      const [[id, explicitName]] = Array.from(candidates.entries());
      return {
        id,
        name: resolveProjectName(id, explicitName, projects),
        inferred: true,
      };
    }
    return undefined;
  }
  if (draftProjectId != null) {
    return {
      id: draftProjectId,
      name: resolveProjectName(draftProjectId, undefined, projects),
      inferred: false,
    };
  }
  return undefined;
}

/**
 * 解析当前轮次成果面板应展示的项目归属列表：
 * - 优先从当前轮次关联的 works/tasks 中收集去重后的项目
 * - 若无关联工作，再从当前轮次关联的 requests.brief.project_id 收集
 * - 若仍为空，回退到 resolveConversationProject(data, draftProjectId, projects)
 */
export function resolveTurnProjects(
  round?: TurnProjectSource,
  data?: WorkState,
  draftProjectId?: number,
  projects?: ProjectSummaryLike[],
): ResolvedProjectRef[] {
  const candidates = new Map<number, string | null | undefined>();
  for (const work of round?.works ?? []) {
    addProjectCandidate(candidates, work.project_id, work.project_name);
    for (const task of work.tasks ?? []) {
      addProjectCandidate(candidates, task.project_id, task.project_name);
    }
  }
  if (candidates.size === 0) {
    for (const req of round?.requests ?? []) {
      addProjectCandidate(candidates, req.brief?.project_id, undefined);
    }
  }
  if (candidates.size > 0) {
    return Array.from(candidates.entries()).map(([id, explicitName]) => ({
      id,
      name: resolveProjectName(
        id,
        explicitName || (data?.conversation.project_id === id ? data.conversation.project_name : undefined),
        projects,
      ),
      inferred: data?.conversation.project_id !== id,
    }));
  }
  const fallback = resolveConversationProject(data, draftProjectId, projects);
  return fallback ? [fallback] : [];
}

/** Keep list, details and result navigation inside the originating workspace. */
export function useProjectNavigation(
  projectId?: number,
  onSelect?: (id: number | undefined) => void,
) {
  const location = useLocation();
  const base = projectBasePath(location.pathname);
  const match = useMatch(`${base}/:id`);
  const navigate = useNavigate();
  const selected = projectId ?? (match ? Number(match.params.id) : undefined);
  const choose = (id?: number) => {
    if (onSelect) {
      onSelect(id);
      return;
    }
    const params = new URLSearchParams(location.search);
    [
      "tab",
      "work_id",
      "task_id",
      "assessment_round_id", "assessment_view", "snapshot_id", "execution_cycle",
      "kind",
      "id",
      "category",
      "q",
      "page",
      "verification",
      "delivery",
      "include_related",
      "request_status",
      "asset_q", "asset_type", "asset_status", "asset_page",
      "execution_q", "execution_status", "execution_page",
    ].forEach((key) => params.delete(key));
    navigate({
      pathname: id === undefined ? base : getProjectUrl(id, base),
      search: params.toString(),
    });
  };
  return { selected, choose, base };
}
