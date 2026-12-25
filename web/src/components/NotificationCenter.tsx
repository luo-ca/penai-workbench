import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { notificationsApi, watchNotifications, type NotificationItem, type PendingCounts } from "../api/notifications";
import { useAuth } from "../hooks/useAuth";
import { Button, Drawer, EmptyState, ErrorState, Skeleton, toast } from "../ui";
import { fmtTime } from "../ui/format";
import { APP_ROUTES } from "../product";
import {
  NotificationToastCard,
  formatNotificationSummary,
  getNotificationPopupPolicy,
} from "./NotificationToast";

interface StreamEntry {
  userId: number;
  refs: number;
  connected: boolean;
  controller: AbortController;
  subscribers: Set<(connected: boolean) => void>;
}

interface ToastHandler {
  navigate: (to: string) => void;
  isConsole: boolean;
  markRead: (id: number) => void;
}

let activeStream: StreamEntry | null = null;
let latestToastHandler: ToastHandler | null = null;
const seenToastIds = new Set<number>();

function rememberToastId(id: number): boolean {
  if (seenToastIds.has(id)) return false;
  if (seenToastIds.size >= 200) {
    const oldest = seenToastIds.values().next().value;
    if (oldest !== undefined) seenToastIds.delete(oldest);
  }
  seenToastIds.add(id);
  return true;
}

function subscribeNotificationStream(
  userId: number,
  client: QueryClient,
  onConnectedChange: (connected: boolean) => void,
): () => void {
  if (activeStream && activeStream.userId !== userId) {
    activeStream.controller.abort();
    activeStream = null;
    seenToastIds.clear();
  }

  if (!activeStream) {
    const controller = new AbortController();
    const entry: StreamEntry = {
      userId,
      refs: 0,
      connected: false,
      controller,
      subscribers: new Set(),
    };
    activeStream = entry;
    void watchNotifications(
      controller.signal,
      (event, payload) => {
        if (event === "pending.counts" && payload && typeof payload === "object") {
          client.setQueryData<PendingCounts>(["notifications", "pending-counts", userId], payload as PendingCounts);
        } else if (event === "notification.created") {
          void client.invalidateQueries({ queryKey: ["notifications", "list", userId] });
          void client.invalidateQueries({ queryKey: ["notifications", "pending-counts", userId] });
          const notif =
            payload && typeof payload === "object" && "notification" in payload
              ? (payload as { notification?: NotificationItem }).notification
              : undefined;
          if (notif?.approval_kind === "project") {
            void client.invalidateQueries({ queryKey: ["projects"] });
          }
          const policy = notif ? getNotificationPopupPolicy(notif) : null;
          if (notif && policy && !notif.is_read && rememberToastId(notif.id)) {
            toast.custom(
              (toastId) => (
                <NotificationToastCard
                  item={notif}
                  policy={policy}
                  onDismiss={() => toast.dismiss(toastId)}
                  onAction={() => {
                    toast.dismiss(toastId);
                    const handler = latestToastHandler;
                    if (handler) {
                      handler.markRead(notif.id);
                      handler.navigate(resolveNotificationTarget(notif));
                    }
                  }}
                />
              ),
              {
                id: `notif-${notif.id}`,
                toasterId: "notifications",
                duration: policy.duration,
              },
            );
          }
        }
      },
      (connected) => {
        if (activeStream !== entry) return;
        entry.connected = connected;
        entry.subscribers.forEach((fn) => fn(connected));
      },
    );
  }

  const current = activeStream;
  current.refs += 1;
  current.subscribers.add(onConnectedChange);
  onConnectedChange(current.connected);

  return () => {
    current.subscribers.delete(onConnectedChange);
    current.refs -= 1;
    if (current.refs <= 0) {
      current.controller.abort();
      if (activeStream === current) {
        activeStream = null;
      }
    }
  };
}

export function usePendingCounts() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setSseConnected(false);
      return;
    }
    return subscribeNotificationStream(user.id, client, setSseConnected);
  }, [user?.id, client]);

  return useQuery({
    queryKey: ["notifications", "pending-counts", user?.id],
    queryFn: ({ signal }) => notificationsApi.pendingCounts({ signal }),
    enabled: !!user,
    // SSE 正常连接时实时推送 pending.counts，仅断线降级时兜底轮询
    refetchInterval: sseConnected ? false : 30000,
  });
}

export function resolveNotificationTarget(item: NotificationItem): string {
  if (item.event_type === "human_intervention_pending" || item.detail_url.includes("kind=human")) {
    const queryIndex = item.detail_url.indexOf("?");
    const search = new URLSearchParams(queryIndex >= 0 ? item.detail_url.slice(queryIndex + 1) : "");
    search.set("kind", "human");
    search.delete("tab");
    return `${APP_ROUTES.approvals}?${search.toString()}`;
  }
  if (item.approval_kind === "operation" && item.approval_id) {
    return `${APP_ROUTES.approvals}?approval=${item.approval_id}`;
  }
  if (item.approval_kind === "project") {
    const base = APP_ROUTES.projects;
    if (item.event_type === "project_request") {
      return item.project_id ? `${base}/${item.project_id}?tab=requests` : `${base}?view=approvals`;
    }
    return item.project_id ? `${base}/${item.project_id}` : `${base}?view=requests`;
  }
  if (item.approval_kind === "copilot" || item.detail_url.includes("conversation=")) {
    const queryIndex = item.detail_url.indexOf("?");
    const search = new URLSearchParams(queryIndex >= 0 ? item.detail_url.slice(queryIndex + 1) : "");
    const convId = search.get("conversation");
    if (convId && Number(convId) > 0) {
      return `/chat/conversations/${convId}`;
    }
  }
  if (item.work_id && item.project_id) {
    return `${APP_ROUTES.projects}/${item.project_id}?tab=works&work_id=${item.work_id}`;
  }
  if (item.task_id) {
    return `/chat/execution-runs/${item.task_id}`;
  }
  if (item.project_id) {
    return `${APP_ROUTES.projects}/${item.project_id}`;
  }
  if (item.detail_url.startsWith("/")) {
    return item.detail_url;
  }
  return APP_ROUTES.chat;
}

export default function NotificationCenter({ isConsole: _isConsole = false }: { isConsole?: boolean }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const counts = usePendingCounts();
  const list = useQuery({
    queryKey: ["notifications", "list", user?.id, unreadOnly],
    queryFn: ({ signal }) => notificationsApi.list({ unread_only: unreadOnly, limit: 40, offset: 0 }, { signal }),
    enabled: !!user && open,
  });

  const invalidateAll = () => {
    void client.invalidateQueries({ queryKey: ["notifications", "list", user?.id] });
    void client.invalidateQueries({ queryKey: ["notifications", "pending-counts", user?.id] });
  };

  const readOne = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onSuccess: invalidateAll,
  });

  const readAll = useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSuccess: invalidateAll,
  });

  const markReadMutate = readOne.mutate;
  useEffect(() => {
    const handler: ToastHandler = {
      navigate: (to) => nav(to),
      isConsole: false,
      markRead: (id) => markReadMutate(id),
    };
    latestToastHandler = handler;
    return () => {
      if (latestToastHandler === handler) {
        latestToastHandler = null;
      }
    };
  }, [nav, markReadMutate]);

  const unread = counts.data?.unread_notifications ?? 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="消息通知"
        title="消息通知"
        className="relative flex size-8 shrink-0 items-center justify-center rounded-sm border border-line bg-canvas text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      <Drawer
        open={open}
        onOpenChange={setOpen}
        title="消息通知中心"
        width={460}
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2">
              <input
                type="checkbox"
                className="size-3.5 accent-[var(--accent)]"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              仅看未读
            </label>
            <Button
              variant="ghost"
              size="sm"
              disabled={unread === 0 || readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              <CheckCheck className="size-3.5" />
              全部标为已读
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-2">
          {list.isPending && <Skeleton className="h-28" />}
          {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
          {list.data && list.data.items.length === 0 && (
            <EmptyState
              icon={Bell}
              title={unreadOnly ? "暂无未读消息" : "暂无通知消息"}
              description="高危审批、项目申请、工作终态和监测发现都会在这里实时汇总。"
              dashed={false}
            />
          )}
          {list.data?.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (!item.is_read) readOne.mutate(item.id);
                setOpen(false);
                nav(resolveNotificationTarget(item));
              }}
              className={`flex flex-col gap-1.5 rounded-sm border p-3 text-left transition-colors hover:bg-hover ${
                item.is_read ? "border-line bg-canvas/60 opacity-80" : "border-accent/40 bg-accent-soft/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  {!item.is_read && <span className="mr-1.5 inline-block size-2 rounded-full bg-accent" />}
                  {item.title}
                </span>
                <span className="shrink-0 text-[11px] text-ink-3">
                  {item.created_at ? fmtTime(item.created_at) : ""}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-ink-2">{formatNotificationSummary(item.summary)}</p>
            </button>
          ))}
        </div>
      </Drawer>
    </>
  );
}
