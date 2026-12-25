import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, Boxes, KeyRound, History, Award, Settings as SettingsIcon } from "lucide-react";
import {
  getProject,
  type WorkAction,
  type WorkBootstrap,
} from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import {
  Button,
  DropdownMenu,
  Modal,
  SectionCard,
  Spinner,
  toast,
} from "../../ui";
import { ActionPreview } from "./WorkPrimitives";
import ProjectExecutionRecords from "./ProjectExecutionRecords";
import { executionRecordUrl } from "../../api/projectExecutionRecords";
import { isConsolePath } from "../../utils/projectNavigation";
import ProjectOverview from "./ProjectOverview";
import ProjectCredentials from "./ProjectCredentials";
import ProjectAssets from "./ProjectAssets";
import ProjectSettings from "./ProjectSettings";
import ProjectMembers from "./ProjectMembers";
import ProjectRequests from "./ProjectRequests";
import ProjectExecutionDialog from "./ProjectExecutionDialog";
import { ScopeEditDialog } from "./ProjectScopeEdit";
import ProjectOutputs from "./ProjectOutputs";
import {
  ProjectBudget,
  ProjectInformation,
  ProjectMaterials,
  ProjectScope,
} from "./ProjectPanels";
import {
  day,
  ProjectStatus,
  projectPermissions,
  projectStates,
  useProjectOperation,
} from "./projectUi";

export default function ProjectWorkspace({
  projectId,
  bootstrap,
  onBack,
  onRefresh,
  onWork,
}: {
  projectId: number;
  bootstrap: WorkBootstrap;
  onBack: () => void;
  onRefresh?: () => void;
  onWork: (id: number, goal?: string) => void;
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const inConsole = isConsolePath(location.pathname);
  const nav = useNavigate();
  const detailQuery = useQuery({
    queryKey: ["projects", bootstrap.user.id, projectId, "detail"],
    queryFn: () => getProject(projectId),
    refetchInterval: 10000,
  });
  const denied = [401, 403, 404].includes(
    (detailQuery.error as { response?: { status?: number } })?.response
      ?.status || 0,
  );
  const detail = denied ? undefined : detailQuery.data;
  const project = detail?.project;
  const permissions = projectPermissions(bootstrap, project);
  const [launch, setLaunch] = useState(false);
  const [editingScope, setEditingScope] = useState(false);
  const [settings, setSettings] = useState<"information" | "budget">();
  const [action, setAction] = useState<WorkAction>();
  const [busy, setBusy] = useState(false);
  const operation = useProjectOperation();
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["projects"] });
    onRefresh?.();
  };
  const settingItems = [
    ["scope", "授权范围"],
    ["information", "业务信息"],
    ["budget", "资源额度"],
    ...(project?.member_role === "manager" ? [["members", "成员"]] : []),
    ["requests", "申请"],
    ["materials", "资料"],
  ];
  const validTabs = [
    "overview",
    "assets",
    "credentials",
    "executions",
    "results",
    "materials",
    ...settingItems.map(([key]) => key),
  ];
  const requestedTab = params.get("tab") === "work" ? "executions" : params.get("tab");
  const tab = validTabs.includes(requestedTab || "")
    ? requestedTab!
    : "overview";
  const primaryTab = settingItems.some(([key]) => key === tab)
    ? "settings"
    : tab;
  const navigate = (nextTab: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("tab", nextTab);
      [
        "work_id",
        "assessment_round_id", "assessment_view", "snapshot_id", "execution_cycle",
        "task_id",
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
      ].forEach((key) => next.delete(key));
      if (nextTab !== "executions") ["work_q", "work_status", "work_kind", "work_page"].forEach((key) => next.delete(key));
      if (nextTab !== "executions") ["execution_q", "execution_status", "execution_page"].forEach((key) => next.delete(key));
      return next;
    });
  const openExecution = (taskId: number) => nav(executionRecordUrl(taskId, inConsole));
  return (
    <section className="pm-workspace" aria-label="项目详情">
      <div className="wb-project-breadcrumb">
        <Button variant="ghost" onClick={onBack}>
          ← 项目列表
        </Button>
        <span>项目详情{project ? ` / #${project.id}` : ""}</span>
        <Button
          variant="ghost"
          disabled={detailQuery.isFetching}
          onClick={refresh}
        >
          刷新
        </Button>
      </div>
      {detailQuery.error && (
        <p className="wb-notice is-error" role="alert">
          {apiErrorMessage(detailQuery.error, "项目读取失败")}
          <Button onClick={() => void detailQuery.refetch()}>重试</Button>
        </p>
      )}
      {detailQuery.isPending && (
        <div className="wb-loading" role="status">
          <Spinner />
          正在读取项目…
        </div>
      )}
      {detail && project && (
        <>
          <header
            className="pm-project-header"
          >
            <div className="pm-project-title">
              <p className="wb-kicker">
                业务项目 #{project.id} ·{" "}
                {project.business_owner || "未填写负责人"}
              </p>
              <h1 title={project.name}>{project.name}</h1>
              <div className="pm-project-context">
                <ProjectStatus
                  value={project.status}
                  label={projectStates[project.status]}
                />
                <span
                  className={permissions.execute ? "wb-ready" : "wb-blocked"}
                >
                  {permissions.execute ? "授权有效" : "执行受限"}
                </span>
                <span>
                  {day(project.starts_at)} — {day(project.ends_at)}
                </span>
              </div>
            </div>
            <div className="wb-actions">
              <Button variant="primary" onClick={() => onWork(project.id)}>
                发起对话
              </Button>
              {permissions.canLaunch && (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <Button>高级操作</Button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content className="ws-popover" align="end">
                    <DropdownMenu.Item
                      disabled={!permissions.execute}
                      onSelect={() => setLaunch(true)}
                    >
                      新建工作
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              )}
              {project.status === "DRAFT" &&
                permissions.authorize("project_activate") && (
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={async () => {
                      if (busy) return;
                      setBusy(true);
                      try {
                        setAction(
                          await operation("project_activate", {
                            project_id: project.id,
                          }),
                        );
                      } catch (error) {
                        toast.error(apiErrorMessage(error, "项目启用检查失败"));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {busy ? "正在检查…" : "检查并启用"}
                  </Button>
                )}
            </div>
          </header>
          {!permissions.execute && (
            <div className="pm-execution-notice" role="status">
              {project.execution_access?.reasons.join("；") ||
                "尚未获得项目执行授权"}
              <Button onClick={() => navigate("scope")}>查看授权</Button>
            </div>
          )}
          <nav className="ws-project-tabs" aria-label="项目详情区域">
            {([
              ["overview", "概览", LayoutDashboard],
              ["assets", "项目资产", Boxes],
              ["credentials", "项目凭证", KeyRound],
              ["executions", "执行记录", History],
              ["results", "成果", Award],
              ["settings", "设置", SettingsIcon],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                aria-current={primaryTab === key ? "page" : undefined}
                onClick={() => navigate(key === "settings" ? "scope" : key)}
              >
                <span className="inline-flex items-center gap-1.5"><Icon className="size-3.5" />{label}</span>
              </button>
            ))}
          </nav>
          {primaryTab === "settings" && (
            <nav className="ws-project-subnav" aria-label="项目设置">
              {settingItems.map(([key, label]) => (
                <button
                  key={key}
                  aria-current={tab === key ? "page" : undefined}
                  onClick={() => navigate(key)}
                >
                  {label}
                  {key === "requests" && !!project.pending_request_count && (
                    <small> {project.pending_request_count}</small>
                  )}
                </button>
              ))}
            </nav>
          )}
          <div className="pm-workspace-body">
            <div className="pm-content" key={tab}>
              {tab === "overview" && (
                <ProjectOverview
                  detail={detail}
                  actorId={bootstrap.user.id}
                  onNavigate={navigate}
                  onOpenExecution={openExecution}
                />
              )}
              {tab === "assets" && <ProjectAssets key={project.id} projectId={project.id} actorId={bootstrap.user.id} onScope={() => navigate("scope")} />}
              {tab === "credentials" && <ProjectCredentials key={project.id} projectId={project.id} actorId={bootstrap.user.id} canRead={permissions.supports("credential_list")} canManage={bootstrap.user.role === "admin" || !!bootstrap.user.is_default_admin} />}
              {tab === "scope" && (
                <ProjectScope
                  detail={detail}
                  onEdit={
                    permissions.authorize("project_scope_update")
                      ? () => setEditingScope(true)
                      : undefined
                  }
                />
              )}
              {tab === "members" && (
                <ProjectMembers
                  actorId={bootstrap.user.id}
                  projectId={project.id}
                  canAssignManager={bootstrap.user.role === "admin"}
                  canEdit={!!permissions.manageMembers}
                  canRemove={permissions.supports("project_member_remove")}
                />
              )}
              {tab === "requests" && (
                <ProjectRequests
                  bootstrap={bootstrap}
                  projectId={project.id}
                  onRefresh={refresh}
                  onWork={onWork}
                />
              )}
              {tab === "materials" && (
                <ProjectMaterials materials={detail.materials || []} />
              )}
              {tab === "executions" && <ProjectExecutionRecords projectId={project.id} actorId={bootstrap.user.id} />}
              {tab === "results" && (
                <ProjectOutputs projectId={project.id} actorId={bootstrap.user.id} />
              )}
              {tab === "information" && (
                <>
                  <div className="pm-panel-heading">
                    <h2>业务信息</h2>
                    {permissions.authorize("project_information_update") && (
                      <Button onClick={() => setSettings("information")}>
                        编辑业务信息
                      </Button>
                    )}
                  </div>
                  <SectionCard>
                    <ProjectInformation project={project} />
                  </SectionCard>
                </>
              )}
              {tab === "budget" && (
                <ProjectBudget
                  project={project}
                  onEdit={
                    permissions.authorize("project_budget_update")
                      ? () => setSettings("budget")
                      : undefined
                  }
                />
              )}
            </div>
          </div>
          <ProjectSettings
            project={project}
            kind={settings}
            onClose={() => setSettings(undefined)}
            onDone={refresh}
          />
          <ScopeEditDialog
            projectId={project.id}
            scope={detail.scope}
            open={editingScope}
            onClose={() => setEditingScope(false)}
            onDone={refresh}
          />
          {launch && (
            <ProjectExecutionDialog
              project={project}
              materials={detail.materials || []}
              onClose={() => setLaunch(false)}
              onStarted={(work) => {
                if (work.tasks.length === 1) openExecution(work.tasks[0].id);
                else navigate("executions");
                refresh();
              }}
            />
          )}
        </>
      )}
      <Modal
        open={!!action}
        onOpenChange={() => {
          if (!busy) setAction(undefined);
        }}
        title="确认项目启用"
        footer={null}
      >
        {action && (
          <ActionPreview
            action={action}
            onBusyChange={setBusy}
            onDone={(completed) => {
              operation.reset();
              setAction(undefined);
              if (completed.status === "COMPLETED") refresh();
            }}
          />
        )}
      </Modal>
    </section>
  );
}
