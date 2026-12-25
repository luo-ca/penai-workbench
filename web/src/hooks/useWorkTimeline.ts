import { useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../api/errors";
import {
  getTaskTimeline,
  getWorkTimeline,
  type WorkSnapshot,
  type WorkTimeline,
} from "../api/chat";

function isCanceledError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ERR_CANCELED"
  );
}

/**
 * 订阅 Work 的结构化执行时间线，并在任务运行中通过任务 SSE 事件实时节流刷新。
 * 不依赖 QueryClientProvider，确保可在独立测试或任意宿主容器中使用。
 */
export function useWorkTimeline(work?: WorkSnapshot) {
  const [state, setState] = useState<{
    workId?: number;
    timeline?: WorkTimeline;
    loading: boolean;
    error?: string;
  }>({ loading: false });
  const [reloadToken, setReloadToken] = useState(0);

  const workId = work?.id;
  const hasDetailSource = Boolean(
    work &&
      (work.tasks.length > 0 || work.events.length > 0) &&
      typeof getWorkTimeline === "function",
  );
  const taskSignature =
    work?.tasks.map((task) => `${task.id}:${task.status}`).join(",") ?? "";
  const activeTaskIds = (work?.tasks ?? [])
    .filter((task) => !task.completed_at)
    .map((task) => task.id)
    .slice(-2);
  const activeTaskKey = activeTaskIds.join(",");
  const workFinished = Boolean(
    work?.completed_at ||
      (work &&
        ["COMPLETED", "FAILED", "CANCELLED", "REVOKED", "PARTIAL"].includes(
          work.status,
        )),
  );

  useEffect(() => {
    if (!workId || !hasDetailSource) {
      setState({ workId, timeline: undefined, loading: false });
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({
      workId,
      timeline: prev.workId === workId ? prev.timeline : undefined,
      loading: prev.workId !== workId || !prev.timeline,
    }));

    void Promise.resolve(getWorkTimeline(workId, controller.signal))
      .then((timeline) => {
        if (controller.signal.aborted) return;
        setState({ workId, timeline: timeline ?? undefined, loading: false });
      })
      .catch((error) => {
        if (controller.signal.aborted || isCanceledError(error)) return;
        setState((prev) => ({
          workId,
          timeline: prev.workId === workId ? prev.timeline : undefined,
          loading: false,
          error: apiErrorMessage(error, "执行时间线读取失败"),
        }));
      });

    return () => controller.abort();
  }, [
    workId,
    hasDetailSource,
    work?.last_event_id,
    work?.status,
    work?.stage,
    taskSignature,
    reloadToken,
  ]);

  const throttleTimer = useRef<number>();
  useEffect(() => {
    if (
      !workId ||
      workFinished ||
      !activeTaskKey ||
      typeof EventSource === "undefined"
    ) {
      return;
    }
    const taskIds = activeTaskKey
      .split(",")
      .map((value) => Number(value))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!taskIds.length) return;

    const triggerRefresh = () => {
      if (throttleTimer.current) return;
      throttleTimer.current = window.setTimeout(() => {
        throttleTimer.current = undefined;
        setReloadToken((n) => n + 1);
      }, 600);
    };

    const sources = taskIds.map((id) => {
      const source = new EventSource(`/api/tasks/${id}/events?tail=1`, {
        withCredentials: true,
      });
      source.addEventListener("snapshot", triggerRefresh);
      source.addEventListener("logs", triggerRefresh);
      source.addEventListener("done", () => {
        if (throttleTimer.current) {
          window.clearTimeout(throttleTimer.current);
          throttleTimer.current = undefined;
        }
        setReloadToken((n) => n + 1);
        source.close();
      });
      return source;
    });

    return () => {
      if (throttleTimer.current) {
        window.clearTimeout(throttleTimer.current);
        throttleTimer.current = undefined;
      }
      sources.forEach((source) => source.close());
    };
  }, [workId, workFinished, activeTaskKey]);

  const timeline = state.workId === workId ? state.timeline : undefined;
  return {
    timeline,
    loading: state.workId === workId ? state.loading : false,
    error: state.workId === workId ? state.error : undefined,
    refresh: () => setReloadToken((n) => n + 1),
  };
}

/**
 * 供右侧任务详情阅读器按需拉取单任务结构化时间线。
 */
export function useTaskTimeline(taskId?: number, active = true) {
  const [state, setState] = useState<{
    taskId?: number;
    timeline?: WorkTimeline;
    loading: boolean;
    error?: string;
  }>({ loading: false });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!taskId || !active || typeof getTaskTimeline !== "function") {
      setState({ taskId, timeline: undefined, loading: false });
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({
      taskId,
      timeline: prev.taskId === taskId ? prev.timeline : undefined,
      loading: prev.taskId !== taskId || !prev.timeline,
    }));

    void Promise.resolve(getTaskTimeline(taskId, controller.signal))
      .then((timeline) => {
        if (controller.signal.aborted) return;
        setState({ taskId, timeline: timeline ?? undefined, loading: false });
      })
      .catch((error) => {
        if (controller.signal.aborted || isCanceledError(error)) return;
        setState((prev) => ({
          taskId,
          timeline: prev.taskId === taskId ? prev.timeline : undefined,
          loading: false,
          error: apiErrorMessage(error, "任务执行时间线读取失败"),
        }));
      });

    return () => controller.abort();
  }, [taskId, active, reloadToken]);

  return {
    timeline: state.taskId === taskId ? state.timeline : undefined,
    loading: state.taskId === taskId ? state.loading : false,
    error: state.taskId === taskId ? state.error : undefined,
    refresh: () => setReloadToken((n) => n + 1),
  };
}
