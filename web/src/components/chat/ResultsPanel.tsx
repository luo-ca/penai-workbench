import { useCallback, useEffect, useRef, useState } from "react";
import { useInRouterContext, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  RotateCw,
  Search,
} from "lucide-react";
import {
  Button,
  EmptyState,
  IconButton,
  Input,
  Pager,
  SimpleSelect,
  SkeletonText,
} from "../../ui";
import ExecutionRecordLink from "./ExecutionRecordLink";
import { apiErrorMessage } from "../../api/errors";
import {
  getResults,
  resultLabels,
  type ResultKind,
  type ResultPage,
  type ResultQuery,
  type ResultRef,
  type ResultScope,
} from "../../api/results";
import { projectBasePath } from "../../utils/projectNavigation";
import type { WorkProject } from "../../api/chat";
import ResultReader from "./ResultReader";
import ResultList from "./ResultList";
import "../../results.css";

interface ResultsProps {
  scope?: ResultScope;
  projects?: WorkProject[];
  initialReference?: ResultRef;
  initialFilters?: ResultQuery;
  onAsk?: (ref: ResultRef, title: string) => void;
  syncUrl?: boolean;
  visible?: boolean;
  compact?: boolean;
  embedded?: boolean;
  onRecordCase?: (id: number, title: string) => void;
}
export default function ResultsPanel(props: ResultsProps) {
  const routed = useInRouterContext();
  return routed && props.syncUrl ? (
    <RoutedResults {...props} />
  ) : (
    <StandaloneResults {...props} />
  );
}
function RoutedResults(props: ResultsProps) {
  const location = useLocation();
  const nav = useNavigate();
  const writeSearch = useCallback(
    (search: string) => {
      nav({ pathname: location.pathname, search });
    },
    [nav, location.pathname],
  );
  return (
    <ResultsBrowser
      {...props}
      onAsk={
        props.onAsk ||
        ((ref, title) =>
          nav("/chat", {
            state: {
              draftKey: crypto.randomUUID(),
              projectId: ref.project_id,
              resultRef: ref,
              goal: `请基于“${title}”解释已验证结论与证据。`,
            },
          }))
      }
      routePath={location.pathname}
      routeSearch={location.search}
      writeSearch={writeSearch}
    />
  );
}
function StandaloneResults(props: ResultsProps) {
  const [search, setSearch] = useState(window.location.search);
  useEffect(() => {
    const pop = () => setSearch(window.location.search);
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const writeSearch = useCallback((next: string) => {
    window.history.pushState(
      window.history.state,
      "",
      `${window.location.pathname}${next}`,
    );
    setSearch(next);
  }, []);
  return (
    <ResultsBrowser
      {...props}
      routePath={window.location.pathname}
      routeSearch={search}
      writeSearch={writeSearch}
    />
  );
}
function ResultsBrowser({
  scope = {},
  projects = [],
  initialReference,
  initialFilters,
  onAsk,
  syncUrl = false,
  visible = true,
  compact = false,
  embedded = false,
  onRecordCase,
  routePath,
  routeSearch,
  writeSearch,
}: ResultsProps & {
  routePath: string;
  routeSearch: string;
  writeSearch: (value: string) => void;
}) {
  const params = new URLSearchParams(syncUrl ? routeSearch : "");
  const parsedTaskId = Number(params.get("task_id"));
  const taskId = scope.task_id ?? (syncUrl && Number.isSafeInteger(parsedTaskId) && parsedTaskId > 0 ? parsedTaskId : undefined);
  const roundId = scope.assessment_round_id ?? (syncUrl && Number(params.get('assessment_round_id')) > 0 ? Number(params.get('assessment_round_id')) : undefined);
  const cycle = scope.execution_cycle ?? (taskId && syncUrl && Number(params.get('execution_cycle')) > 0 ? Number(params.get('execution_cycle')) : undefined);
  const [category, setCategory] = useState(params.get("category") || initialFilters?.kind || "all");
  const [q, setQ] = useState(params.get("q") || initialFilters?.q || "");
  const [search, setSearch] = useState(q);
  const [verification, setVerification] = useState<string | undefined>(
    params.get("verification") || initialFilters?.verification || undefined,
  );
  const [delivery, setDelivery] = useState<string | undefined>(
    params.get("delivery") || initialFilters?.delivery || undefined,
  );
  const [projectId, setProjectId] = useState<number | undefined>(
    scope.project_id || Number(params.get("project_id")) || undefined,
  );
  const [related, setRelated] = useState(
    scope.include_related ?? params.get("include_related") !== "false",
  );
  const [page, setPage] = useState(
    Math.max(1, Number(params.get("page")) || initialFilters?.page || 1),
  );
  const pageSize = initialFilters?.page_size || 25;
  const [payload, setData] = useState<ResultPage>();
  const [dataScope, setDataScope] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ResultRef | undefined>(
    initialReference ||
      (params.get("kind") && params.get("id")
        ? {
            kind: params.get("kind") as ResultKind,
            id: params.get("id")!,
            snapshot_id: Number(params.get('snapshot_id')) || undefined,
            assessment_round_id: roundId,
            project_id:
              scope.project_id || Number(params.get("project_id")) || undefined,
          }
        : undefined),
  );
  const [refresh, setRefresh] = useState(0);
  const seq = useRef(0);
  // Route changes restore all filters together before effects run; own writes already match local state.
  const seenSearch = useRef(routeSearch);
  if (syncUrl && seenSearch.current !== routeSearch) {
    seenSearch.current = routeSearch;
    const restored = new URLSearchParams(routeSearch);
    setCategory(restored.get("category") || "all");
    setQ(restored.get("q") || "");
    setSearch(restored.get("q") || "");
    setVerification(restored.get("verification") || undefined);
    setDelivery(restored.get("delivery") || undefined);
    setPage(Math.max(1, Number(restored.get("page")) || 1));
    setRelated(restored.get("include_related") !== "false");
    setProjectId(
      scope.project_id || Number(restored.get("project_id")) || undefined,
    );
    setSelected(
      restored.get("kind") && restored.get("id")
        ? {
            kind: restored.get("kind") as ResultKind,
            id: restored.get("id")!,
            snapshot_id: Number(restored.get('snapshot_id')) || undefined,
            assessment_round_id: roundId,
            project_id:
              scope.project_id ||
              Number(restored.get("project_id")) ||
              undefined,
          }
        : undefined,
    );
  }
  const queryScope = JSON.stringify({
    ...scope,
    task_id: taskId,
    assessment_round_id: roundId,
    execution_cycle: cycle,
    project_id: scope.project_id || projectId,
    include_related: related,
  });
  const data = dataScope === queryScope ? payload : undefined;
  const key = JSON.stringify(scope);
  const previousScope = useRef(key);
  useEffect(() => {
    if (previousScope.current === key) return;
    previousScope.current = key;
    setProjectId(scope.project_id);
    setPage(1);
    setData(undefined);
    setSelected(initialReference);
  }, [key]);
  useEffect(() => {
    if (initialReference) setSelected(initialReference);
  }, [initialReference?.kind, initialReference?.id, initialReference?.task_id]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (q !== search) {
        setSearch(q);
        setPage(1);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [q]);
  useEffect(() => {
    const generation = ++seq.current;
    setLoading(true);
    void getResults({
      ...scope,
      task_id: taskId,
      ...(roundId ? { assessment_round_id: roundId } : {}),
      ...(cycle ? { execution_cycle: cycle } : {}),
      project_id: scope.project_id || projectId,
      kind: category,
      verification,
      delivery,
      q: search || undefined,
      page,
      page_size: pageSize,
      include_related: related,
    })
      .then((value) => {
        if (!Array.isArray(value.items) || !value.summary)
          throw new Error("成果接口未返回有效的分页数据");
        if (seq.current !== generation) return;
        setData(value);
        setDataScope(queryScope);
        setError("");
      })
      .catch((cause) => {
        if (seq.current !== generation) return;
        setError(apiErrorMessage(cause, "成果读取失败"));
        if (
          [401, 403, 404].includes(
            (cause as { response?: { status?: number } }).response?.status || 0,
          )
        ) {
          setData(undefined);
          setSelected(undefined);
        }
      })
      .finally(() => {
        if (seq.current === generation) setLoading(false);
      });
    return () => {
      seq.current++;
    };
  }, [
    key,
    taskId,
    roundId,
    cycle,
    projectId,
    category,
    verification,
    delivery,
    search,
    page,
    pageSize,
    related,
    refresh,
  ]);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setRefresh((value) => value + 1);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [visible]);
  useEffect(() => {
    if (!syncUrl) return;
    const url = new URL(window.location.href);
    url.search = routeSearch;
    const values: Record<string, string | undefined> = {
      task_id: taskId ? String(taskId) : undefined,
      assessment_round_id: roundId ? String(roundId) : undefined,
      execution_cycle: cycle ? String(cycle) : undefined,
      snapshot_id: selected?.snapshot_id ? String(selected.snapshot_id) : undefined,
      category: category === "all" ? undefined : category,
      q: search || undefined,
      verification,
      delivery,
      page: page > 1 ? String(page) : undefined,
      include_related: related ? undefined : "false",
      kind: selected?.kind,
      id: selected?.id,
      work_id: scope.work_id ? String(scope.work_id) : undefined,
    };
    for (const [name, value] of Object.entries(values))
      value ? url.searchParams.set(name, value) : url.searchParams.delete(name);
    if (!scope.project_id) {
      if (projectId) url.searchParams.set("project_id", String(projectId));
      else url.searchParams.delete("project_id");
    }
    if (routePath.startsWith(`${projectBasePath(routePath)}/`))
      url.searchParams.set("tab", scope.work_id ? "work" : "results");
    const next = url.search;
    if (next !== routeSearch) {
      seenSearch.current = next;
      writeSearch(next);
    }
  }, [
    syncUrl,
    taskId,
    roundId,
    cycle,
    category,
    search,
    verification,
    delivery,
    page,
    related,
    selected?.kind,
    selected?.id,
    selected?.snapshot_id,
    projectId,
    routeSearch,
    routePath,
    writeSearch,
  ]);
  const summary = data?.summary;
  const ask =
    onAsk ||
    ((ref: ResultRef) =>
      window.location.assign(
        `/chat?project_id=${ref.project_id || ""}&result_kind=${ref.kind}&result_id=${encodeURIComponent(ref.id)}`,
      ));
  const choose = (value: string) => {
    setCategory(value);
    setPage(1);
    setSelected(undefined);
    setVerification(undefined);
    setDelivery(undefined);
  };
  const context = taskId ? `执行记录 #${taskId}${summary?.task_name ? ` · ${summary.task_name}` : ""}${cycle ? ` · 运行第 ${cycle} 次` : ''}` : roundId ? `评估轮次 #${roundId}${summary?.assessment_round_name ? ` · ${summary.assessment_round_name}` : ''}` : scope.work_id
    ? `工作 #${scope.work_id}${related ? " · 包含关联工作" : ""}`
    : scope.conversation_id
      ? "当前对话关联工作"
      : scope.project_id
        ? `项目 · ${projects.find((project) => project.id === scope.project_id)?.name || `#${scope.project_id}`}`
        : "获授权项目";
  const categories = [
    ["all", "全部"], ["case", "安全问题"], ["objective", "达成目标"], ["capability", "获得权限"], ["artifact", "利用产物"], ["evidence", "证据材料"], ["report", "评估报告"],
  ];
  if (!categories.some(([value]) => value === category) && resultLabels[category]) categories.push([category, resultLabels[category]]);
  const categoryCount = (kind: string) => {
    if (!summary) return "—";
    if (summary.restricted[kind]) return "受限";
    if (kind === "all") return summary.total;
    return summary.counts[kind] ?? 0;
  };
  const emptyTitle =
    search || verification || delivery
      ? "没有匹配的成果"
      : summary?.active_work_count
        ? "执行尚未结束，暂未形成此类成果"
        : "尚无此类归档成果";
  return (
    <section
      className="results-browser"
      aria-label="成果"
    >
      {error && (
        <div className="result-browser-error" role="alert">
          <span>{error}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setRefresh((value) => value + 1)}
          >
            重试
          </Button>
        </div>
      )}
      {selected ? (
        <>
          <div className="result-reader-toolbar">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelected(undefined)}
            >
              <ArrowLeft />
              返回成果列表
            </Button>
          </div>
          <ResultReader
            reference={selected}
            onSelect={setSelected}
            onAsk={ask}
            visible={visible}
            compact={compact}
          />
        </>
      ) : (
        <>
          {!embedded && <header className="result-browser-heading">
            <div className="result-browser-title">
              <h2>成果</h2>
              {context && <span>{context}</span>}
            </div>
            <IconButton
              label="刷新成果"
              disabled={loading}
              onClick={() => setRefresh((value) => value + 1)}
            >
              <RotateCw className={loading ? "animate-spin" : undefined} />
            </IconButton>
          </header>}
          {taskId && !embedded && <div className="result-execution-context">
            <span>当前展示此执行的成果与结论，历史执行保留独立来源。</span>
            <div>{!scope.task_id && <Button size="sm" variant="ghost" onClick={() => {
              const next = new URLSearchParams(routeSearch); next.delete("task_id"); next.delete("kind"); next.delete("id"); next.delete("page"); writeSearch(`?${next.toString()}`);
            }}>项目全部成果</Button>}<ExecutionRecordLink className="text-xs text-accent" taskId={taskId}>查看执行详情 →</ExecutionRecordLink></div>
          </div>}
          {!embedded && summary && <div className="result-overview-status" aria-label="成果汇总">
            <span><i className="bg-ok" />已验证漏洞 <strong>{summary.verified_findings}</strong></span>
            <span><i className="bg-warn" />待验证线索 <strong>{summary.pending_findings}</strong></span>
            <span>目标达成 <strong>{summary.achieved_objectives}</strong></span>
          </div>}
          {!embedded && <div className="result-browser-navigation">
            <nav className="result-browser-categories" aria-label="成果类别">
              {categories.map(([kind, label]) => <button key={kind} type="button" aria-pressed={category === kind} onClick={() => choose(kind)}>{label}<span>{categoryCount(kind)}</span></button>)}
            </nav>
            <div className="result-browser-search">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
              <Input
                className="pl-8"
                aria-label="搜索成果"
                placeholder="搜索成果、结论或目标"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          </div>}
          {!embedded && <div className="result-browser-tools">
            {!scope.project_id &&
              !scope.work_id &&
              !scope.conversation_id &&
              projects.length > 0 && (
                <SimpleSelect
                  ariaLabel="筛选成果项目"
                  triggerClassName="w-44"
                  value={projectId ? String(projectId) : "ALL"}
                  onValueChange={(value) => {
                    setProjectId(value === "ALL" ? undefined : Number(value));
                    setPage(1);
                  }}
                  options={[
                    { value: "ALL", label: "全部获授权项目" },
                    ...projects.map((value) => ({
                      value: String(value.id),
                      label: value.name,
                    })),
                  ]}
                />
              )}
              <span className="result-browser-count">
                {data?.total ?? "—"} 条成果{loading ? " · 更新中" : ""}
              </span>
              {(category !== "all" || search || verification || delivery) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCategory("all");
                    setQ("");
                    setSearch("");
                    setVerification(undefined);
                    setDelivery(undefined);
                    setPage(1);
                  }}
                >
                  清除筛选
                </Button>
              )}
          </div>}
          {(verification || delivery || scope.work_id && !related) && <p className="text-xs text-ink-3" aria-label="查询范围">{[verification && resultLabels[verification], delivery && resultLabels[delivery], scope.work_id && !related && "仅当前工作"].filter(Boolean).join(" · ")}</p>}
          {category === "report" && summary?.restricted.report ? (
            <div className="result-browser-restricted">
              {summary.restricted.report}
            </div>
          ) : (
            <div className="result-browser-surface">
              {loading && !data ? (
                <div
                  className="result-browser-loading"
                  role="status"
                  aria-label="正在读取成果"
                >
                  {Array.from({ length: 3 }, (_, index) => (
                    <SkeletonText key={index} lines={3} />
                  ))}
                </div>
              ) : data?.items.length ? (
                <ResultList
                  onRecordCase={onRecordCase}
                  compact={compact}
                  items={data.items}
                  onAsk={ask}
                  onSelect={(reference) => {
                    setSelected(reference);
                  }}
                />
              ) : (
                !error && (
                  <EmptyState
                    title={emptyTitle}
                    description={
                      search || verification || delivery
                        ? "调整分类或筛选后重试。"
                        : "成果随执行进度归档，验证结论与完整证据可在详情中查看。"
                    }
                    dashed={false}
                  />
                )
              )}
              {data && data.total > 0 && (
                <div className="result-browser-pagination">
                  <Pager
                    page={page}
                    pageSize={pageSize}
                    total={data.total}
                    onPageChange={setPage}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
