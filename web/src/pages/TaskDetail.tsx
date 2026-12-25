import { useEffect, useState } from "react";
import { useLocation, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import {
  ArrowLeft,
  Forward,
  Play,
  Search,
  Square,
} from "lucide-react";
import api from "../api/client";
import { apiErrorMessage } from "../api/errors";
import type { Task } from "../api/types";
import { useAuth } from "../hooks/useAuth";
import { LIVE } from "../ui/query";
import { Button, ErrorState, Field, Input, MetricStrip, Modal, Skeleton, SkeletonText, StatusPill, Switch, Tabs, Textarea, toast } from "../ui";
import { zodResolver } from "../ui/zodResolver";
import { cn } from "../ui/cn";
import TaskGovernanceTag from "../components/TaskGovernanceTag";
import { fmtNum } from "../ui/format";
import OverviewTab from "../components/tabs/OverviewTab";
import VulnTab from "../components/tabs/VulnTab";
import FindingsTab from "../components/tabs/FindingsTab";
import IntentsTab from "../components/tabs/IntentsTab";
import AgentsTab from "../components/tabs/AgentsTab";
import LogsTab from "../components/tabs/LogsTab";
import TraceTab from "../components/tabs/TraceTab";
import ResultsPanel from "../components/chat/ResultsPanel";
import ReportTab from "../components/tabs/ReportTab";
import WorkspaceTab from "../components/tabs/WorkspaceTab";
import TrafficTab from "../components/tabs/TrafficTab";
import TopologyTab from "../components/tabs/TopologyTab";
import AttackGraphOverview from "../components/AttackGraphOverview";
import { getTaskNavItems, TASK_NAV_ITEMS, type TaskSection } from "../components/tabs/taskNavigation";
import "../styles/execution-workspace.css";
import { isTaskRunning, isTerminalTaskStatus } from "../utils/taskStatus";
import { isConsolePath } from "../utils/projectNavigation";
import ProjectLink from "../components/chat/ProjectLink";
import { useTaskEventStream } from "../hooks/useTaskEventStream";

const VALID_SECTIONS = new Set<string>(TASK_NAV_ITEMS.map((item) => item.value));
const LEGACY_TAB_MAP: Record<string, TaskSection> = {
  "attack-chain": "objective", "attack-graph": "objective", run: "logs", vuln: "findings", workspace: "artifacts",
};
const PROCESS_TABS = [
  { value: "agents", label: "Agent 记录" },
  { value: "intents", label: "意图队列" },
  { value: "trace", label: "决策回放" },
] as const;
type ProcessView = typeof PROCESS_TABS[number]["value"];

type FindingsSubTab = "vuln" | "dag";
type TrafficSubTab = "http" | "tcp";

function viewFromParams(searchParams: URLSearchParams): {
  section: TaskSection;
  processView: ProcessView;
  findingsView: FindingsSubTab;
  trafficView: TrafficSubTab;
} {
  const raw = searchParams.get("tab") || "overview";
  const legacyProcessView = PROCESS_TABS.find(({ value }) => value === raw)?.value;
  const findingsView: FindingsSubTab = searchParams.get("findings_view") === "dag" ? "dag" : "vuln";
  const trafficView: TrafficSubTab = searchParams.get("traffic_view") === "tcp" ? "tcp" : "http";
  if (legacyProcessView) {
    return { section: "process", processView: legacyProcessView, findingsView, trafficView };
  }

  return {
    section: VALID_SECTIONS.has(raw) ? raw as TaskSection : LEGACY_TAB_MAP[raw] ?? "overview",
    processView: PROCESS_TABS.find(({ value }) => value === searchParams.get("process_view"))?.value ?? "agents",
    findingsView,
    trafficView,
  };
}

const continueSchema = z.object({
  goal: z.string().min(1, "请填写本轮工作目标"),
  stop_at_control: z.boolean(),
  internal_pentest: z.boolean().optional(),
  max_runtime: z.coerce.number().int("请输入整数秒").min(0, "不能为负数"),
  auto_start: z.boolean(),
});
type ContinueForm = z.infer<typeof continueSchema>;

export default function TaskDetail({ readOnly = false }: { readOnly?: boolean }) {
  const { id } = useParams();
  const taskId = Number(id);
  const validTaskId = Boolean(id && /^\d+$/.test(id) && Number.isSafeInteger(taskId) && taskId > 0);
  const actorId = useAuth()?.user?.id;
  const location = useLocation();
  const inConsole = isConsolePath(location.pathname);
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [continueOpen, setContinueOpen] = useState(false);

  const { section, processView, findingsView, trafficView } = viewFromParams(searchParams);
  const focusHostParam = searchParams.get("focus_host");
  const focusCaseParam = searchParams.get("focus_case");
  const focusHostId = focusHostParam ? (/^\d+$/.test(focusHostParam) ? Number(focusHostParam) : focusHostParam) : null;
  const focusCaseId = focusCaseParam && /^\d+$/.test(focusCaseParam) ? Number(focusCaseParam) : null;

  const updateSubParam = (key: "findings_view" | "traffic_view", value: string, defaultValue: string) => {
    setSearchParams(
      (prev) => {
        const merged = new URLSearchParams(prev);
        if (value === defaultValue) merged.delete(key);
        else merged.set(key, value);
        return merged;
      },
      { replace: true },
    );
  };

  const setSection = (
    next: TaskSection,
    nextProcessView: ProcessView = "agents",
    extra?: Record<string, string | null>,
  ) => {
    if (next !== section) setSearch("");
    setSearchParams(
      (prev) => {
        const merged = new URLSearchParams(prev);
        if (next === "overview") merged.delete("tab");
        else merged.set("tab", next);
        if (next === "process" && nextProcessView !== "agents") merged.set("process_view", nextProcessView);
        else merged.delete("process_view");
        if (next !== "findings") merged.delete("findings_view");
        if (next !== "traffic") merged.delete("traffic_view");
        merged.delete("focus_host");
        merged.delete("focus_case");
        if (extra) {
          Object.entries(extra).forEach(([k, v]) => {
            if (v) merged.set(k, v);
          });
        }
        return merged;
      },
      { replace: true },
    );
  };

  const [logsPreset, setLogsPreset] = useState<{ eventGroup?: string; token: number }>({ eventGroup: "", token: 0 });
  const [tracePreset, setTracePreset] = useState<{ event?: string; eventGroup?: string; token: number }>({
    event: "",
    eventGroup: "",
    token: 0,
  });

  const [sseActive, setSseActive] = useState(false);

  const taskQuery = useQuery({
    queryKey: ["task", taskId, actorId],
    enabled: validTaskId,
    queryFn: async ({ signal }) => (await api.get<Task>(`/api/tasks/${taskId}`, { signal })).data,
    refetchInterval: (query) => {
      if (isTerminalTaskStatus(query.state.data?.status)) return false;
      return sseActive ? false : LIVE.normal;
    },
  });
  const task = taskQuery.data;
  const isTerminal = isTerminalTaskStatus(task?.status);
  const { connected: sseConnected } = useTaskEventStream({ taskId, enabled: validTaskId && Boolean(task && !isTerminal) });
  useEffect(() => {
    setSseActive(sseConnected);
  }, [sseConnected]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["task", taskId] });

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
        ...(task?.execution_profile === "PENTEST" ? { internal_pentest: Boolean(values.internal_pentest) } : {}),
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

  const openGovernanceLogs = () => {
    setLogsPreset((prev) => ({ eventGroup: "governance", token: prev.token + 1 }));
    setSection("logs");
  };

  const openGovernanceTrace = () => {
    const event = task?.stop_reason === "NO_TERMINAL_PROGRESS" ? "TASK_NO_TERMINAL_PROGRESS_STALE" : "";
    setTracePreset((prev) => ({ event, eventGroup: event ? "" : "governance", token: prev.token + 1 }));
    setSection("process", "trace");
  };

  if (!validTaskId) {
    return (
      <div className="w-full px-4 py-8 sm:px-6 sm:py-10">
        <ErrorState
          message="无效的任务编号，请返回列表重新选择。"
          onRetry={() => nav(inConsole ? "/execution-runs" : "/projects")}
        />
      </div>
    );
  }

  if (taskQuery.isPending) {
    return (
      <div className="flex w-full flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-[74px] rounded-md" />
        <SkeletonText lines={6} />
      </div>
    );
  }

  if (taskQuery.isError || !task) {
    return (
      <div className="w-full px-4 py-8 sm:px-6 sm:py-10">
        <ErrorState
          message={apiErrorMessage(taskQuery.error, "任务加载失败，请重试或返回列表。")}
          onRetry={() => void taskQuery.refetch()}
        />
      </div>
    );
  }

  const terminal = isTerminalTaskStatus(task.status);
  const running = isTaskRunning(task.status, task.is_running);
  const searchControl = <div className="relative w-full sm:w-72">
    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
    <Input className="h-9 pl-8" placeholder="搜索当前页面的记录…" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="筛选本区内容" />
  </div>;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5">
      {/* 头部:返回 + 标题 + 状态 + 操作 */}
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="sm" className="mt-1" onClick={() => (window.history.length > 1 ? nav(-1) : nav(inConsole ? "/execution-runs" : task.project_id ? `/projects/${task.project_id}?tab=executions` : "/projects"))} aria-label="返回">
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">#{task.id} {task.name}</h1>
            <StatusPill status={task.status} stopReason={task.stop_reason} />
            {task.governance_label && <TaskGovernanceTag task={task} />}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
            {task.project_id ? (
              <>
                <ProjectLink
                  variant="inline"
                  projectId={task.project_id}
                  projectName={task.project_name}
                />
                <span aria-hidden="true">·</span>
                <span>{task.work_item_kind} · 第 {task.execution_cycle} 轮</span>
                <span aria-hidden="true">·</span>
              </>
            ) : (
              <span>临时任务 ·</span>
            )}
            <span className="truncate font-mono">{task.target}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && running && (
            <Button variant="danger" onClick={() => actMutation.mutate("stop")} disabled={actMutation.isPending}>
              <Square />
              停止任务
            </Button>
          )}
          {!readOnly && !terminal && !running && (
            <Button variant="primary" onClick={() => actMutation.mutate("start")} disabled={actMutation.isPending}>
              <Play />
              {task.started_at ? "续跑任务" : "启动任务"}
            </Button>
          )}
          {!readOnly && terminal && task.can_continue && (
            <Button variant="primary" onClick={openContinue}>
              <Forward />
              继续下一轮
            </Button>
          )}
        </div>
      </div>

      {task.governance_label && task.governance_detail && (
        <div
          className={cn(
            "flex flex-wrap items-start gap-3 rounded-md border px-4 py-3",
            task.governance_state === "BREADTH_FIRST_WAITING" ? "border-warn/30 bg-warn/10" : "border-accent/30 bg-accent-soft",
          )}
        >
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-ink">{task.governance_label}</div>
            <div className="mt-0.5 text-xs leading-relaxed text-ink-2">{task.governance_detail}</div>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={openGovernanceTrace}>治理回放</Button>
            <Button variant="ghost" size="sm" onClick={openGovernanceLogs}>治理日志</Button>
          </div>
        </div>
      )}

      <MetricStrip
        className="execution-metrics"
        columns="grid-cols-2 sm:grid-cols-3 xl:grid-cols-6"
        items={[
          { label: "关联发现", onClick: () => setSection("findings"), value: task.findings_count, hint: "线索与证据", tone: task.findings_count > 0 ? "warn" : "default" },
          { label: "待派发意图", onClick: () => setSection("process", "intents"), value: task.intents_pending, hint: "排队 Intent", tone: "default" },
          { label: "活跃 Agent", onClick: () => setSection("process"), value: task.agents_active, hint: "并发协同", tone: "accent" },
          { label: "Token 处理量", value: fmtNum(task.token_usage?.total), hint: "输入 + 输出", tone: "warn" },
          { label: "调度优先级", value: task.priority, hint: "队列权重", tone: "default" },
          {
            label: "渗透报告",
            onClick: () => setSection("report"),
            value: task.has_report ? "已生成" : "未生成",
            hint: task.has_report ? "可在线查阅" : "完成后生成",
            tone: task.has_report ? "ok" : "default",
          },
        ]}
      />

      <Tabs.Root value={section} onValueChange={(value) => setSection(value as TaskSection)} className="execution-workspace">
        <Tabs.List aria-label="执行记录导航" className="execution-navigation">
          {getTaskNavItems(Boolean(task.project_id)).map((item) => (
            <Tabs.Trigger key={item.value} value={item.value} className="execution-nav-item">
              <item.icon />{item.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className="min-w-0">
        <Tabs.Content value="overview" className="pt-4">
          <OverviewTab task={task} />
        </Tabs.Content>

        <Tabs.Content value="objective" className="pt-4">
          {task.project_id ? (
            <AttackGraphOverview
              projectId={task.project_id}
              taskId={taskId}
              terminal={terminal}
              focusCaseId={focusCaseId}
              onFocusHost={(hostOrAssetId) =>
                setSection("topology", "agents", { focus_host: String(hostOrAssetId) })
              }
              onFocusCase={(cid) =>
                setSection("objective", "agents", { focus_case: String(cid) })
              }
            />
          ) : (
            <div className="rounded-md border border-line bg-surface p-8 text-center text-xs text-ink-3">
              当前任务未关联项目，暂无目标链路数据。
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="topology" className="pt-4">
          <TopologyTab
            taskId={taskId}
            projectId={task.project_id}
            terminal={terminal}
            focusHostId={focusHostId}
            onFocusCase={(cid) =>
              setSection("objective", "agents", { focus_case: String(cid) })
            }
          />
        </Tabs.Content>
        <Tabs.Content value="logs"><LogsTab taskId={taskId} preset={logsPreset} terminal={terminal} sseConnected={sseConnected} /></Tabs.Content>

        <Tabs.Content value="process" className="pt-4">
          <Tabs.Root value={processView} onValueChange={(value) => setSection("process", value as ProcessView)}>
            <div className="execution-sub-navigation">
              <Tabs.List aria-label="执行过程视图" className="execution-sub-tabs">
                {PROCESS_TABS.map(({ value, label }) => <Tabs.Trigger key={value} value={value}>{label}</Tabs.Trigger>)}
              </Tabs.List>
            </div>
            <Tabs.Content value="agents" className="pt-3.5"><AgentsTab taskId={taskId} search={search} searchControl={searchControl} terminal={terminal} /></Tabs.Content>
            <Tabs.Content value="intents" className="pt-3.5"><IntentsTab taskId={taskId} search={search} searchControl={searchControl} terminal={terminal} /></Tabs.Content>
            <Tabs.Content value="trace" className="pt-3.5"><TraceTab taskId={taskId} preset={tracePreset} terminal={terminal} /></Tabs.Content>
          </Tabs.Root>
        </Tabs.Content>

        <Tabs.Content value="traffic">
          <TrafficTab
            taskId={taskId}
            activeTab={trafficView}
            onTabChange={(next) => updateSubParam("traffic_view", next, "http")}
          />
        </Tabs.Content>

        <Tabs.Content value="findings" className="pt-4">
          <Tabs.Root value={findingsView} onValueChange={(next) => updateSubParam("findings_view", next, "vuln")}>
            <div className="execution-sub-navigation">
              <Tabs.List className="execution-sub-tabs">
                <Tabs.Trigger value="vuln">漏洞</Tabs.Trigger>
                <Tabs.Trigger value="dag">发现 DAG</Tabs.Trigger>
              </Tabs.List>
              <div className="execution-sub-tools">{searchControl}</div>
            </div>
            <Tabs.Content value="vuln" className="pt-3.5">
              <VulnTab taskId={taskId} search={search} terminal={terminal} />
            </Tabs.Content>
            <Tabs.Content value="dag" className="pt-3.5">
              <FindingsTab taskId={taskId} readOnly={readOnly} terminal={terminal} />
            </Tabs.Content>
          </Tabs.Root>
        </Tabs.Content>

        <Tabs.Content value="artifacts"><WorkspaceTab taskId={taskId} /></Tabs.Content>

        <Tabs.Content value="results"><ResultsPanel scope={{ project_id: task.project_id ?? undefined, task_id: taskId }} syncUrl /></Tabs.Content>

        <Tabs.Content value="report" className="pt-4">
          <ReportTab readOnly={readOnly} taskId={taskId} hasReport={task.has_report} />
        </Tabs.Content>
        </div>
      </Tabs.Root>

      {/* 续跑弹窗 */}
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
              <Button variant="ghost" disabled={continueMutation.isPending} onClick={() => setContinueOpen(false)}>
                取消
              </Button>
              <Button
                variant="primary"
                disabled={continueMutation.isPending}
                onClick={() => void continueForm.handleSubmit((values) => continueMutation.mutate(values))()}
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
              <Textarea rows={3} {...continueForm.register("goal")} invalid={!!continueForm.formState.errors.goal} />
            </Field>
            <div className="flex items-start justify-between gap-4 rounded-md border border-line px-3.5 py-3">
              <div>
                <span id="continue-stop-at-control-label" className="block text-[13px] font-medium text-ink">点到为止合规边界</span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-3">
                  取得控制或突破类高危实证即止（stop_at_control），禁止后渗透、提权与内网横向；不限制 AI 自主策略决策。
                </span>
              </div>
              <Controller
                control={continueForm.control}
                name="stop_at_control"
                render={({ field }) => (
                  <Switch
                    aria-labelledby="continue-stop-at-control-label"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
            </div>
            {task?.execution_profile === "PENTEST" && (
              <div className="flex items-start justify-between gap-4 rounded-md border border-line px-3.5 py-3">
                <div>
                  <span id="continue-internal-pentest-label" className="block text-[13px] font-medium text-ink">内网渗透模式</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-3">
                    允许 RFC1918/内网路由扩散、多跳隧道调度与跨资产凭证复用。
                  </span>
                </div>
                <Controller
                  control={continueForm.control}
                  name="internal_pentest"
                  render={({ field }) => (
                    <Switch
                      aria-labelledby="continue-internal-pentest-label"
                      checked={Boolean(field.value)}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </div>
            )}
            <Field label="运行预算(秒)" required error={continueForm.formState.errors.max_runtime?.message} hint="0 = 不限时">
              <Input type="number" min={0} {...continueForm.register("max_runtime")} invalid={!!continueForm.formState.errors.max_runtime} />
            </Field>
            <div className="flex items-center justify-between gap-4">
              <span id="continue-auto-start-label" className="text-[13px] text-ink">创建后立即启动</span>
              <Controller
                control={continueForm.control}
                name="auto_start"
                render={({ field }) => (
                  <Switch
                    aria-labelledby="continue-auto-start-label"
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
