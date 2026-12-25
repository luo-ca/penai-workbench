import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useChatShell } from "../shell/ChatShell";
import ChatWorkspace from "../components/chat/ChatWorkspace";
import ResultsPanel from "../components/chat/ResultsPanel";
import ProjectOutputs from "../components/chat/ProjectOutputs";
import {
  CAPABILITIES,
  LimitsSummary,
} from "../components/chat/AccessFields";
import { Button, ErrorState, PageHeader, SectionCard } from "../ui";
import type { ContextRef } from "../api/chat";
import type { ResultKind, ResultRef } from "../api/results";

function parseOptionalPositiveInt(raw: string | null): number | undefined | "invalid" {
  if (!raw) return undefined;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : "invalid";
}

export default function Chat() {
  const shell = useChatShell();
  const nav = useNavigate();
  const location = useLocation();
  const { conversationId } = useParams();
  if (!shell) return null;
  const { bootstrap, refresh } = shell;
  const params = new URLSearchParams(location.search);
  const initial = location.state as {
    context?: ContextRef[];
    draftKey?: string;
    projectId?: number;
    assessmentRoundId?: number;
    goal?: string;
    resultRef?: ResultRef;
  } | null;
  const linked =
    params.get("result_kind") && params.get("result_id")
      ? {
          kind: params.get("result_kind") as ResultKind,
          id: params.get("result_id")!,
          project_id: Number(params.get("project_id")) || undefined,
        }
      : undefined;
  const activeId = conversationId ? Number(conversationId) : undefined;
  if (conversationId && (!Number.isSafeInteger(activeId) || activeId! <= 0)) {
    return (
      <div className="wb-view flex flex-col items-start gap-4 p-6">
        <ErrorState title="会话编号无效" message={`无效的会话编号「${conversationId}」。`} />
        <Button variant="primary" onClick={() => nav("/chat")}>
          返回新对话
        </Button>
      </div>
    );
  }
  if (params.get("view") === "projects") {
    return <Navigate to="/projects" replace />;
  }
  if (params.get("view") === "access") {
    const capabilityLabels =
      bootstrap.user.role === "admin" || bootstrap.user.is_default_admin
        ? "平台管理员权限"
        : CAPABILITIES.filter(([name]) =>
            bootstrap.user.workbench_capabilities?.includes(name),
          )
            .map(([, label]) => label)
            .join("、") || "尚未授予操作权限";

    return (
      <div className="flex w-full min-w-0 flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5">
        <PageHeader
          title="权限与额度"
          description="查看当前账号的公司模型使用权、配额消耗与工作台操作能力。"
        />
        <div className="grid gap-4 md:grid-cols-2">
          <SectionCard title="账号与配额">
            <dl className="flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <dt className="text-ink-3">账号</dt>
                <dd className="font-medium text-ink">{bootstrap.user.username}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-line pb-2">
                <dt className="text-ink-3">公司模型</dt>
                <dd className="font-medium text-ink">
                  {bootstrap.model_access ? "已授权" : "未授权"}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-line pb-2">
                <dt className="text-ink-3">今日已用</dt>
                <dd className="font-mono font-medium text-ink">
                  {bootstrap.usage.today_tokens.toLocaleString()} Tokens
                </dd>
              </div>
              <div className="pt-1">
                <dt className="mb-1.5 text-ink-3">额度限制</dt>
                <dd>
                  <LimitsSummary limits={bootstrap.usage.limits} />
                </dd>
              </div>
            </dl>
          </SectionCard>
          <SectionCard title="操作权限">
            <p className="text-sm leading-relaxed text-ink">{capabilityLabels}</p>
            <p className="mt-3 text-xs text-ink-3">账号、平台与项目额度共同生效。</p>
          </SectionCard>
        </div>
      </div>
    );
  }
  if (location.pathname === "/chat/results") {
    const projectParam = parseOptionalPositiveInt(params.get("project_id"));
    if (projectParam === "invalid") {
      return (
        <div className="p-6">
          <ErrorState
            title="项目编号无效"
            message={`链接中的项目 ID「${params.get("project_id")}」不是有效的正整数。`}
          />
        </div>
      );
    }
    if (
      projectParam !== undefined &&
      !params.get("work_id") &&
      !params.get("id") &&
      !params.get("category")
    ) {
      return (
        <div className="wb-view">
          <ProjectOutputs
            projectId={projectParam}
            actorId={bootstrap.user.id}
          />
        </div>
      );
    }
    return (
      <ResultsPanel
        projects={bootstrap.projects}
        scope={{
          project_id: projectParam,
          work_id: Number(params.get("work_id")) || undefined,
          task_id: Number(params.get("task_id")) || undefined,
          assessment_round_id: Number(params.get("assessment_round_id")) || undefined,
          execution_cycle: Number(params.get("execution_cycle")) || undefined,
        }}
        initialReference={
          params.get("kind") && params.get("id")
            ? {
                kind: params.get("kind") as ResultKind,
                id: params.get("id")!,
                project_id: projectParam,
                task_id: Number(params.get("task_id")) || undefined,
                assessment_round_id: Number(params.get("assessment_round_id")) || undefined,
                execution_cycle: Number(params.get("execution_cycle")) || undefined,
                snapshot_id: Number(params.get("snapshot_id")) || undefined,
              }
            : undefined
        }
        syncUrl
        onAsk={(reference, title) =>
          nav("/chat", {
            state: {
              draftKey: crypto.randomUUID(),
              projectId: reference.project_id,
              assessmentRoundId: reference.assessment_round_id ?? undefined,
              resultRef: reference,
              goal: `请基于“${title}”解释已验证结论与证据。`,
            },
          })
        }
      />
    );
  }
  const draftKey = activeId
    ? `conversation-${activeId}`
    : initial?.draftKey ||
      (initial?.projectId || initial?.goal || linked
        ? `entry-${location.key}`
        : "new");
  const canDecideRequests = bootstrap.operations.some(
    (op) => op.name === "request_decide",
  );
  return (
    <ChatWorkspace
      key={draftKey}
      draftKey={draftKey}
      bootstrap={bootstrap}
      conversationId={activeId}
      initialProjectId={initial?.projectId || linked?.project_id}
      initialAssessmentRoundId={
        initial?.assessmentRoundId || initial?.resultRef?.assessment_round_id || undefined
      }
      initialGoal={initial?.goal}
      context={initial?.context}
      initialResultRef={initial?.resultRef || linked}
      onConversation={(id) => nav(`/chat/conversations/${id}`)}
      onDeleted={() => nav("/chat", { replace: true })}
      onOpenRequest={() =>
        nav(canDecideRequests ? "/projects?view=approvals" : "/projects?view=requests")
      }
    />
  );
}
