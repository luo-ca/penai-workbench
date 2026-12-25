import { useSyncExternalStore } from "react";
import { getState, watchConversation, type ConversationEvent, type WorkMessage, type WorkState } from "../api/chat";
import { apiErrorMessage } from "../api/errors";

type Snapshot = { data?: WorkState; loading: boolean; error?: string; revoked?: boolean; streamVersion: number; lastSyncedAt?: number; reconnecting?: boolean };
const empty: Snapshot = { loading: false, streamVersion: 0 };
const noopSubscribe = () => () => {};
const getEmptySnapshot = () => empty;
const MAX_INACTIVE_STORES = 20;
const entries = new Map<number, ConversationStore>();

function disposeStore(store: ConversationStore) {
  store.disposed = true;
  store.generation++;
  store.controller?.abort();
  store.controller = undefined;
  window.clearInterval(store.poller);
  store.poller = undefined;
  document.removeEventListener("visibilitychange", store.refreshWhenVisible);
}

function pruneInactiveStores() {
  if (entries.size <= MAX_INACTIVE_STORES) return;
  for (const [key, store] of entries) {
    if (entries.size <= MAX_INACTIVE_STORES) break;
    if (store.listeners.size === 0) {
      disposeStore(store);
      entries.delete(key);
    }
  }
}

class ConversationStore {
  snapshot: Snapshot = { loading: true, streamVersion: 0 };
  listeners = new Set<() => void>();
  controller?: AbortController;
  poller?: number;
  disposed = false;
  generation = 0;
  refreshing = false;
  refreshAgain = false;
  messageEvents = new Map<number, { cursor: number; message: WorkMessage }>();
  constructor(readonly id: number) {}

  refreshWhenVisible = () => {
    if (!document.hidden) void this.refresh();
  };

  update(next: Omit<Snapshot, "streamVersion"> & { streamVersion?: number }) {
    if (next.revoked) this.messageEvents.clear();
    this.snapshot = {
      ...next,
      streamVersion: next.streamVersion ?? this.snapshot.streamVersion,
    };
    this.listeners.forEach((fn) => fn());
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    if (this.listeners.size === 1) {
      void this.refresh();
      document.addEventListener("visibilitychange", this.refreshWhenVisible);
      this.poller = window.setInterval(() => {
        const data = this.snapshot.data;
        if ((data?.run && !data.run.completed_at) || data?.works?.some((work) => !work.completed_at) ||
            data?.authorization_requests?.some((request) => request.status === "PENDING") ||
            data?.queued_messages?.some((item) => item.status === "QUEUED")) this.refreshWhenVisible();
      }, 4000);
    }
    return () => {
      this.listeners.delete(fn);
      if (!this.listeners.size) {
        this.controller?.abort();
        this.controller = undefined;
        window.clearInterval(this.poller);
        this.poller = undefined;
        document.removeEventListener("visibilitychange", this.refreshWhenVisible);
      }
    };
  };

  getSnapshot = () => this.snapshot;

  onEvent = (event?: ConversationEvent) => {
    if (this.disposed || this.snapshot.revoked) return;
    if (!event && this.snapshot.data && !this.snapshot.reconnecting) {
      this.update({ ...this.snapshot, reconnecting: true });
    }
    if (event?.type === "assistant.delta" && this.snapshot.data) {
      const data = this.snapshot.data;
      const targetId = event.data.message_id;
      const runId = event.data.run_id;
      const nextContent = event.data.content ?? "";
      let found = false;
      const updated = data.messages.map((item) => {
        if (
          (targetId && item.id === targetId) ||
          (!targetId && item.role === "assistant" && item.metadata.streaming && (!runId || item.metadata.run_id === runId)) ||
          (item.id < 0 && item.metadata.run_id === runId)
        ) {
          found = true;
          return { ...item, content: nextContent, metadata: { ...item.metadata, streaming: true } };
        }
        return item;
      });
      if (!found && nextContent) {
        updated.push({
          id: -(runId || Date.now()),
          role: "assistant",
          content: nextContent,
          created_at: new Date().toISOString(),
          metadata: { run_id: runId, streaming: true },
        });
      }
      this.update({
        ...this.snapshot,
        data: { ...data, messages: updated },
        streamVersion: this.snapshot.streamVersion + 1,
      });
      return;
    }
    const message = event?.data.message;
    if (event?.type !== "assistant.updated" || !message || !this.snapshot.data) {
      void this.refresh();
      return;
    }
    if (event.id <= this.snapshot.data.last_event_id) return;
    this.messageEvents.set(message.id, { cursor: event.id, message });
    const data = this.snapshot.data;
    const messages = data.messages
      .filter((item) => item.id !== message.id && !(item.id < 0 && message.metadata.run_id && item.metadata.run_id === message.metadata.run_id))
      .concat(message)
      .sort(compareMessages);
    this.update({
      ...this.snapshot,
      data: { ...data, messages, last_event_id: Math.max(data.last_event_id, event.id) },
      streamVersion: this.snapshot.streamVersion + 1,
    });
  };

  loadOlder = async () => {
    const oldest = this.snapshot.data?.oldest_message_id ?? this.snapshot.data?.messages[0]?.id;
    if (this.disposed || !oldest || !this.snapshot.data?.has_more) return;
    const older = await getState(this.id, { before_id: oldest, limit: 80 });
    if (this.disposed || !this.snapshot.data) return;
    const existingIds = new Set(this.snapshot.data.messages.map((m) => m.id));
    const merged = [...older.messages.filter((m) => !existingIds.has(m.id)), ...this.snapshot.data.messages].sort(compareMessages);
    this.update({
      ...this.snapshot,
      data: {
        ...this.snapshot.data,
        messages: merged,
        has_more: older.has_more,
        oldest_message_id: older.oldest_message_id ?? merged.find((message) => message.id > 0)?.id ?? null,
      },
    });
  };

  refresh = async () => {
    if (this.disposed || this.snapshot.revoked) return;
    if (this.refreshing) {
      this.refreshAgain = true;
      return;
    }
    this.refreshing = true;
    const generation = this.generation;
    try {
      const data = await getState(this.id);
      if (this.disposed || this.generation !== generation) return;
      const cursor = data.last_event_id;
      const previous = this.snapshot.data;
      const prevMessages = previous?.messages ?? [];
      const prevPositive = prevMessages.filter((m) => m.id > 0 && !data.messages.some((n) => n.id === m.id));
      if (prevPositive.length && data.oldest_message_id) {
        data.messages = [...prevPositive, ...data.messages].sort((a, b) => a.id - b.id);
        if (previous?.oldest_message_id && previous.oldest_message_id < data.oldest_message_id) {
          data.oldest_message_id = previous.oldest_message_id;
          data.has_more = previous.has_more;
        }
      }
      for (const [id, entry] of this.messageEvents) {
        if (entry.cursor <= cursor) {
          this.messageEvents.delete(id);
          continue;
        }
        data.messages = data.messages
          .filter((item) => item.id !== id)
          .concat(entry.message)
          .sort((a, b) => a.id - b.id);
        data.last_event_id = Math.max(data.last_event_id, entry.cursor);
      }
      // 若 SSE 正在进行 assistant.delta 流式输出且服务端尚未落盘该 run_id 的正式消息，则保留本地流式临时消息，避免 4 秒轮询闪退
      const activeRunId = data.run?.id;
      const runActive = data.run && !["COMPLETED", "FAILED", "CANCELLED"].includes(data.run.status);
      if (runActive && activeRunId) {
        const tempStreaming = prevMessages.filter(
          (m) =>
            m.id < 0 &&
            m.metadata?.streaming &&
            m.metadata?.run_id === activeRunId &&
            !data.messages.some((s) => s.role === "assistant" && s.metadata?.run_id === activeRunId),
        );
        if (tempStreaming.length > 0) {
          data.messages = [...data.messages, ...tempStreaming];
        }
      }
      this.update({ data, loading: false, lastSyncedAt: Date.now() });
      if (!this.controller && this.listeners.size) {
        this.controller = new AbortController();
        void watchConversation(this.id, data.last_event_id, this.controller.signal, this.onEvent, () => {
          this.generation++;
          this.controller?.abort();
          this.update({ loading: false, revoked: true, error: "当前会话授权已撤销，请重新选择项目" });
        }, this.refreshWhenVisible);
      }
    } catch (error) {
      if (this.disposed || this.generation !== generation) return;
      const status = (error as { response?: { status?: number } }).response?.status;
      if (status === 401 || status === 403 || status === 404) {
        this.generation++;
        this.controller?.abort();
        this.update({ loading: false, revoked: true, error: "会话已不可访问，请重新选择项目" });
      } else {
        this.update({ ...this.snapshot, loading: false, reconnecting: true, error: apiErrorMessage(error, "会话加载失败，可重新连接") });
      }
    } finally {
      this.refreshing = false;
      if (this.refreshAgain && this.listeners.size && !this.disposed && !this.snapshot.revoked) {
        this.refreshAgain = false;
        void this.refresh();
      }
    }
  };
}

function compareMessages(left: WorkMessage, right: WorkMessage) {
  return Number(left.id < 0) - Number(right.id < 0) || left.id - right.id;
}

function entry(id: number) {
  let store = entries.get(id);
  if (store) {
    entries.delete(id);
    entries.set(id, store);
    return store;
  }
  store = new ConversationStore(id);
  entries.set(id, store);
  pruneInactiveStores();
  return store;
}

export function refreshConversation(id: number) {
  return entry(id).refresh();
}
export function removeConversationStore(id: number) {
  const store = entries.get(id);
  if (!store) return;
  disposeStore(store);
  entries.delete(id);
}
export function loadOlderMessages(id: number) {
  return entry(id).loadOlder();
}
export function useChatConversation(id?: number) {
  const store = id ? entry(id) : undefined;
  return useSyncExternalStore(store?.subscribe ?? noopSubscribe, store?.getSnapshot ?? getEmptySnapshot);
}

window.addEventListener("chat:reset", () => {
  entries.forEach((store) => {
    disposeStore(store);
    store.update({ loading: false, revoked: true });
  });
});

window.addEventListener("chat:authenticated", () => {
  entries.forEach((store) => disposeStore(store));
  entries.clear();
});
