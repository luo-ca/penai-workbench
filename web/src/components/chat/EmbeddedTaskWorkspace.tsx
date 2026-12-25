import { useContext, useEffect, useState, type ReactNode, type RefObject } from "react";
import { QueryClientContext, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import {
  Forward,
  Play,
  Search,
  Square,
} from "lucide-react";
import api from "../../api/client";
import { apiErrorMessage } from "../../api/errors";
import type { ResultRef } from "../../api/results";
import type { Task } from "../../api/types";
import type { WorkProject } from "../../api/chat";
import { useAuth } from "../../hooks/useAuth";
import { useTaskEventStream } from "../../hooks/useTaskEventStream";
import {
  Button,
  ErrorState,
  Field,
  Input,
  MetricStrip,
  Modal,
  Skeleton,
  SkeletonText,
  StatusPill,
  Switch,
  Tabs,
  Textarea,
  toast,
} from "../../ui";
import { fmtNum } from "../../ui/format";
import { LIVE } from "../../ui/query";
import { zodResolver } from "../../ui/zodResolver";
import { isTaskRunning, isTerminalTaskStatus } from "../../utils/taskStatus";
import AttackGraphOverview from "../AttackGraphOverview";
import TaskGovernanceTag from "../TaskGovernanceTag";
import AgentsTab from "../tabs/AgentsTab";
import FindingsTab from "../tabs/FindingsTab";
import IntentsTab from "../tabs/IntentsTab";
import LogsTab from "../tabs/LogsTab";
import OverviewTab from "../tabs/OverviewTab";
import ReportTab from "../tabs/ReportTab";
import TopologyTab from "../tabs/TopologyTab";
import TraceTab from "../tabs/TraceTab";
import TrafficTab from "../tabs/TrafficTab";
import VulnTab from "../tabs/VulnTab";
import WorkspaceTab from "../tabs/WorkspaceTab";
import { getTaskNavItems } from "../tabs/taskNavigation";
import type { ReaderObject, TaskWorkspaceTab } from "./conversationTranscript";
import ExecutionRecordLink from "./ExecutionRecordLink";
import { TaskTimelineSection } from "./InspectorDetailViews";
import ProjectLink from "./ProjectLink";
import ResultsPanel from "./ResultsPanel";
import "../../styles/execution-workspace.css";

const PROCESS_TABS = [
  { value: "agents", label: "Agent 记录" },
  { value: "intents", label: "意图队列" },
  { value: "trace", label: "决策回放" },
] as const;

type ProcessView = (typeof PROCESS_TABS)[number]["value"];
type FindingsSubTab = "vuln" | "dag";
type TrafficSubTab = "http" | "tcp";

const continueSchema = z.object({
  goal: z.string().min(1, "请填写本轮工作目标"),
  stop_at_control: z.boolean(),
  internal_pentest: z.boolean().optional(),
  max_runtime: z.coerce.number().int("请输入整数秒").min(0, "不能为负数"),
  auto_start: z.boolean(),
});
type ContinueForm = z.infer<typeof continueSchema>;

interface Props {
  taskId: number;
  workId?: number;
  projects?: WorkProject[];
  initialTab?: TaskWorkspaceTab;
  readOnly?: boolean;
  presentationMode?: "modal" | "side";
  fallbackTitle?: string;
  headingRef?: RefObject<HTMLHeadingElement>;
  headerLeading?: ReactNode;
  headerTrailing?: ReactNode;
  fallbackHeader?: ReactNode;
  fallbackResults?: ReactNode;
  onSelect: (object: ReaderObject) => void;
  onAsk?: (ref: ResultRef, title: string) => void;
}

function TaskWorkspaceHeader({
  title,
  subtitle,
  status,
  stopReason,
  governanceTag,
  headingRef,
  headerLeading,
  businessActions,
  headerTrailing,
}: {
  title: string;
  subtitle?: ReactNode;
  status?: string;
  stopReason?: string | null;
  governanceTag?: ReactNode;
  headingRef?: RefObject<HTMLHeadingElement>;
  headerLeading?: ReactNode;
  businessActions?: ReactNode;
  headerTrailing?: ReactNode;
}) {
  return (
    <header className="ws-task-modal-header">
      <div className="ws-task-modal-title-group">
        {headerLeading}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 ref={headingRef} tabIndex={-1} className="ws-task-modal-title">
              {title}
            </h2>
            {status && <StatusPill status={status} stopReason={stopReason} />}
            {governanceTag}
          </div>
          {subtitle && <div className="ws-task-modal-sub">{subtitle}</div>}
        </div>
      </div>
      {(businessActions || headerTrailing) && (
        <div className="ws-task-modal-actions">
          {businessActions}
          {businessActions && headerTrailing && (
            <span className="ws-task-modal-divider" aria-hidden="true" />
          )}
          {headerTrailing}
        </div>
      )}
    </header>
  );
}

function EmbeddedTaskWorkspaceInner({
  taskId,
  projects,
  initialTab = "logs",
  readOnly = false,
  presentationMode = "modal",
  fallbackTitle,
  headingRef,
  headerLeading,
  headerTrailing,
  onAsk,
}: Props) {
  const actorId = useAuth()?.user?.id;
  const queryClient = useQueryClient();
  const [section, setSectionState] = useState<TaskWorkspaceTab>(initialTab);
  const [processView, setProcessView] = useState<ProcessView>("agents");
  const [findingsView, setFindingsView] = useState<FindingsSubTab>("vuln");
  const [trafficView, setTrafficView] = useState<TrafficSubTab>("http");
  const [focusHostId, setFocusHostId] = useState<number | string | null>(null);
  const [focusCaseId, setFocusCaseId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [continueOpen, setContinueOpen] = useState(false);
  const [sseActive, setSseActive] = useState(false);
  const [logsPreset, setLogsPreset] = useState<{ eventGroup?: string; token: number }>({
    eventGroup: "",
    token: 0,
  });
  const [tracePreset, setTracePreset] = useState<{
    event?: string;
    eventGroup?: string;
    token: number;
  }>({
    event: "",
    eventGroup: "",
    token: 0,
  });

  useEffect(() => {
    setSectionState(initialTab);
    setSearch("");
  }, [taskId, initialTab]);

  const setSection = (
    next: TaskWorkspaceTab,
    nextProcessView: ProcessView = "agents",
  ) => {
    if (next !== section) setSearch("");
    setSectionState(next);
    if (next === "process") setProcessView(nextProcessView);
    setFocusHostId(null);
    setFocusCaseId(null);
  };

  const taskQuery = useQuery({
    queryKey: ["task", taskId, actorId],
    queryFn: async ({ signal }) => (await api.get<Task>(`/api/tasks/${taskId}`, { signal })).data,
    refetchInterval: (query) => {
      if (isTerminalTaskStatus(query.state.data?.status)) return false;
      return sseActive ? false : LIVE.normal;
    },
  });
  const task = taskQuery.data;
  const terminal = isTerminalTaskStatus(task?.status);
  const { connected: sseConnected } = useTaskEventStream({
    taskId,
    enabled: Boolean(task && !terminal),
  });
  useEffect(() => {
    setSseActive(sseConnected);
  }, [sseConnected]);

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["task", taskId] });

  const actMutation = useMutation({
    mutationFn: (action: "start" | "stop") => api.post(`/api/tasks/${taskId}/${action}`),
    onSuccess: (_data, action) => {
      toast.success(action === "start" ? "已启动" : "已停止");
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error, "操作失败")),
  });

  const continueForm = useForm<ContinueForm>({
    resolver: zodResolver(continueSchema),
    defaultValues: { stop_at_control: false, internal_pentest: false, auto_start: true, max_runtime: 0 },
  });
  const continueMutation = useMutation({
    mutationFn: (values: ContinueForm) =>
      api.post(`/api/tasks/${taskId}/continue`, {
        goal: values.goal,
        max_runtime: values.max_runtime,
        auto_start: values.auto_start,
        stop_at_control: Boolean(values.stop_at_control),
        ...(task?.execution_profile === "PENTEST"
          ? { internal_pentest: Boolean(values.internal_pentest) }
          : {}),
      }),
    onSuccess: () => {
      toast.success(`第 ${(task?.execution_cycle ?? 0) + 1} 轮已创建`);
      setContinueOpen(false);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error, "创建下一轮失败")),
  });

  const openContinue = () => {
    continueForm.reset({
      goal: task?.goal || "基于已有 Findings 与工作区继续深入分析",
      max_runtime: task?.max_runtime ?? 0,
      auto_start: true,
      stop_at_control: Boolean(task?.stop_at_control),
      internal_pentest: Boolean(task?.internal_pentest),
    });
    setContinueOpen(true);
  };

  if (taskQuery.isPending) {
    return (
      <div className="ws-embedded-task" data-presentation={presentationMode}>
        <TaskWorkspaceHeader
          title={fallbackTitle ?? `执行 #${taskId}`}
          headingRef={headingRef}
          headerLeading={headerLeading}
          businessActions={
            <ExecutionRecordLink className="ws-text-link text-xs" taskId={taskId}>
              独立页 ↗
            </ExecutionRecordLink>
          }
          headerTrailing={headerTrailing}
        />
        <div className="ws-embedded-body">
          <div className="flex flex-col gap-3 py-2">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-[64px] rounded-md" />
            <SkeletonText lines={5} />
          </div>
        </div>
      </div>
    );
  }

  if (taskQuery.isError || !task) {
    return (
      <div className="ws-embedded-task" data-presentation={presentationMode}>
        <TaskWorkspaceHeader
          title={fallbackTitle ?? `执行 #${taskId}`}
          headingRef={headingRef}
          headerLeading={headerLeading}
          businessActions={
            <ExecutionRecordLink className="ws-text-link text-xs" taskId={taskId}>
              独立页 ↗
            </ExecutionRecordLink>
          }
          headerTrailing={headerTrailing}
        />
        <div className="ws-embedded-body">
          <ErrorState
            message={apiErrorMessage(taskQuery.error, "任务详情加载失败，请重试。")}
            onRetry={() => void taskQuery.refetch()}
          />
        </div>
      </div>
    );
  }

  const running = isTaskRunning(task.status, task.is_running);
  const overviewMetricItems = [
    {
      label: "关联发现",
      onClick: () => setSection("findings"),
      value: task.findings_count,
      hint: "线索与证据",
      tone: task.findings_count > 0 ? ("warn" as const) : ("default" as const),
    },
    {
      label: "待派发意图",
      onClick: () => setSection("process", "intents"),
      value: task.intents_pending,
      hint: "排队 Intent",
      tone: "default" as const,
    },
    {
      label: "活跃 Agent",
      onClick: () => setSection("process"),
      value: task.agents_active,
      hint: "并发协同",
      tone: "accent" as const,
    },
    {
      label: "Token 处理量",
      value: fmtNum(task.token_usage?.total),
      hint: "输入 + 输出",
      tone: "warn" as const,
    },
    {
      label: "调度优先级",
      value: task.priority,
      hint: "队列权重",
      tone: "default" as const,
    },
    {
      label: "渗透报告",
      onClick: () => setSection("report"),
      value: task.has_report ? "已生成" : "未生成",
      hint: task.has_report ? "可在线查阅" : "完成后生成",
      tone: task.has_report ? ("ok" as const) : ("default" as const),
    },
  ];
  const searchControl = (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
      <Input
        className="h-8 pl-8 text-xs"
        placeholder="搜索当前页记录…"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        aria-label="筛选本区内容"
      />
    </div>
  );

  return (
    <div className="ws-embedded-task" data-presentation={presentationMode}>
      <TaskWorkspaceHeader
        title={`#${task.id} ${task.name}`}
        status={task.status}
        stopReason={task.stop_reason}
        governanceTag={task.governance_label ? <TaskGovernanceTag task={task} /> : undefined}
        subtitle={
          <>
            {task.project_id ? (
              <>
                <ProjectLink
                  variant="inline"
                  className="ws-task-modal-project"
                  projectId={task.project_id}
                  projectName={task.project_name}
                  projects={projects}
                />
                <span aria-hidden="true">·</span>
                <span>{task.work_item_kind} · 第 {task.execution_cycle} 轮</span>
                <span aria-hidden="true">·</span>
              </>
            ) : (
              <span>临时任务 ·</span>
            )}
            <span className="font-mono">{task.target}</span>
          </>
        }
        headingRef={headingRef}
        headerLeading={headerLeading}
        businessActions={
          <>
            {!readOnly && running && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => actMutation.mutate("stop")}
                disabled={actMutation.isPending}
              >
                <Square />
                停止任务
              </Button>
            )}
            {!readOnly && !terminal && !running && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => actMutation.mutate("start")}
                disabled={actMutation.isPending}
              >
                <Play />
                {task.started_at ? "续跑任务" : "启动任务"}
              </Button>
            )}
            {!readOnly && terminal && task.can_continue && (
              <Button size="sm" variant="primary" onClick={openContinue}>
                <Forward />
                继续下一轮
              </Button>
            )}
            <ExecutionRecordLink className="ws-text-link text-xs" taskId={taskId}>
              独立页 ↗
            </ExecutionRecordLink>
          </>
        }
        headerTrailing={headerTrailing}
      />

      {task.governance_label && task.governance_detail && (
        <div
          className={`mx-4 mt-2.5 flex flex-none flex-wrap items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
            task.governance_state === "BREADTH_FIRST_WAITING"
              ? "border-warn/30 bg-warn/10"
              : "border-accent/30 bg-accent-soft"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="font-medium text-ink">{task.governance_label}</div>
            <div className="mt-0.5 text-ink-2">{task.governance_detail}</div>
          </div>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const event =
                  task.stop_reason === "NO_TERMINAL_PROGRESS"
                    ? "TASK_NO_TERMINAL_PROGRESS_STALE"
                    : "";
                setTracePreset((prev) => ({
                  event,
                  eventGroup: event ? "" : "governance",
                  token: prev.token + 1,
                }));
                setSection("process", "trace");
              }}
            >
              治理回放
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setLogsPreset((prev) => ({ eventGroup: "governance", token: prev.token + 1 }));
                setSection("logs");
              }}
            >
              治理日志
            </Button>
          </div>
        </div>
      )}

      <div className="ws-task-telemetry" role="region" aria-label="任务运行指标">
        <button
          type="button"
          className="ws-task-telemetry-item is-interactive"
          onClick={() => setSection("findings")}
        >
          <span>关联发现</span>
          <strong className={task.findings_count > 0 ? "text-warn" : undefined}>
            {task.findings_count}
          </strong>
        </button>
        <button
          type="button"
          className="ws-task-telemetry-item is-interactive"
          onClick={() => setSection("process", "intents")}
        >
          <span>待派发意图</span>
          <strong>{task.intents_pending}</strong>
        </button>
        <button
          type="button"
          className="ws-task-telemetry-item is-interactive"
          onClick={() => setSection("process")}
        >
          <span>活跃 Agent</span>
          <strong className="text-accent">{task.agents_active}</strong>
        </button>
        <div className="ws-task-telemetry-item">
          <span>Token 处理量</span>
          <strong className="text-warn">{fmtNum(task.token_usage?.total)}</strong>
        </div>
        <div className="ws-task-telemetry-item">
          <span>调度优先级</span>
          <strong>{task.priority}</strong>
        </div>
        <button
          type="button"
          className="ws-task-telemetry-item is-interactive"
          onClick={() => setSection("report")}
        >
          <span>渗透报告</span>
          <strong className={task.has_report ? "text-ok" : undefined}>
            {task.has_report ? "已生成" : "未生成"}
          </strong>
        </button>
      </div>

      <Tabs.Root
        value={section}
        onValueChange={(value) => setSection(value as TaskWorkspaceTab)}
        className="ws-embedded-tabs"
      >
        <div className="ws-embedded-tablist-wrap">
          <Tabs.List aria-label="任务详情视图" className="ws-embedded-tablist">
            {getTaskNavItems(Boolean(task.project_id)).map(
              (item) => (
                <Tabs.Trigger key={item.value} value={item.value} className="ws-embedded-tab">
                  <item.icon size={14} />
                  <span>{item.label}</span>
                </Tabs.Trigger>
              ),
            )}
          </Tabs.List>
        </div>

        <div className="ws-embedded-body">
          <Tabs.Content value="logs" className="ws-embedded-fill-pane">
            <LogsTab
              taskId={taskId}
              preset={logsPreset}
              terminal={terminal}
              sseConnected={sseConnected}
              fillHeight
            />
          </Tabs.Content>

          <Tabs.Content value="objective">
            {task.project_id ? (
              <AttackGraphOverview
                projectId={task.project_id}
                taskId={taskId}
                terminal={terminal}
                focusCaseId={focusCaseId}
                onFocusHost={(hostOrAssetId) => {
                  setFocusHostId(hostOrAssetId);
                  setSection("topology");
                }}
                onFocusCase={(cid) => {
                  setFocusCaseId(cid);
                  setSection("objective");
                }}
              />
            ) : (
              <div className="rounded-md border border-line bg-surface p-6 text-center text-xs text-ink-3">
                当前任务未关联项目，暂无目标链路数据。
              </div>
            )}
          </Tabs.Content>

          <Tabs.Content value="findings">
            <Tabs.Root
              value={findingsView}
              onValueChange={(next) => setFindingsView(next === "dag" ? "dag" : "vuln")}
            >
              <div className="execution-sub-navigation">
                <Tabs.List className="execution-sub-tabs">
                  <Tabs.Trigger value="vuln">漏洞</Tabs.Trigger>
                  <Tabs.Trigger value="dag">发现 DAG</Tabs.Trigger>
                </Tabs.List>
                <div className="execution-sub-tools">{searchControl}</div>
              </div>
              <Tabs.Content value="vuln" className="pt-3">
                <VulnTab taskId={taskId} search={search} terminal={terminal} />
              </Tabs.Content>
              <Tabs.Content value="dag" className="pt-3">
                <FindingsTab taskId={taskId} readOnly={readOnly} terminal={terminal} />
              </Tabs.Content>
            </Tabs.Root>
          </Tabs.Content>

          <Tabs.Content value="traffic">
            <TrafficTab
              taskId={taskId}
              activeTab={trafficView}
              onTabChange={(next) => setTrafficView(next === "tcp" ? "tcp" : "http")}
            />
          </Tabs.Content>

          <Tabs.Content value="report">
            <ReportTab
              readOnly={readOnly}
              taskId={taskId}
              hasReport={task.has_report}
            />
          </Tabs.Content>

          <Tabs.Content value="results">
            <ResultsPanel
              compact
              scope={{ project_id: task.project_id ?? undefined, task_id: taskId }}
              onAsk={onAsk}
            />
          </Tabs.Content>

          <Tabs.Content value="process">
            <Tabs.Root
              value={processView}
              onValueChange={(value) => setProcessView(value as ProcessView)}
            >
              <div className="execution-sub-navigation">
                <Tabs.List aria-label="执行过程视图" className="execution-sub-tabs">
                  {PROCESS_TABS.map(({ value, label }) => (
                    <Tabs.Trigger key={value} value={value}>
                      {label}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
              </div>
              <Tabs.Content value="agents" className="pt-3">
                <AgentsTab
                  taskId={taskId}
                  search={search}
                  searchControl={searchControl}
                  terminal={terminal}
                />
              </Tabs.Content>
              <Tabs.Content value="intents" className="pt-3">
                <IntentsTab
                  taskId={taskId}
                  search={search}
                  searchControl={searchControl}
                  terminal={terminal}
                />
              </Tabs.Content>
              <Tabs.Content value="trace" className="pt-3">
                <TraceTab taskId={taskId} preset={tracePreset} terminal={terminal} />
              </Tabs.Content>
            </Tabs.Root>
          </Tabs.Content>

          <Tabs.Content value="topology">
            <TopologyTab
              taskId={taskId}
              projectId={task.project_id}
              terminal={terminal}
              focusHostId={focusHostId}
              onFocusCase={(cid) => {
                setFocusCaseId(cid);
                setSection("objective");
              }}
            />
          </Tabs.Content>

          <Tabs.Content value="artifacts">
            <WorkspaceTab taskId={taskId} />
          </Tabs.Content>

          <Tabs.Content value="overview" className="space-y-4">
            <MetricStrip
              className="execution-metrics ws-embedded-metrics"
              columns="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
              items={overviewMetricItems}
            />
            <OverviewTab task={task} />
          </Tabs.Content>
        </div>
      </Tabs.Root>

      {!readOnly && task.can_continue && (
        <Modal
          open={continueOpen}
          onOpenChange={(open) => {
            if (!continueMutation.isPending) setContinueOpen(open);
          }}
          title={`继续第 ${task.execution_cycle + 1} 轮`}
          description="既有 Findings、Agent 交接信息和 workspace 文件都会保留，本轮只重置运行预算。"
          size="md"
          footer={
            <>
              <Button
                variant="ghost"
                disabled={continueMutation.isPending}
                onClick={() => setContinueOpen(false)}
              >
                取消
              </Button>
              <Button
                variant="primary"
                disabled={continueMutation.isPending}
                onClick={() =>
                  void continueForm.handleSubmit((values) => continueMutation.mutate(values))()
                }
              >
                创建下一轮
              </Button>
            </>
          }
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void continueForm.handleSubmit((values) => continueMutation.mutate(values))();
            }}
          >
            <Field label="本轮工作目标" required error={continueForm.formState.errors.goal?.message}>
              <Textarea
                rows={3}
                {...continueForm.register("goal")}
                invalid={!!continueForm.formState.errors.goal}
              />
            </Field>
            <div className="flex items-start justify-between gap-4 rounded-md border border-line px-3.5 py-3">
              <div>
                <span id="emb-stop-at-control-label" className="block text-[13px] font-medium text-ink">
                  点到为止合规边界
                </span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-3">
                  取得控制或突破类高危实证即止（stop_at_control），禁止后渗透、提权与内网横向；不限制 AI 自主策略决策。
                </span>
              </div>
              <Controller
                control={continueForm.control}
                name="stop_at_control"
                render={({ field }) => (
                  <Switch
                    aria-labelledby="emb-stop-at-control-label"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
            </div>
            {task.execution_profile === "PENTEST" && (
              <div className="flex items-start justify-between gap-4 rounded-md border border-line px-3.5 py-3">
                <div>
                  <span id="emb-internal-pentest-label" className="block text-[13px] font-medium text-ink">
                    内网渗透模式
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-3">
                    允许 RFC1918/内网路由扩散、多跳隧道调度与跨资产凭证复用。
                  </span>
                </div>
                <Controller
                  control={continueForm.control}
                  name="internal_pentest"
                  render={({ field }) => (
                    <Switch
                      aria-labelledby="emb-internal-pentest-label"
                      checked={Boolean(field.value)}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </div>
            )}
            <Field
              label="运行预算(秒)"
              required
              error={continueForm.formState.errors.max_runtime?.message}
              hint="0 = 不限时"
            >
              <Input
                type="number"
                min={0}
                {...continueForm.register("max_runtime")}
                invalid={!!continueForm.formState.errors.max_runtime}
              />
            </Field>
            <div className="flex items-center justify-between gap-4">
              <span id="emb-auto-start-label" className="text-[13px] text-ink">
                创建后立即启动
              </span>
              <Controller
                control={continueForm.control}
                name="auto_start"
                render={({ field }) => (
                  <Switch
                    aria-labelledby="emb-auto-start-label"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default function EmbeddedTaskWorkspace(props: Props) {
  const queryClient = useContext(QueryClientContext);
  if (!queryClient) {
    return (
      <div className="ws-embedded-task" data-presentation={props.presentationMode ?? "modal"}>
        <TaskWorkspaceHeader
          title={props.fallbackTitle ?? `执行 #${props.taskId}`}
          headingRef={props.headingRef}
          headerLeading={props.headerLeading}
          headerTrailing={props.headerTrailing}
        />
        <div className="ws-embedded-body space-y-4">
          {props.fallbackHeader}
          <TaskTimelineSection
            taskId={props.taskId}
            workId={props.workId ?? 0}
            onSelect={props.onSelect}
          />
          {props.fallbackResults}
        </div>
      </div>
    );
  }
  return <EmbeddedTaskWorkspaceInner {...props} />;
}
