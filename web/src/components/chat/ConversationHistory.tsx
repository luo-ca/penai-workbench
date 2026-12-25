import { useEffect, useId, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import {
  deleteConversation,
  listConversations,
  updateConversation,
  type ConversationActivityStatus,
  type WorkConversation,
  type WorkProject,
} from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import { useAuth } from "../../hooks/useAuth";
import { Button, DropdownMenu, Input, Modal, Spinner, toast } from "../../ui";
import { refreshConversation, removeConversationStore } from "../../context/ChatStore";
import { conversationDate, formatConversationTime } from "../../utils/conversationProgress";

const ACTIVITY_DOT: Record<
  Exclude<ConversationActivityStatus, "IDLE">,
  { className: string; label: string }
> = {
  RUNNING: { className: "is-running", label: "执行中" },
  WAITING_APPROVAL: { className: "is-waiting", label: "等待审批" },
  PAUSED: { className: "is-paused", label: "已暂停" },
  FAILED: { className: "is-failed", label: "执行异常" },
  COMPLETED: { className: "is-completed", label: "已完成" },
};

export default function ConversationHistory({
  browser = false,
  archived = false,
  projects = [],
  onOpenArchive,
  onSelect,
}: {
  browser?: boolean;
  archived?: boolean;
  projects?: WorkProject[];
  onOpenArchive?: () => void;
  onSelect: () => void;
}) {
  const { user } = useAuth();
  const prefix = useId();
  const nav = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<WorkConversation>();
  const [deleting, setDeleting] = useState<WorkConversation>();
  const [title, setTitle] = useState("");
  const isAdmin = user?.role === "admin" || !!user?.is_default_admin;
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(input.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [input]);
  const history = useInfiniteQuery({
    queryKey: ["chat", user?.id, "conversations", archived, query],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      listConversations({ query, archived, page: pageParam, page_size: 30 }),
    getNextPageParam: (last) =>
      last.page * last.page_size < last.total ? last.page + 1 : undefined,
  });
  const mutation = useMutation({
    mutationFn: ({
      id,
      ...values
    }: {
      id: number;
      title?: string;
      archived?: boolean;
    }) => updateConversation(id, values),
    onSuccess: (conv, values) => {
      setRenaming(undefined);
      void client.invalidateQueries({
        queryKey: ["chat", user?.id, "conversations"],
      });
      void refreshConversation(conv.id);
      toast.success(
        values.archived === true
          ? "已归档，后台工作继续运行"
          : values.archived === false
            ? "已恢复对话"
            : "名称已更新",
      );
    },
    onError: (error) => toast.error(apiErrorMessage(error, "对话更新失败")),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteConversation(id),
    onSuccess: (_, id) => {
      setDeleting(undefined);
      removeConversationStore(id);
      void client.invalidateQueries({
        queryKey: ["chat", user?.id, "conversations"],
      });
      window.dispatchEvent(new CustomEvent("chat:revoked", { detail: id }));
      if (location.pathname === `/chat/conversations/${id}`) {
        nav("/chat", { replace: true });
      }
      toast.success("已删除归档对话");
    },
    onError: (error) => toast.error(apiErrorMessage(error, "删除归档对话失败")),
  });
  const items = history.data?.pages.flatMap((page) => page.items) || [];
  const names = new Map(projects.map((project) => [project.id, project.name]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const week = new Date(today);
  week.setDate(week.getDate() - 6);
  const groups = ["今天", "最近七天", "更早"].map((label, index) => ({
    label,
    items: items.filter((conv) => {
      const date = conversationDate(conv.last_activity_at)?.getTime() ?? -Infinity;
      return index === 0
        ? date >= +today
        : index === 1
          ? date >= +week && date < +today
          : !(date >= +week);
    }),
  }));
  return (
    <div className={`ws-history${browser ? " is-browser" : ""}`}>
      {browser ? (
        <div className="ws-search-field">
          <Search size={18} />
          <Input
            autoFocus
            aria-label="搜索会话标题和正文"
            placeholder="搜索会话标题和正文…"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
        </div>
      ) : (
        <div className="ws-history-heading">
          <span>对话历史</span>
          {onOpenArchive && <button type="button" onClick={onOpenArchive}>归档</button>}
        </div>
      )}
      <div className="ws-history-scroll">
        {history.isPending && (
          <div className="ws-history-empty">
            <Spinner />
            正在读取对话…
          </div>
        )}
        {history.isError && (
          <div className="ws-history-empty" role="alert">
            <p>{apiErrorMessage(history.error, "对话读取失败")}</p>
            <button onClick={() => void history.refetch()}>重试</button>
          </div>
        )}
        {!history.isPending && !history.isError && !items.length && (
          <p className="ws-history-empty">
            {query
              ? "没有匹配的对话"
              : archived
                ? "没有归档对话"
                : "新的对话会保存在这里"}
          </p>
        )}
        {groups
          .filter((group) => group.items.length)
          .map((group) => (
            <section key={group.label}>
              <h3>{group.label}</h3>
              {group.items.map((conv) => {
                const current = location.pathname === `/chat/conversations/${conv.id}`;
                const project =
                  conv.project_name ||
                  (conv.project_id == null
                    ? "通用咨询"
                    : names.get(conv.project_id) || `项目 #${conv.project_id}`);
                const stamp = formatConversationTime(conv.last_activity_at, group.label !== "今天");
                const activity =
                  conv.activity_status && conv.activity_status !== "IDLE"
                    ? ACTIVITY_DOT[conv.activity_status]
                    : undefined;
                return (
                <div
                  className={`ws-conversation${current ? " is-active" : ""}`}
                  key={conv.id}
                >
                  <button
                    className="ws-conversation-link"
                    title={`${conv.title} · 会话 #${conv.id}`}
                    aria-label={conv.title}
                    aria-current={current ? "page" : undefined}
                    aria-describedby={`${prefix}-conversation-${conv.id}`}
                    onClick={() => {
                      nav(`/chat/conversations/${conv.id}`);
                      onSelect();
                    }}
                  >
                    <strong>{conv.title}</strong>
                    <small id={`${prefix}-conversation-${conv.id}`}>
                      <span className="ws-conversation-meta-left">
                        {activity && (
                          <span
                            className={`ws-conv-dot ${activity.className}`}
                            title={activity.label}
                            aria-label={activity.label}
                          />
                        )}
                        <span className="ws-conversation-project">{project}</span>
                      </span>
                      {stamp && <time dateTime={conv.last_activity_at}>{stamp}</time>}
                      <span className="sr-only">会话 #{conv.id}</span>
                    </small>
                  </button>
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        className="ws-icon ws-conversation-menu"
                        aria-label={`${conv.title}的操作`}
                      >
                        <MoreHorizontal size={16} />
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content className="ws-popover" align="start">
                      <DropdownMenu.Item
                        onSelect={() => {
                          setRenaming(conv);
                          setTitle(conv.title);
                        }}
                      >
                        <Pencil />
                        重命名
                      </DropdownMenu.Item>
                      <DropdownMenu.Item
                        disabled={mutation.isPending}
                        onSelect={() =>
                          mutation.mutate({ id: conv.id, archived: !archived })
                        }
                      >
                        {archived ? <ArchiveRestore /> : <Archive />}
                        {archived ? "恢复对话" : "归档对话"}
                      </DropdownMenu.Item>
                      {archived && isAdmin && (
                        <>
                          <DropdownMenu.Separator />
                          <DropdownMenu.Item
                            destructive
                            disabled={deleteMutation.isPending}
                            onSelect={() => setDeleting(conv)}
                          >
                            <Trash2 />
                            删除对话
                          </DropdownMenu.Item>
                        </>
                      )}
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                </div>
                );
              })}
            </section>
          ))}
        {history.hasNextPage && (
          <button
            className="ws-load-more"
            disabled={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            {history.isFetchingNextPage ? "正在加载…" : "加载更多"}
          </button>
        )}
      </div>
      <Modal
        title="重命名对话"
        open={!!renaming}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setRenaming(undefined);
        }}
        footer={null}
      >
        <form
          className="ws-rename"
          onSubmit={(event) => {
            event.preventDefault();
            if (renaming && title.trim() && !mutation.isPending)
              mutation.mutate({ id: renaming.id, title: title.trim() });
          }}
        >
          <label htmlFor="conversation-title">对话名称</label>
          <Input
            id="conversation-title"
            autoFocus
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Button type="submit" disabled={!title.trim() || mutation.isPending}>
            保存名称
          </Button>
        </form>
      </Modal>
      <Modal
        title="删除归档对话"
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleting(undefined);
        }}
        footer={null}
      >
        <div className="ws-rename">
          <p>
            确定删除归档对话「{deleting?.title}」吗？删除后将永久清除该归档对话的消息记录与未共享附件，已生成的项目任务与成果不受影响。此操作不可恢复。
          </p>
          <div className="ws-confirm-actions">
            <Button
              type="button"
              variant="ghost"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleting(undefined)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={!deleting || deleteMutation.isPending}
              onClick={() => {
                if (deleting && !deleteMutation.isPending) {
                  deleteMutation.mutate(deleting.id);
                }
              }}
            >
              {deleteMutation.isPending ? "正在删除…" : "确认删除"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
