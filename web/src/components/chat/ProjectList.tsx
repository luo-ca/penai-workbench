import { HeaderControls } from "../../ui/HeaderControls";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FolderKanban, Pencil, RotateCw, Search, Trash2 } from "lucide-react";
import { deleteProject, getProjectIndex, type WorkProject } from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  MetricStrip,
  Modal,
  Pager,
  RowAction,
  SimpleSelect,
  SkeletonText,
  StatusPill,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  toast,
} from "../../ui";
import { day, dateTime, ProjectStatus, projectStates, isProjectAccessError } from "./projectUi";
import ProjectEditDialog from "./ProjectEditDialog";

const filters = [
  { value: "ALL", label: "全部状态" },
  { value: "READY", label: "可执行" },
  { value: "BLOCKED", label: "执行受限" },
  { value: "DRAFT", label: "草稿" },
  { value: "ACTIVE", label: "已启用" },
  { value: "CLOSED", label: "已关闭" },
  { value: "ARCHIVED", label: "已归档" },
  { value: "DISABLED", label: "已停用" },
];

function ProjectDeleteDialog({
  project,
  open,
  onClose,
  onDeleted,
}: {
  project?: WorkProject;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!project || deleting) return;
    setDeleting(true);
    try {
      await deleteProject(project.id);
      toast.success(`项目「${project.name}」已删除`);
      onDeleted();
      onClose();
    } catch (error) {
      const msg = apiErrorMessage(error, "删除项目失败");
      if (msg !== "操作已取消") {
        toast.error(msg);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(val) => {
        if (!val && !deleting) onClose();
      }}
      title="删除业务项目"
      size="sm"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="secondary" disabled={deleting} onClick={onClose} type="button">
            取消
          </Button>
          <Button
            variant="primary"
            disabled={deleting}
            onClick={handleDelete}
            className="!bg-danger !border-danger hover:!bg-danger/90 text-white"
            type="button"
          >
            {deleting ? "正在处理…" : "确认删除"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 py-1">
        <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger flex items-start gap-2.5">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5 text-xs leading-relaxed">
            <span className="font-semibold">高风险操作不可逆</span>
            <span className="text-danger/90">
              确定要删除业务项目 <strong className="font-semibold text-danger">「{project?.name}」</strong> 吗？
            </span>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-[var(--text-3)]">
          此操作将永久清理该项目及其包含的所有工作台对话、执行任务、授权策略和测试成果，删除后不可恢复。
        </p>
      </div>
    </Modal>
  );
}

export default function ProjectList({
  onSelect,
  actorId,
  canAdminister = false,
}: {
  onSelect: (id: number) => void;
  actorId: number;
  canAdminister?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const query = params.get("project_q") || "";
  const status = filters.some((item) => item.value === params.get("project_status"))
    ? params.get("project_status")!
    : "ALL";
  const page = Math.max(1, Math.floor(Number(params.get("project_page")) || 1));
  const [search, setSearch] = useState(query);
  const [editingProject, setEditingProject] = useState<WorkProject>();
  const [deletingProject, setDeletingProject] = useState<WorkProject>();

  const queryClient = useQueryClient();

  useEffect(() => {
    setSearch(query);
  }, [query]);

  const change = (key: string, value?: string, replace = false) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "project_page") next.delete("project_page");
        return next;
      },
      { replace }
    );

  useEffect(() => {
    if (search === query) return;
    const timer = window.setTimeout(() => change("project_q", search || undefined, true), 250);
    return () => window.clearTimeout(timer);
  }, [search, query]);

  const result = useQuery({
    queryKey: ["projects", actorId, "index", query, status, page],
    queryFn: () => getProjectIndex(query, status, page),
    refetchInterval: 15000,
  });

  const data = isProjectAccessError(result.error) ? undefined : result.data;

  useEffect(() => {
    if (data && page > Math.max(1, Math.ceil(data.total / data.page_size))) {
      change("project_page", String(Math.max(1, Math.ceil(data.total / data.page_size))), true);
    }
  }, [data, page]);

  const refreshList = () => {
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void result.refetch();
  };

  const handleProjectDeleted = () => {
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void queryClient.invalidateQueries({ queryKey: ["chat"] });
    void queryClient.invalidateQueries({ queryKey: ["project-bootstrap"] });
    void queryClient.invalidateQueries({ queryKey: ["mobile-conversations"] });
    void result.refetch();
  };

  const metrics = data?.summary;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="项目列表">
      <HeaderControls>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input
            className="pl-8"
            aria-label="搜索项目"
            placeholder="搜索项目、负责人或业务用途"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <SimpleSelect
          ariaLabel="筛选项目"
          triggerClassName="w-36"
          value={status}
          onValueChange={(value) => change("project_status", value === "ALL" ? undefined : value)}
          options={filters}
        />
        {(query || status !== "ALL") && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                ["project_q", "project_status", "project_page"].forEach((key) => next.delete(key));
                return next;
              });
            }}
          >
            清除筛选
          </Button>
        )}
        <IconButton label="刷新" disabled={result.isFetching} onClick={() => void result.refetch()}>
          <RotateCw className={result.isFetching ? "animate-spin" : undefined} />
        </IconButton>
      </div>
      </HeaderControls>

      <MetricStrip
        className="ws-project-metrics"
        items={[
          { label: "匹配项目", value: metrics?.total_projects ?? "—", tone: "accent" },
          { label: "可执行项目", value: metrics?.executable_projects ?? "—", tone: "ok" },
          { label: "活动工作", value: metrics?.active_works ?? "—" },
          { label: "待处理范围申请", value: metrics?.pending_requests ?? "—", tone: "warn" },
        ]}
      />

      {result.error && (
        <div role="alert">
          <ErrorState
            message={apiErrorMessage(result.error, "项目列表读取失败")}
            onRetry={() => void result.refetch()}
          />
        </div>
      )}

      <Table
        className="overflow-x-auto [&_table]:min-w-[1040px]"
        footer={
          data && data.total > 0 ? (
            <Pager
              page={page}
              pageSize={data.page_size}
              total={data.total}
              onPageChange={(value) => change("project_page", String(value))}
            />
          ) : undefined
        }
      >
        <THead>
          <TR>
            <TH>项目与负责人</TH>
            <TH className="w-24">项目状态</TH>
            <TH className="w-64">授权状态</TH>
            <TH className="w-24">工作</TH>
            <TH className="w-20">待处理</TH>
            <TH className="w-40">最近活动</TH>
            <TH className="w-44">操作</TH>
          </TR>
        </THead>
        <TBody>
          {result.isPending &&
            Array.from({ length: 5 }, (_, index) => (
              <TR key={index}>
                <TD colSpan={7}>
                  <SkeletonText lines={2} />
                </TD>
              </TR>
            ))}
          {data?.items.map((project) => (
            <TR key={project.id}>
              <TD>
                <button
                  aria-label={project.name}
                  title={project.name}
                  className="group block max-w-[340px] cursor-pointer text-left"
                  onClick={() => onSelect(project.id)}
                >
                  <span className="block truncate font-medium text-ink transition-colors group-hover:text-accent">
                    {project.name}
                  </span>
                  <span className="mt-0.5 block text-[11.5px] text-ink-3">
                    {project.business_owner || "未填写负责人"}
                  </span>
                </button>
              </TD>
              <TD>
                <ProjectStatus value={project.status} label={projectStates[project.status]} />
              </TD>
              <TD className="whitespace-normal">
                <StatusPill
                  tone={project.execution_access?.allowed ? "ok" : "wait"}
                  label={project.execution_access?.allowed ? "可执行" : "执行受限"}
                  pulse={false}
                />
                {project.execution_access?.reasons?.map((reason) => (
                  <small className="mt-1 block text-[11.5px] text-ink-3" key={reason}>
                    {reason}
                  </small>
                ))}
                <small className="mt-1 block text-[11.5px] text-ink-3">
                  {day(project.starts_at)} — {day(project.ends_at)}
                </small>
              </TD>
              <TD className="tabular-nums">
                <span>{project.active_work_count || 0} 活动中</span>
                <small className="mt-0.5 block text-[11.5px] text-ink-3">
                  共 {project.work_count || 0} 项
                </small>
              </TD>
              <TD className="tabular-nums text-ink-2">{project.pending_request_count || "—"}</TD>
              <TD className="text-xs tabular-nums text-ink-3">{dateTime(project.last_activity_at)}</TD>
              <TD>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => onSelect(project.id)}>
                    查看项目 →
                  </Button>
                  {(canAdminister || project.can_manage_authorization || project.member_role === "manager") && (
                    <>
                      <RowAction label="编辑项目" onClick={() => setEditingProject(project)}>
                        <Pencil />
                      </RowAction>
                      <RowAction
                        label="删除项目"
                        danger
                        onClick={() => setDeletingProject(project)}
                      >
                        <Trash2 />
                      </RowAction>
                    </>
                  )}
                </div>
              </TD>
            </TR>
          ))}
          {!result.isPending && !result.error && !data?.items.length && (
            <TR>
              <TD colSpan={7} className="whitespace-normal">
                <EmptyState
                  icon={FolderKanban}
                  title={query || status !== "ALL" ? "没有匹配的项目" : "暂无可用项目"}
                  description={
                    query || status !== "ALL"
                      ? "调整搜索或状态条件后重试。"
                      : "创建业务项目或提交申请，核定授权后即可开展工作。"
                  }
                  dashed={false}
                />
              </TD>
            </TR>
          )}
        </TBody>
      </Table>

      <ProjectEditDialog
        project={editingProject}
        open={!!editingProject}
        onClose={() => setEditingProject(undefined)}
        onUpdated={refreshList}
      />

      <ProjectDeleteDialog
        project={deletingProject}
        open={!!deletingProject}
        onClose={() => setDeletingProject(undefined)}
        onDeleted={handleProjectDeleted}
      />
    </section>
  );
}
