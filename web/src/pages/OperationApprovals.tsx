import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, RefreshCw, ShieldAlert, X } from "lucide-react";
import {
  approvalsApi,
  approvalStatuses,
  riskLabels,
  type ApprovalStatus,
  type OperationApproval,
} from "../api/operationApprovals";
import { notificationsApi } from "../api/notifications";
import { apiErrorMessage } from "../api/errors";
import { LIVE } from "../ui/query";
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  NativeSelect,
  PageHeader,
  Pager,
  Skeleton,
  StatusPill,
  Switch,
  Textarea,
  toast,
} from "../ui";
import { fmtTime } from "../ui/format";
import { useAuth } from "../hooks/useAuth";
import HumanInterventionPanel from "../components/HumanInterventionPanel";
import ExecutionRecordLink from "../components/chat/ExecutionRecordLink";

const PAGE_SIZE = 25;

const QUICK_REASONS = {
  APPROVED: [
    "授权范围内单次放行",
    "已核验操作目标与参数风险可控，准予执行",
  ],
  REJECTED: [
    "超出当前项目授权范围",
    "操作具备高破坏性或潜在影响面过大，予以拒绝",
  ],
} as const;

type ApprovalTab = "requests" | "interventions" | "policies";

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function ApprovalDetail({ approval }: { approval: OperationApproval }) {
  const meta = approvalStatuses[approval.status];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-ink">
          操作详情 <span className="font-mono text-xs text-ink-3">#{approval.id}</span>
        </h2>
        <StatusPill {...meta} />
      </div>
      <div className="border-l-2 border-accent bg-accent-soft px-4 py-3">
        <p className="text-sm font-medium text-ink">
          {riskLabels[approval.risk.category] || approval.risk.category}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          {approval.risk.reason || "未提供风险依据，请检查完整操作内容。"}
        </p>
        {approval.risk.matched_rules?.map((rule) => (
          <p
            key={rule.id}
            className="mt-2 whitespace-pre-wrap break-words font-mono text-xs text-ink-2"
          >
            命中审批规则：{rule.command}
          </p>
        ))}
      </div>
      <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-3 text-xs leading-relaxed">
        <dt className="text-ink-3">所属项目</dt>
        <dd className="break-words text-ink">
          {approval.context_snapshot.project_name ||
            (approval.project_id ? `项目 #${approval.project_id}` : "全局操作")}
        </dd>
        <dt className="text-ink-3">发起任务</dt>
        <dd>
          {approval.task_id ? (
            <ExecutionRecordLink
              className="inline-flex items-center gap-1 text-accent hover:underline"
              taskId={approval.task_id}
            >
              {approval.context_snapshot.task_name || `任务 #${approval.task_id}`}
              <ArrowUpRight className="size-3" />
            </ExecutionRecordLink>
          ) : (
            "独立操作"
          )}
        </dd>
        <dt className="text-ink-3">任务目标</dt>
        <dd className="break-all text-ink">{approval.context_snapshot.target || "—"}</dd>
        <dt className="text-ink-3">执行者</dt>
        <dd className="text-ink">
          {approval.agent_id ? `Agent #${approval.agent_id}` : "未指定"}
        </dd>
        <dt className="text-ink-3">执行工具</dt>
        <dd className="break-all font-mono text-ink">{approval.tool}</dd>
        <dt className="text-ink-3">提交时间</dt>
        <dd className="text-ink">{fmtTime(approval.created_at)}</dd>
        <dt className="text-ink-3">授权有效期</dt>
        <dd className="text-ink">{fmtTime(approval.expires_at)}</dd>
      </dl>
      <section>
        <h3 className="mb-2 text-xs font-medium text-ink-2">完整操作参数</h3>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-log p-3 font-mono text-xs leading-relaxed text-ink-2">
          {JSON.stringify(approval.arguments, null, 2)}
        </pre>
      </section>
      {approval.status !== "PENDING" && (
        <section className="border-t border-line pt-4 text-xs leading-relaxed">
          <h3 className="mb-2 font-medium text-ink">决策与授权记录</h3>
          {approval.decided_by && (
            <p className="text-ink-2">
              审批人：用户 #{approval.decided_by} · {fmtTime(approval.decided_at)}
            </p>
          )}
          {approval.decision_note && (
            <p className="mt-2 whitespace-pre-wrap break-words text-ink-2">
              {approval.decision_note}
            </p>
          )}
          <p className="mt-2 text-ink-3">
            {approval.consumed_at
              ? `授权已消费 · ${fmtTime(approval.consumed_at)}。执行结果请查看任务记录。`
              : approval.status === "APPROVED"
                ? "已批准，授权尚未消费。执行者须在有效期内重试原操作。"
                : "本条审批不再提供执行授权。"}
          </p>
        </section>
      )}
    </div>
  );
}

export default function OperationApprovals() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const rawApproval = params.get("approval");
  const selectedId = parsePositiveInt(rawApproval);
  const invalidApprovalParam = Boolean(rawApproval && selectedId === null);
  const interventionId = parsePositiveInt(params.get("intervention")) ?? undefined;

  const [tab, setTab] = useState<ApprovalTab>(() => {
    const viewParam = params.get("view") as ApprovalTab | null;
    if (viewParam === "policies" || viewParam === "interventions") {
      return viewParam;
    }
    return params.get("kind") === "human" || interventionId ? "interventions" : "requests";
  });

  useEffect(() => {
    if (params.get("kind") === "human" || interventionId) {
      setTab("interventions");
      return;
    }
    const viewParam = params.get("view") as ApprovalTab | null;
    if (viewParam === "requests" || viewParam === "interventions" || viewParam === "policies") {
      setTab(viewParam);
    }
  }, [params, interventionId]);

  const switchTab = (nextTab: ApprovalTab) => {
    setTab(nextTab);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextTab === "requests") {
          next.delete("view");
        } else {
          next.set("view", nextTab);
        }
        return next;
      },
      { replace: true },
    );
  };

  const pendingCounts = useQuery({
    queryKey: ["notifications", "pending-counts", auth?.user?.id],
    queryFn: notificationsApi.pendingCounts,
    enabled: !!auth?.user,
    refetchInterval: 30000,
  });
  const pendingInterventionsCount = pendingCounts.data?.human_interventions ?? 0;

  const [status, setStatus] = useState<ApprovalStatus | "ALL">("PENDING");
  const [project, setProject] = useState("");
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [note, setNote] = useState("");
  const [policyChange, setPolicyChange] = useState<{
    id: number;
    name: string;
    enabled: boolean;
  } | null>(null);

  const policies = useQuery({
    queryKey: ["operation-approval-policies"],
    queryFn: approvalsApi.policies,
    refetchInterval: LIVE.normal,
  });

  const list = useQuery({
    queryKey: ["operation-approvals", "list", status, project, page],
    queryFn: () =>
      approvalsApi.list({
        status: status === "ALL" ? undefined : status,
        project_id: project ? Number(project) : undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      }),
    refetchInterval: LIVE.normal,
  });

  const detail = useQuery({
    queryKey: ["operation-approvals", "detail", selectedId],
    queryFn: () => approvalsApi.detail(selectedId!),
    enabled: selectedId !== null,
    refetchInterval: LIVE.normal,
  });

  useEffect(() => {
    if (list.data) {
      setPage((current) =>
        Math.min(current, Math.max(1, Math.ceil(list.data.total / PAGE_SIZE))),
      );
    }
  }, [list.data?.total]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["operation-approvals"] });

  const decide = useMutation({
    mutationFn: (value: { id: number; decision: "APPROVED" | "REJECTED"; note: string }) =>
      approvalsApi.decide(value.id, value.decision, value.note),
    onSuccess: (approval) => {
      queryClient.setQueryData(["operation-approvals", "detail", approval.id], approval);
      toast.success(
        approval.status === "APPROVED"
          ? "已批准本次操作，等待执行者消费授权"
          : "已拒绝本次操作",
      );
      setDecision(null);
      setNote("");
      void invalidate();
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error, "审批未提交，请刷新后重试"));
      void invalidate();
    },
  });

  const policyMutation = useMutation({
    mutationFn: (value: { id: number; enabled: boolean }) =>
      approvalsApi.updatePolicy(value.id, value.enabled),
    onSuccess: () => {
      toast.success("审批策略已更新");
      setPolicyChange(null);
      void queryClient.invalidateQueries({ queryKey: ["operation-approval-policies"] });
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error, "审批策略更新失败"));
      void queryClient.invalidateQueries({ queryKey: ["operation-approval-policies"] });
    },
  });

  const counts = list.data?.counts;
  const selected = detail.data;

  const select = (id: number) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("approval", String(id));
        return next;
      },
      { replace: true },
    );
    setDecision(null);
    setNote("");
  };

  const closeDetail = () => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("approval");
        return next;
      },
      { replace: true },
    );
  };

  const submit = () => {
    if (selected && decision && note.trim() && !decide.isPending && selected.can_decide && !detail.isError) {
      decide.mutate({ id: selected.id, decision, note: note.trim() });
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 px-4 py-4 sm:px-6 sm:py-5">
      <PageHeader
        title="操作审批"
        description="审查操作风险与完整内容，为具体操作作出一次性授权。"
        filters={
          tab === "requests" ? (
            <div className="flex flex-wrap gap-2.5">
              <NativeSelect
                aria-label="审批状态"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as ApprovalStatus | "ALL");
                  setPage(1);
                }}
              >
                <option value="ALL">全部状态</option>
                {Object.entries(approvalStatuses).map(([value, meta]) => (
                  <option key={value} value={value}>
                    {meta.label}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="所属项目"
                value={project}
                onChange={(event) => {
                  setProject(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">全部项目</option>
                {policies.data?.items.map((policy) => (
                  <option key={policy.project_id} value={policy.project_id}>
                    {policy.project_name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : undefined
        }
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void invalidate();
              void policies.refetch();
            }}
          >
            <RefreshCw className={list.isFetching ? "animate-spin" : ""} />
            刷新
          </Button>
        }
      />

      <nav
        className="flex max-w-full gap-6 overflow-x-auto whitespace-nowrap border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="审批视图"
      >
        {(
          [
            { key: "requests", label: "审批工作台" },
            {
              key: "interventions",
              label: `人工协助 (HITL)${pendingInterventionsCount > 0 ? ` · ${pendingInterventionsCount}` : ""}`,
            },
            { key: "policies", label: "项目审批策略" },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={tab === item.key}
            onClick={() => switchTab(item.key)}
            className={`border-b-2 pb-3 text-sm transition-colors ${
              tab === item.key
                ? "border-accent font-medium text-accent"
                : "border-transparent text-ink-3 hover:text-ink"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "interventions" ? (
        <HumanInterventionPanel initialId={interventionId} />
      ) : tab === "policies" ? (
        <section className="rounded-md border border-line bg-surface">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">项目审批策略</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-3">
              平台总开关开启时，高风险操作和无法评估风险的操作需人工审批。自定义命令规则独立于项目开关，已有待办继续保留。
            </p>
          </div>
          {policies.isPending && <Skeleton className="m-5 h-20" />}
          {policies.data && !policies.data.platform_enabled && (
            <p role="status" className="border-b border-line bg-canvas px-5 py-4 text-sm text-ink-2">
              平台审批已关闭，项目审批暂不可开启。请先在平台审批设置中开启总开关。
            </p>
          )}
          {policies.isError && (
            <ErrorState
              title="策略加载失败"
              message={apiErrorMessage(policies.error)}
              onRetry={() => void policies.refetch()}
            />
          )}
          {policies.data?.items.length === 0 && (
            <EmptyState
              icon={ShieldAlert}
              title="暂无可管理的项目"
              description="创建项目后，可在此开启操作审批。"
            />
          )}
          <div className="divide-y divide-line">
            {policies.data?.items.map((policy) => (
              <div
                key={policy.project_id}
                className="flex items-center justify-between gap-4 px-5 py-4"
              >
                <div>
                  <p className="text-sm font-medium text-ink">{policy.project_name}</p>
                  <p className="mt-1 text-xs text-ink-3">
                    项目 #{policy.project_id} ·{" "}
                    {policy.enabled ? "项目审批开关已开启" : "未开启操作审批"}
                    {policy.can_manage === false ? " · 仅项目负责人/管理员可调整" : ""}
                  </p>
                </div>
                <Switch
                  aria-label={`${policy.project_name}的操作审批`}
                  checked={policy.enabled}
                  disabled={
                    policy.can_manage === false ||
                    policyMutation.isPending ||
                    policies.isError ||
                    !policies.data?.platform_enabled
                  }
                  onCheckedChange={(enabled) =>
                    setPolicyChange({
                      id: policy.project_id,
                      name: policy.project_name,
                      enabled,
                    })
                  }
                />
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {invalidApprovalParam && (
            <ErrorState
              title="审批编号无效"
              message={`链接中的审批 ID「${rawApproval}」不是有效的正整数。`}
              onRetry={closeDetail}
            />
          )}
          <div
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-ink-3"
            aria-label="审批统计"
          >
            <span>
              待审批{" "}
              <strong className="ml-1 text-lg font-semibold text-ink">
                {counts?.PENDING ?? "—"}
              </strong>
            </span>
            <span>
              已批准 <strong className="ml-1 text-sm text-ink">{counts?.APPROVED ?? 0}</strong>
            </span>
            <span>
              已拒绝 <strong className="ml-1 text-sm text-ink">{counts?.REJECTED ?? 0}</strong>
            </span>
            <span>
              已失效{" "}
              <strong className="ml-1 text-sm text-ink">
                {(counts?.CANCELLED ?? 0) + (counts?.EXPIRED ?? 0)}
              </strong>
            </span>
          </div>

          <div
            className={`grid items-start gap-5 ${
              selectedId ? "xl:grid-cols-[minmax(0,1fr)_minmax(350px,440px)]" : "grid-cols-1"
            }`}
          >
            <section className="min-w-0 overflow-hidden rounded-md border border-line bg-surface">
              {list.isPending && <Skeleton className="m-5 h-44" />}
              {list.isError && (
                <ErrorState
                  title="审批列表加载失败"
                  message={apiErrorMessage(list.error)}
                  onRetry={() => void list.refetch()}
                />
              )}
              {list.data &&
                !list.isError &&
                (list.data.items.length ? (
                  <>
                    <div className="hidden grid-cols-[minmax(0,1fr)_120px_90px] gap-4 border-b border-line bg-canvas px-5 py-3 text-xs text-ink-3 sm:grid">
                      <span>操作与风险</span>
                      <span>提交时间</span>
                      <span>审批状态</span>
                    </div>
                    <div className="divide-y divide-line">
                      {list.data.items.map((approval) => (
                        <button
                          key={approval.id}
                          type="button"
                          aria-pressed={selectedId === approval.id}
                          onClick={() => select(approval.id)}
                          className={`grid w-full grid-cols-1 gap-3 px-5 py-4 text-left transition-colors hover:bg-hover sm:grid-cols-[minmax(0,1fr)_120px_90px] sm:gap-4 ${
                            selectedId === approval.id ? "bg-accent-soft" : ""
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {riskLabels[approval.risk.category] || "操作待审查"}
                              <span className="ml-2 font-mono text-xs text-ink-3">
                                #{approval.id}
                              </span>
                            </p>
                            <p className="mt-1.5 line-clamp-2 break-words text-xs leading-relaxed text-ink-2">
                              {approval.risk.reason}
                            </p>
                            <p className="mt-2 truncate text-xs text-ink-3">
                              {approval.context_snapshot.project_name || "全局操作"} ·{" "}
                              {approval.tool}
                            </p>
                          </div>
                          <span className="text-xs leading-relaxed text-ink-3">
                            {fmtTime(approval.created_at)}
                          </span>
                          <span>
                            <StatusPill {...approvalStatuses[approval.status]} />
                            {approval.consumed_at && (
                              <span className="mt-1 block text-[11px] text-ink-3">
                                授权已消费
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                    <Pager
                      page={page}
                      pageSize={PAGE_SIZE}
                      total={list.data.total}
                      onPageChange={setPage}
                    />
                  </>
                ) : (
                  <EmptyState
                    icon={ShieldAlert}
                    title={status === "PENDING" ? "没有待审批的操作" : "没有符合条件的审批记录"}
                    description={
                      status === "PENDING"
                        ? "新的审批请求会自动出现在这里。可在项目审批策略中管理开关。"
                        : "调整项目或状态筛选后重试。"
                    }
                    dashed={false}
                  />
                ))}
            </section>

            {selectedId && (
              <aside className="order-first min-w-0 rounded-md border border-line bg-surface p-5 xl:sticky xl:top-5 xl:order-none">
                <div className="mb-3 flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="关闭操作详情"
                    onClick={closeDetail}
                  >
                    <X />
                  </Button>
                </div>
                {detail.isPending && <Skeleton className="h-60" />}
                {detail.isError ? (
                  <ErrorState
                    title="操作详情不可用"
                    message={apiErrorMessage(detail.error)}
                    onRetry={() => void detail.refetch()}
                  />
                ) : (
                  selected && (
                    <>
                      <ApprovalDetail approval={selected} />
                      {selected.can_decide && (
                        <div className="mt-5 flex gap-2 border-t border-line pt-4">
                          <Button
                            variant="primary"
                            onClick={() => {
                              setDecision("APPROVED");
                              setNote("");
                            }}
                          >
                            <Check />
                            批准本次操作
                          </Button>
                          <Button
                            variant="danger"
                            onClick={() => {
                              setDecision("REJECTED");
                              setNote("");
                            }}
                          >
                            <X />
                            拒绝
                          </Button>
                        </div>
                      )}
                    </>
                  )
                )}
              </aside>
            )}
          </div>
        </>
      )}

      <Modal
        open={decision !== null}
        onOpenChange={(open) => {
          if (!open && !decide.isPending) setDecision(null);
        }}
        title={decision === "APPROVED" ? "批准本次操作" : "拒绝本次操作"}
        size="lg"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={decide.isPending}
              onClick={() => setDecision(null)}
            >
              取消
            </Button>
            <Button
              variant={decision === "APPROVED" ? "primary" : "danger"}
              disabled={
                !note.trim() ||
                note.length > 2000 ||
                decide.isPending ||
                !selected?.can_decide ||
                detail.isError
              }
              onClick={submit}
            >
              {decide.isPending
                ? "正在提交…"
                : decision === "APPROVED"
                  ? "确认批准"
                  : "确认拒绝"}
            </Button>
          </>
        }
      >
        {selected && (
          <div className="flex flex-col gap-5">
            <ApprovalDetail approval={selected} />
            <Field label="审批理由" required>
              <Textarea
                rows={3}
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="说明授权依据或拒绝原因，将写入审计记录。"
              />
              {decision && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_REASONS[decision].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNote(preset)}
                      className="rounded border border-line bg-canvas px-2 py-0.5 text-[11px] text-ink-2 hover:border-accent hover:text-accent"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
            </Field>
            <p className="text-xs leading-relaxed text-ink-3">
              授权仅适用于当前执行者在有效期内提交的相同操作；参数变化或重复执行均需重新审批。批准后仍会校验项目范围与只读策略。
            </p>
            {!selected.can_decide && (
              <p role="alert" className="text-sm text-danger">
                审批状态已变化，请关闭弹窗查看最新记录。
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={policyChange !== null}
        onOpenChange={(open) => {
          if (!open && !policyMutation.isPending) setPolicyChange(null);
        }}
        title={policyChange?.enabled ? "开启操作审批" : "关闭操作审批"}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={policyMutation.isPending}
              onClick={() => setPolicyChange(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              disabled={
                policyMutation.isPending ||
                policies.isError ||
                (policyChange?.enabled === true && !policies.data?.platform_enabled)
              }
              onClick={() => {
                if (policyChange) policyMutation.mutate(policyChange);
              }}
            >
              确认变更
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-2">
          {policyChange?.name}：
          {policyChange?.enabled
            ? "高风险操作和风险评估不可用的操作将暂停，等待人工审批。"
            : "后续操作不再触发项目审批。已有审批记录和待办保留，项目范围与只读策略继续生效。"}
        </p>
      </Modal>
    </div>
  );
}
