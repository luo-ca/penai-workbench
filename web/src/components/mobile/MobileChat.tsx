import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../../api/client";
import { apiErrorMessage } from "../../api/errors";
import {
  commandSharedWork,
  getBootstrap,
  listConversations,
  newConversation,
  sendWorkMessage,
  type WorkAction,
} from "../../api/chat";
import {
  loadOlderMessages,
  refreshConversation,
  useChatConversation,
} from "../../context/ChatStore";
import { Button, ErrorState, Field, Modal, Pager, SimpleSelect, Textarea, useOptionalConfirm } from "../../ui";
import { resolveConversationProject } from "../../utils/projectNavigation";
import CopilotMarkdown from "../copilot/CopilotMarkdown";
import ProjectLink from "../chat/ProjectLink";

export default function MobileChat({
  conversationId,
  onSelect,
}: {
  conversationId?: number;
  onSelect: (id: number | undefined) => void;
}) {
  const client = useQueryClient();
  const confirm = useOptionalConfirm();
  const [content, setContent] = useState("");
  const [project, setProject] = useState("__none__");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    action: WorkAction;
    approve: boolean;
  } | null>(null);
  const pendingMessage = useRef<{
    id: string;
    content: string;
    conversation: number;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastMsgCountRef = useRef(0);
  const userScrolledUpRef = useRef(false);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const dist = doc.scrollHeight - window.scrollY - window.innerHeight;
      userScrolledUpRef.current = dist > 120;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const conversations = useQuery({
    queryKey: ["mobile-conversations", page],
    queryFn: () => listConversations({ page, page_size: 30 }),
  });
  const bootstrap = useQuery({
    queryKey: ["mobile-bootstrap"],
    queryFn: getBootstrap,
  });
  const state = useChatConversation(conversationId);

  useLayoutEffect(() => {
    const msgLen = state.data?.messages.length ?? 0;
    const isInitialOrNew = msgLen > 0 && lastMsgCountRef.current === 0;
    lastMsgCountRef.current = msgLen;
    if (isInitialOrNew || !userScrolledUpRef.current) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: "auto", block: "end" });
    }
  }, [state.streamVersion, state.data?.messages.length, state.data?.last_event_id]);

  useEffect(() => {
    lastMsgCountRef.current = 0;
    userScrolledUpRef.current = false;
  }, [conversationId]);

  const refresh = async (targetId = conversationId) => {
    if (targetId) await refreshConversation(targetId);
    await client.invalidateQueries({ queryKey: ["mobile-conversations"] });
  };

  const send = async () => {
    if (!content.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const selectedProject = project && project !== "__none__" ? Number(project) : undefined;
      const id =
        conversationId ||
        (await newConversation(selectedProject)).id;
      onSelect(id);
      if (
        !pendingMessage.current ||
        pendingMessage.current.content !== content ||
        pendingMessage.current.conversation !== id
      )
        pendingMessage.current = {
          id: crypto.randomUUID(),
          content,
          conversation: id,
        };
      await sendWorkMessage(id, content, [], [], pendingMessage.current.id);
      pendingMessage.current = null;
      setContent("");
      await refresh(id);
    } catch (e) {
      setError(apiErrorMessage(e, "发送失败，可重试同一条消息"));
    } finally {
      setBusy(false);
    }
  };

  const control = async (command: string) => {
    if (!state.data?.run || busy) return;
    if (command === "stop" && confirm) {
      const ok = await confirm({
        title: "停止当前工作？",
        description: "确认停止当前工作及其执行任务？",
        confirmText: "确认停止",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/copilot/runs/${state.data.run.id}/commands`, {
        command,
        client_request_id: crypto.randomUUID(),
      });
      await refresh();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const controlShared = async (
    id: number,
    command: "pause" | "resume" | "stop" | "retry",
  ) => {
    if (busy) return;
    if (command === "stop" && confirm) {
      const ok = await confirm({
        title: "停止工作？",
        description: "确认停止这项工作及关联执行？",
        confirmText: "确认停止",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    try {
      await commandSharedWork(id, command);
      await refresh();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const decide = async () => {
    if (!review || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/copilot/actions/${review.action.id}/decision`, {
        approve: review.approve,
        reason: "手机端人工确认",
        version: review.action.resource_version,
      });
      setReview(null);
      await refresh();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const conversationOptions = [
    { value: "__new__", label: "新对话" },
    ...(conversationId && !conversations.data?.items.some((c) => c.id === conversationId)
      ? [{ value: String(conversationId), label: `会话 #${conversationId}` }]
      : []),
    ...(conversations.data?.items.map((c) => ({ value: String(c.id), label: c.title })) ?? []),
  ];

  const projectOptions = [
    { value: "__none__", label: "暂不指定，在对话中选择" },
    ...(bootstrap.data?.projects.map((p) => ({ value: String(p.id), label: p.name })) ?? []),
  ];
  const activeProject = state.revoked
    ? undefined
    : resolveConversationProject(
        state.data,
        !conversationId && project !== "__none__" ? Number(project) : undefined,
        bootstrap.data?.projects,
      );

  return (
    <section className="space-y-4" aria-label="手机 Copilot">
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SimpleSelect
            ariaLabel="选择对话"
            triggerClassName="w-full"
            value={conversationId ? String(conversationId) : "__new__"}
            onValueChange={(val) => {
              onSelect(val === "__new__" ? undefined : Number(val));
              setError("");
            }}
            options={conversationOptions}
          />
        </div>
        <Button
          onClick={() => {
            onSelect(undefined);
            setError("");
          }}
        >
          新建
        </Button>
      </div>
      {(conversations.data?.total || 0) > 30 && (
        <Pager
          page={page}
          pageSize={30}
          total={conversations.data?.total || 0}
          onPageChange={setPage}
        />
      )}
      {!conversationId && (
        <Field label="对话项目">
          <SimpleSelect
            ariaLabel="对话项目"
            triggerClassName="w-full"
            value={project}
            onValueChange={setProject}
            options={projectOptions}
          />
        </Field>
      )}
      {activeProject && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs">
          <span className="text-ink-3">{activeProject.inferred ? "关联项目" : "所属项目"}</span>
          <ProjectLink
            variant="pill"
            projectId={activeProject.id}
            projectName={activeProject.name}
          />
        </div>
      )}
      {(conversations.isError || bootstrap.isError) && (
        <p role="alert" className="text-sm text-danger">
          {apiErrorMessage(conversations.error || bootstrap.error)}
        </p>
      )}
      {state.error && (
        <ErrorState
          title="读取对话失败"
          message={state.error}
          onRetry={() => {
            if (conversationId) void refreshConversation(conversationId);
          }}
        />
      )}
      <div className="space-y-4 pb-2" aria-live="polite">
        {state.data?.has_more && conversationId && (
          <div className="flex justify-center">
            <Button size="sm" variant="ghost" onClick={() => void loadOlderMessages(conversationId)}>
              加载更早消息
            </Button>
          </div>
        )}
        {state.data?.messages.map((m) => (
          <article
            key={m.id}
            className={`rounded-lg border border-line p-4 ${m.role === "user" ? "bg-elevated" : "bg-surface"}`}
          >
            <p className="mb-2 text-xs font-medium text-ink-3">
              {m.role === "user" ? "你" : "Copilot"}
              {m.metadata.streaming ? " · 正在回复" : ""}
              {!m.metadata.streaming && m.metadata.interrupted ? " · 已中断" : ""}
            </p>
            <div className="min-w-0 overflow-x-auto break-words text-sm">
              {m.role === "user" ? (
                <p className="whitespace-pre-wrap">{m.content}</p>
              ) : (
                <CopilotMarkdown>{m.content}</CopilotMarkdown>
              )}
            </div>
          </article>
        ))}
        {!conversationId && (
          <p className="py-6 text-sm text-ink-3">
            选择项目并描述你的需求。对话和电脑工作台同步，执行与审批沿用账号现有权限。
          </p>
        )}
        <div ref={messagesEndRef} aria-hidden="true" />
      </div>
      {state.data?.run && (
        <div className="space-y-2 rounded-lg border border-line p-3">
          <p className="text-xs">当前工作：{state.data.run.status}</p>
          {state.data.run.error_message && (
            <p role="alert" className="text-xs text-danger">
              {state.data.run.error_message}
            </p>
          )}
          {!state.data.run.completed_at && (
            <div className="flex gap-2">
              <Button
                disabled={busy}
                onClick={() =>
                  void control(
                    state.data!.run!.desired_state === "PAUSED"
                      ? "resume"
                      : "pause",
                  )
                }
              >
                {state.data.run.desired_state === "PAUSED" ? "继续" : "暂停"}
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void control("stop")}
              >
                停止
              </Button>
            </div>
          )}
        </div>
      )}
      {state.data?.works.map((work) => (
        <article
          key={work.id}
          className="space-y-3 rounded-lg border border-line p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {work.spec.name} · 工作 #{work.id}
            </h3>
            {work.project_id != null && (
              <ProjectLink
                variant="pill"
                projectId={work.project_id}
                projectName={work.project_name}
                projects={bootstrap.data?.projects}
              />
            )}
          </div>
          <p className="text-xs text-ink-3">
            {work.status} · {work.stage}
          </p>
          {work.reason && <p className="text-sm">{work.reason}</p>}
          {work.can_control && (
            <div className="flex gap-2">
              {!work.completed_at && (
                <>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void controlShared(
                        work.id,
                        work.desired_state === "PAUSED" ? "resume" : "pause",
                      )
                    }
                  >
                    {work.desired_state === "PAUSED" ? "继续工作" : "暂停工作"}
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => void controlShared(work.id, "stop")}
                  >
                    停止工作
                  </Button>
                </>
              )}
              {work.status === "FAILED" && (
                <Button
                  disabled={busy}
                  onClick={() => void controlShared(work.id, "retry")}
                >
                  重试工作
                </Button>
              )}
            </div>
          )}
        </article>
      ))}
      {state.data?.actions
        .filter((a) => ["WAITING_APPROVAL", "UNCERTAIN"].includes(a.status))
        .map((a) => (
          <article
            className="space-y-3 rounded-lg border border-line p-4"
            key={a.id}
          >
            <h3 className="text-sm font-semibold">
              Copilot 操作待确认 · #{a.id}
            </h3>
            <p className="text-xs text-ink-3">
              {a.operation} ·{" "}
              {a.status === "UNCERTAIN" ? "执行结果待人工核对" : "等待人工审查"}
            </p>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded bg-canvas p-3 text-xs">
              {JSON.stringify(a.preview, null, 2)}
            </pre>
            <div className="flex gap-2">
              <Button
                variant="primary"
                disabled={busy || a.status === "UNCERTAIN"}
                onClick={() => setReview({ action: a, approve: true })}
              >
                批准操作
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => setReview({ action: a, approve: false })}
              >
                {a.status === "UNCERTAIN" ? "核对后关闭" : "拒绝操作"}
              </Button>
            </div>
          </article>
        ))}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <form
        className="sticky bottom-0 z-10 mt-auto flex items-end gap-2 border-t border-line bg-canvas/95 py-2.5 pb-[calc(env(safe-area-inset-bottom)+10px)] backdrop-blur-xs"
        onSubmit={(e) => {
          e.preventDefault();
          userScrolledUpRef.current = false;
          void send();
        }}
      >
        <Textarea
          aria-label="发送给 Copilot 的消息"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={20000}
          placeholder="输入需求或继续对话…"
          rows={1}
          className="min-h-11 max-h-32 flex-1 resize-none py-2.5 text-base leading-snug"
        />
        <Button
          type="submit"
          variant="primary"
          className="h-11 shrink-0 px-4"
          disabled={busy || !content.trim()}
        >
          {busy ? "处理中…" : "发送消息"}
        </Button>
      </form>
      <Modal
        open={!!review}
        onOpenChange={(open) => !open && !busy && setReview(null)}
        title="确认操作决定"
      >
        <p className="text-sm">
          确认{review?.approve ? "批准" : "拒绝或关闭"}已核对的操作 #
          {review?.action.id}？批准将允许 Copilot 继续执行。
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={() => setReview(null)}>
            返回核对
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void decide()}>
            确认决定
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
      </Modal>
    </section>
  );
}
