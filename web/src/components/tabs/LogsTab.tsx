import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Download } from "lucide-react";
import api from "../../api/client";
import { apiErrorMessage, isCanceledError } from "../../api/errors";
import type { LogRec } from "../../api/types";
import { Checkbox, fmtTime } from "../../ui";
import { browserTimeZone } from "../../ui/format";
import { cn } from "../../ui/cn";
import { ActionEntityLink, FindingEntityLink } from "../EntityLinks";

const LEVEL_COLOR: Record<string, string> = {
  DEBUG: "text-ink-3",
  INFO: "text-ink-2",
  WARN: "text-warn",
  WARNING: "text-warn",
  ERROR: "text-danger",
};

const EVENT_GROUPS = [
  { value: "", label: "全部日志" },
  { value: "governance", label: "治理事件" },
  { value: "reasoning", label: "推演调度" },
  { value: "intent", label: "意图队列" },
  { value: "worker", label: "Worker" },
];

type LogsTabPreset = {
  eventGroup?: string;
  token?: number;
};

const ESTIMATED_ROW_HEIGHT = 26;
const OVERSCAN_ROWS = 16;

function extraMetadataEntries(extra?: Record<string, unknown> | null): [string, unknown][] {
  if (!extra || typeof extra !== "object") return [];
  return Object.entries(extra).filter(
    ([k, v]) => k !== "event_type" && v !== null && v !== undefined && v !== "",
  );
}

/** 根据前缀和做二分查找，得出当前可视区起点下标，保持展开详情后依然可变高度虚拟化。 */
function lowerBound(prefixSums: number[], target: number): number {
  let lo = 0;
  let hi = prefixSums.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (prefixSums[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export default function LogsTab({
  taskId,
  preset,
  terminal = false,
  sseConnected = false,
  fillHeight = false,
}: {
  taskId: number;
  preset?: LogsTabPreset;
  terminal?: boolean;
  sseConnected?: boolean;
  fillHeight?: boolean;
}) {
  const [logs, setLogs] = useState<LogRec[]>([]);
  const lastId = useRef(0);
  const inFlightRef = useRef(false);
  const heightsRef = useRef<Map<number, number>>(new Map());
  const rowObserversRef = useRef<Map<number, ResizeObserver>>(new Map());
  const lastScrollTopRef = useRef(0);
  const programmaticScrollRef = useRef(false);

  const [heightVersion, setHeightVersion] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [eventGroup, setEventGroup] = useState(preset?.eventGroup ?? "");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(500);

  useEffect(() => {
    setLogs([]);
    lastId.current = 0;
    heightsRef.current.clear();
    setScrollTop(0);
    setLoadError("");
  }, [taskId, eventGroup]);

  useEffect(() => {
    setLogs([]);
    lastId.current = 0;
    heightsRef.current.clear();
    setScrollTop(0);
    setLoadError("");
    setEventGroup(preset?.eventGroup ?? "");
  }, [taskId, preset?.eventGroup, preset?.token]);

  const fetchIncremental = useCallback(
    async (isAlive: () => boolean, signal?: AbortSignal) => {
      if (paused || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const params = new URLSearchParams({
          after_id: String(lastId.current),
          limit: "500",
        });
        if (eventGroup) params.set("event_group", eventGroup);
        const { data } = await api.get<LogRec[]>(`/api/tasks/${taskId}/logs?${params.toString()}`, {
          signal,
        });
        if (!isAlive()) return;
        setLoadError("");
        if (data.length === 0) return;
        lastId.current = Math.max(lastId.current, data[data.length - 1].id);
        setLogs((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev, ...data.filter((item) => !seen.has(item.id))];
          return merged.slice(-2000);
        });
      } catch (error) {
        if (isCanceledError(error) || !isAlive()) return;
        setLoadError(apiErrorMessage(error, "日志拉取失败，将自动重试"));
      } finally {
        inFlightRef.current = false;
      }
    },
    [eventGroup, paused, taskId],
  );

  // 初始拉取历史日志；切换任务或分组时立即补齐基准数据
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    void fetchIncremental(() => alive, controller.signal);
    return () => {
      alive = false;
      controller.abort();
    };
  }, [fetchIncremental]);

  // 运行中且（SSE 未连接或开启分组筛选）时才轮询兜底，页签隐藏时暂停轮询，恢复可见时立即补偿一次
  useEffect(() => {
    const needPolling = !terminal && !paused && (!sseConnected || Boolean(eventGroup));
    if (!needPolling) return;
    let alive = true;
    let activeController: AbortController | null = null;
    const run = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      activeController?.abort();
      activeController = new AbortController();
      void fetchIncremental(() => alive, activeController.signal);
    };
    const timer = window.setInterval(run, 2500);
    const onVisibility = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      activeController?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [terminal, paused, sseConnected, eventGroup, fetchIncremental]);

  // 监听 SSE 实时推送日志帧
  useEffect(() => {
    if (terminal || typeof window === "undefined") return;
    const onSseLogs = (event: Event) => {
      if (paused || eventGroup) return;
      const detail = (event as CustomEvent<{ task_id: number; items: LogRec[] }>).detail;
      if (!detail || detail.task_id !== taskId || !Array.isArray(detail.items)) return;
      const fresh = detail.items.filter((item) => item.id > lastId.current);
      if (fresh.length === 0) return;
      lastId.current = fresh[fresh.length - 1].id;
      setLogs((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...fresh.filter((item) => !seen.has(item.id))].slice(-2000);
      });
    };
    window.addEventListener("penai:task-logs", onSseLogs);
    return () => window.removeEventListener("penai:task-logs", onSseLogs);
  }, [taskId, paused, eventGroup, terminal]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const updateHeight = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    updateHeight();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = boxRef.current;
    if (!el) return;
    programmaticScrollRef.current = true;
    el.scrollTop = el.scrollHeight;
    lastScrollTopRef.current = el.scrollTop;
    setScrollTop(el.scrollTop);
    window.requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
  }, []);

  useEffect(() => {
    if (autoScroll) scrollToBottom();
  }, [logs, autoScroll, heightVersion, scrollToBottom]);

  useEffect(() => {
    const observers = rowObserversRef.current;
    return () => {
      observers.forEach((obs) => obs.disconnect());
      observers.clear();
    };
  }, []);

  const toggleExtra = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const measureRowRef = useCallback(
    (logId: number) => (node: HTMLDivElement | null) => {
      const existing = rowObserversRef.current.get(logId);
      if (existing) {
        existing.disconnect();
        rowObserversRef.current.delete(logId);
      }
      if (!node) return;
      const recordHeight = () => {
        const h = node.getBoundingClientRect().height;
        if (h > 0 && Math.abs((heightsRef.current.get(logId) ?? 0) - h) > 1) {
          heightsRef.current.set(logId, h);
          setHeightVersion((v) => v + 1);
        }
      };
      recordHeight();
      if (typeof ResizeObserver !== "undefined") {
        const obs = new ResizeObserver(recordHeight);
        obs.observe(node);
        rowObserversRef.current.set(logId, obs);
      }
    },
    [],
  );

  // 可变高度虚拟化：展开详情后仍保留窗口裁剪，防止大量日志+多条展开卡顿
  const virtualized = logs.length > 100;
  const windowSlice = useMemo(() => {
    if (!virtualized) {
      return { items: logs, topSpacer: 0, bottomSpacer: 0 };
    }
    const n = logs.length;
    const prefixEnds = new Array<number>(n);
    let acc = 0;
    for (let i = 0; i < n; i += 1) {
      acc += heightsRef.current.get(logs[i].id) ?? ESTIMATED_ROW_HEIGHT;
      prefixEnds[i] = acc;
    }
    const firstVisible = lowerBound(prefixEnds, scrollTop);
    const lastVisible = lowerBound(prefixEnds, scrollTop + viewportHeight);
    const start = Math.max(0, firstVisible - OVERSCAN_ROWS);
    const end = Math.min(n, lastVisible + OVERSCAN_ROWS + 1);
    const topSpacer = start > 0 ? prefixEnds[start - 1] : 0;
    const bottomSpacer = Math.max(0, acc - (end > 0 ? prefixEnds[end - 1] : 0));
    return {
      items: logs.slice(start, end),
      topSpacer,
      bottomSpacer,
    };
    // heightVersion triggers recomputation whenever a measured row changes height
  }, [logs, scrollTop, viewportHeight, virtualized, heightVersion]);

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const nextTop = el.scrollTop;
    setScrollTop(nextTop);

    if (!programmaticScrollRef.current) {
      const distFromBottom = el.scrollHeight - nextTop - el.clientHeight;
      if (nextTop < lastScrollTopRef.current && distFromBottom > 40) {
        setAutoScroll(false);
      } else if (distFromBottom <= 16) {
        setAutoScroll(true);
      }
    }
    lastScrollTopRef.current = nextTop;
  };

  return (
    <div
      className={cn(
        "relative flex flex-col rounded-lg border border-line bg-surface shadow-card",
        fillHeight ? "h-full min-h-[360px] flex-1" : "h-[560px]",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium text-ink">
          <span>实时日志流</span>
          <span className="font-mono text-xs text-ink-3">({logs.length})</span>
          {terminal ? (
            <span className="text-xs font-normal text-ink-3">· 已归档</span>
          ) : sseConnected && !eventGroup ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-normal text-ok">
              <span className="size-1.5 rounded-full bg-ok" />
              SSE 实时流
            </span>
          ) : null}
          {loadError && <span className="text-xs font-normal text-danger">{loadError}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5 text-ink-3">
            <Checkbox
              checked={autoScroll}
              onCheckedChange={(checked) => {
                const next = checked === true;
                setAutoScroll(next);
                if (next) scrollToBottom();
              }}
              aria-label="自动滚动"
            />
            自动滚动
          </label>
          {!terminal && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={`rounded border px-2 py-0.5 transition-colors ${
                paused
                  ? "border-warn bg-warn/15 font-medium text-warn"
                  : "border-line bg-surface text-ink-2 hover:bg-hover"
              }`}
            >
              {paused ? "已暂停" : "实时"}
            </button>
          )}
          <a
            href={`/api/tasks/${taskId}/logs/download?tz=${encodeURIComponent(browserTimeZone())}`}
            download
            className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2 py-0.5 text-ink-2 transition-colors hover:bg-hover"
          >
            <Download className="size-3.5" aria-hidden="true" />
            下载完整日志
          </a>
          <button
            type="button"
            onClick={() => {
              // 仅清空屏幕缓存，保留 lastId.current，避免下一轮增量请求把旧日志全部拉回
              setLogs([]);
              heightsRef.current.clear();
              setScrollTop(0);
            }}
            className="rounded border border-line bg-surface px-2 py-0.5 text-ink-2 transition-colors hover:bg-hover"
          >
            清屏
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 border-b border-line bg-canvas px-4 py-2">
        {EVENT_GROUPS.map((item) => (
          <button
            type="button"
            key={item.value || "all"}
            onClick={() => setEventGroup(item.value)}
            className={`rounded border px-2.5 py-1 text-[11px] transition-colors ${
              eventGroup === item.value
                ? "border-accent bg-accent-soft font-medium text-accent"
                : "border-line bg-surface text-ink-2 hover:bg-hover"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        ref={boxRef}
        onScroll={handleScroll}
        className="flex-1 overflow-auto bg-log p-3 font-mono text-[11px] leading-relaxed"
      >
        {windowSlice.topSpacer > 0 && <div style={{ height: windowSlice.topSpacer }} aria-hidden="true" />}
        {windowSlice.items.map((l) => {
          const extras = extraMetadataEntries(l.extra);
          const actionId = (l.extra?.action_id ?? l.extra?.action_ledger_id) as number | undefined;
          const findingId = l.extra?.finding_id as number | undefined;
          const isExpanded = expandedIds.has(l.id);
          return (
            <div key={l.id} ref={measureRowRef(l.id)} className="rounded px-1 py-0.5 hover:bg-hover">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="shrink-0 text-ink-3">{fmtTime(l.timestamp).slice(5)}</span>
                <span className={`w-12 shrink-0 font-medium ${LEVEL_COLOR[l.level] ?? "text-ink-3"}`}>
                  {l.level}
                </span>
                <span className="w-28 shrink-0 truncate text-accent">{l.module}</span>
                {l.event_type && (
                  <span className="shrink-0 text-accent/80">[{l.event_type}]</span>
                )}
                <span className="min-w-[200px] flex-1 break-all text-ink">{l.message}</span>
                {actionId != null && <ActionEntityLink id={actionId} />}
                {findingId != null && <FindingEntityLink id={findingId} />}
                {extras.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleExtra(l.id)}
                    className="rounded border border-line px-1.5 py-0 text-[10px] text-ink-3 hover:text-ink"
                  >
                    {isExpanded ? "收起字段" : `详情(${extras.length})`}
                  </button>
                )}
              </div>
              {isExpanded && extras.length > 0 && (
                <pre className="ml-16 mt-1 overflow-auto rounded border border-line bg-surface p-2 text-[10.5px] text-ink-2">
                  {JSON.stringify(Object.fromEntries(extras), null, 2)}
                </pre>
              )}
            </div>
          );
        })}
        {windowSlice.bottomSpacer > 0 && <div style={{ height: windowSlice.bottomSpacer }} aria-hidden="true" />}
        {logs.length === 0 && <div className="py-4 text-center text-ink-3">等待日志输出...</div>}
      </div>

      {!autoScroll && logs.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setAutoScroll(true);
            scrollToBottom();
          }}
          className="absolute bottom-4 right-5 inline-flex items-center gap-1 rounded-full border border-line-strong bg-elevated px-3 py-1.5 text-xs font-medium text-ink shadow-pop transition-colors hover:bg-hover cursor-pointer"
        >
          <ArrowDown className="size-3.5 text-accent" />
          回到底部
        </button>
      )}
    </div>
  );
}
