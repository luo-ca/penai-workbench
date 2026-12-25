import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Moon, Sun } from "lucide-react";
import { imMobileApi } from "../api/imMobile";
import { getResults, type ResultKind, type ResultRef } from "../api/results";
import { apiErrorMessage } from "../api/errors";
import { useAuth } from "../hooks/useAuth";
import { Button, EmptyState, ErrorState, IconButton, Input, Pager, toast, useOptionalConfirm, useTheme } from "../ui";
import MobileChat from "../components/mobile/MobileChat";
import MobileApprovals from "../components/mobile/MobileApprovals";
import MobileImWorkspace from "../components/mobile/MobileImWorkspace";
import ResultReader from "../components/chat/ResultReader";
import "../chat.css";
import "../results.css";

export default function MobilePortal() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const nav = useNavigate();
  const auth = useAuth();
  const confirm = useOptionalConfirm();
  const { effective, setTheme } = useTheme();
  const isDark = effective === "dark";
  const client = useQueryClient();
  const [claim, setClaim] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get("bind") || "",
  );
  const [busy, setBusy] = useState(false);
  const [pairCode, setPairCode] = useState("");
  const [error, setError] = useState("");
  const tab = params.get("tab") || "chat";
  const conversation = Number(params.get("conversation")) || undefined;
  const [resultPage, setResultPage] = useState(1);
  const urlKind = params.get("kind") as ResultKind | null;
  const urlRefId = params.get("id");
  const [reference, setReference] = useState<ResultRef | undefined>(() =>
    tab === "results" && urlKind && urlRefId
      ? {
          kind: urlKind,
          id: urlRefId,
          project_id: Number(params.get("project_id")) || undefined,
          task_id: Number(params.get("task_id")) || undefined,
          work_id: Number(params.get("work_id")) || undefined,
        }
      : undefined,
  );
  const task = Number(params.get("task")) || undefined;
  const work = Number(params.get("work")) || undefined;
  const identities = useQuery({
    queryKey: ["mobile-identities"],
    queryFn: imMobileApi.identities,
  });
  const pendingCounts = useQuery({
    queryKey: ["mobile-pending-counts"],
    queryFn: imMobileApi.pendingCounts,
    refetchInterval: 15000,
  });
  const pendingCount = pendingCounts.data?.total_approvals ?? 0;
  const identityId =
    Number(params.get("identity")) ||
    identities.data?.find((item) => item.valid)?.id;
  const results = useQuery({
    queryKey: ["mobile-results", resultPage, conversation, work, task],
    queryFn: () =>
      getResults({
        page: resultPage,
        page_size: 20,
        conversation_id: conversation,
        work_id: work,
        task_id: task,
      }),
    enabled: tab === "results",
  });
  const taskReport = useQuery({
    queryKey: ["mobile-task-report", task],
    queryFn: () =>
      getResults({
        task_id: task,
        kind: "report",
        page: 1,
        page_size: 1,
      }),
    enabled: tab === "results" && !!task,
  });
  const taskReportRef = taskReport.data?.items[0]?.ref;
  const selectTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", value);
    setParams(next);
    setError("");
  };
  const bind = async (token = claim) => {
    setBusy(true);
    setError("");
    try {
      await imMobileApi.claim(token);
      setPairCode("");
      setClaim("");
      history.replaceState(null, "", location.pathname + location.search);
      await client.invalidateQueries({ queryKey: ["mobile-identities"] });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const unbind = async (id: number) => {
    const ok = confirm
      ? await confirm({
          title: "解除 IM 账号绑定？",
          description: "解除后，该 IM 账号将不能继续访问你的 Copilot 会话。",
          confirmText: "确认解除",
          danger: true,
        })
      : true;
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await imMobileApi.unbind(id);
      await client.invalidateQueries({ queryKey: ["mobile-identities"] });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const handleLogout = async () => {
    client.clear();
    try {
      await auth.logout();
      nav("/connect");
    } catch (e) {
      toast.error(apiErrorMessage(e, "断开时连接中断，会话已清除"));
      nav("/connect");
    }
  };
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col bg-canvas px-4 pt-[env(safe-area-inset-top)] pb-[calc(env(safe-area-inset-bottom)+12px)] text-ink">
      <header className="flex items-center justify-between gap-3 border-b border-line py-4">
        <div>
          <h1 className="font-semibold">PenAI 手机工作台</h1>
          <p className="mt-1 text-xs text-ink-3">{auth.user?.username}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link to="/chat" className="mr-1 text-xs font-medium text-accent hover:underline">
            完整工作台
          </Link>
          <IconButton
            label={isDark ? "切换为浅色模式" : "切换为深色模式"}
            onClick={() => setTheme(isDark ? "light" : "dark")}
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </IconButton>
          <IconButton label="退出登录" onClick={() => void handleLogout()}>
            <LogOut className="size-4" />
          </IconButton>
        </div>
      </header>
      {claim && (
        <section
          className="my-4 space-y-3 rounded-lg border border-accent p-4"
          aria-label="确认账号绑定"
        >
          <h2 className="font-semibold">确认绑定 IM 账号</h2>
          <p className="text-sm">
            仅当链接来自你正在使用的机器人私人会话时确认。绑定后，该 IM
            账号会以你的现有权限发起 Copilot 对话。
          </p>
          <div className="flex gap-3">
            <Button variant="primary" disabled={busy} onClick={() => void bind()}>
              确认绑定当前账号
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setClaim("");
                history.replaceState(
                  null,
                  "",
                  location.pathname + location.search,
                );
              }}
            >
              取消
            </Button>
          </div>
        </section>
      )}
      <nav
        className="sticky top-0 z-10 mb-5 flex gap-1 overflow-x-auto border-b border-line bg-canvas py-3"
        aria-label="手机工作台导航"
      >
        {[
          ...(identityId ? [{ key: "channels", label: "IM 会话" }] : []),
          { key: "chat", label: "对话" },
          { key: "approvals", label: "审批" },
          { key: "results", label: "成果" },
          { key: "bindings", label: "账号绑定" },
        ].map((t) => (
          <Button
            key={t.key}
            aria-pressed={tab === t.key}
            className="min-h-11 shrink-0"
            variant={tab === t.key ? "primary" : "ghost"}
            onClick={() => selectTab(t.key)}
          >
            {t.label}
            {t.key === "approvals" && pendingCount > 0 && (
              <span
                className="ml-1.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-danger px-1 text-xs text-white"
                aria-label={`${pendingCount} 项待审批`}
              >
                {pendingCount}
              </span>
            )}
          </Button>
        ))}
      </nav>
      {tab === "channels" && identityId && (
        <MobileImWorkspace
          key={identityId}
          identityId={identityId}
          onApprovals={() => selectTab("approvals")}
        />
      )}
      {error && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {error}
        </p>
      )}
      {tab === "chat" && (
        <MobileChat
          conversationId={conversation}
          onSelect={(id) => {
            const next = new URLSearchParams(params);
            if (id) next.set("conversation", String(id));
            else next.delete("conversation");
            setParams(next);
          }}
        />
      )}
      {tab === "approvals" && (
        <MobileApprovals
          initialId={Number(params.get("approval") || params.get("intervention")) || undefined}
          initialKind={params.get("kind") || undefined}
          counts={pendingCounts.data}
          onOpenConversation={(cid) =>
            setParams({ tab: "chat", conversation: String(cid) })
          }
        />
      )}
      {tab === "results" && (
        <section className="space-y-4 pb-8" aria-label="手机成果">
          <h2 className="font-semibold">成果与报告</h2>
          {task && taskReportRef && (
            <Button onClick={() => setReference(taskReportRef)}>
              查看任务 #{task} 的报告
            </Button>
          )}
          {task && taskReport.isSuccess && !taskReportRef && (
            <p className="text-xs text-ink-3">任务 #{task} 暂无已归档报告。</p>
          )}
          {results.isError && (
            <ErrorState
              title="成果加载失败"
              message={apiErrorMessage(results.error)}
              onRetry={() => void results.refetch()}
            />
          )}
          {results.isPending && <p role="status">正在读取成果…</p>}
          {results.data?.items.map((r) => (
            <button
              key={`${r.ref.kind}-${r.ref.id}`}
              className="block min-h-11 w-full space-y-2 rounded-lg border border-line bg-surface p-4 text-left"
              onClick={() => setReference(r.ref)}
            >
              <h3 className="text-sm font-semibold">{r.title}</h3>
              <p className="line-clamp-3 break-words text-xs text-ink-3">
                {r.summary}
              </p>
            </button>
          ))}
          {results.data?.items.length === 0 && (
            <EmptyState title="暂无可见成果" dashed={false} />
          )}
          {results.data && results.data.total > 20 && (
            <Pager
              page={resultPage}
              pageSize={20}
              total={results.data.total}
              onPageChange={setResultPage}
            />
          )}
          {reference && (
            <div className="min-w-0 overflow-x-auto rounded-lg border border-line">
              <ResultReader reference={reference} onSelect={setReference} />
            </div>
          )}
        </section>
      )}
      {tab === "bindings" && (
        <section className="space-y-4">
          <h2 className="font-semibold">已绑定的 IM 账号</h2>
          <p className="text-sm text-ink-3">
            首次私聊机器人后，在这里输入配对码确认绑定。修改密码或停用账号会撤销
            IM 授权，可在此解除后重新绑定。
          </p>
          <div className="flex gap-2">
            <Input
              aria-label="IM 配对码"
              placeholder="输入机器人发来的配对码"
              autoComplete="off"
              value={pairCode}
              onChange={(event) =>
                setPairCode(event.target.value.toUpperCase())
              }
              maxLength={100}
            />
            <Button
              disabled={busy || pairCode.trim().length < 8}
              onClick={() => void bind(pairCode.trim())}
            >
              确认配对
            </Button>
          </div>
          {identities.isError && (
            <ErrorState
              title="绑定信息加载失败"
              message={apiErrorMessage(identities.error)}
              onRetry={() => void identities.refetch()}
            />
          )}
          {identities.data?.map((r) => (
            <article
              key={r.id}
              className="flex items-center gap-3 rounded-lg border border-line p-4"
            >
              <div className="mr-auto text-sm">
                {r.bot_type} · {r.valid ? "已绑定" : "授权已撤销"}
              </div>
              {r.conversation_id && (
                <Button
                  onClick={() =>
                    setParams({
                      tab: "channels",
                      identity: String(r.id),
                    })
                  }
                >
                  管理 IM 对话
                </Button>
              )}
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void unbind(r.id)}
              >
                解除
              </Button>
            </article>
          ))}
          {identities.data?.length === 0 && (
            <p className="text-sm text-ink-3">暂无绑定。</p>
          )}
        </section>
      )}
    </main>
  );
}
