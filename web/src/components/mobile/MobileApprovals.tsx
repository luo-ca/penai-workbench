import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  approvalsApi,
  approvalStatuses,
  type OperationApproval,
} from "../../api/operationApprovals";
import { imMobileApi, type MobileRequest, type PendingCounts } from "../../api/imMobile";
import { apiErrorMessage } from "../../api/errors";
import { Button, DateTimeInput, ErrorState, Field, Input, Modal, Textarea } from "../../ui";
import { fmtTime } from "../../ui/format";
import HumanInterventionPanel from "../HumanInterventionPanel";
import { addMonthsIso, localDate, parseUtcDate } from "../chat/project-forms/BusinessAndScopeFields";

type Kind = "operation" | "project" | "human";
export default function MobileApprovals({
  initialId,
  initialKind,
  counts,
  onOpenConversation,
}: {
  initialId?: number;
  initialKind?: string;
  counts?: PendingCounts;
  onOpenConversation?: (conversationId: number) => void;
}) {
  const client = useQueryClient();
  const [kind, setKind] = useState<Kind>(
    initialKind === "project" ? "project" : initialKind === "human" ? "human" : "operation",
  );
  const [offset, setOffset] = useState(0);
  const [id, setId] = useState<number | undefined>(
    initialKind === "copilot" ? undefined : initialId,
  );
  const [note, setNote] = useState("");
  const [owner, setOwner] = useState("");
  const [targets, setTargets] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const operations = useQuery({
    queryKey: ["mobile-operations", offset],
    queryFn: () => approvalsApi.list({ limit: 50, offset }),
    enabled: kind === "operation",
    refetchInterval: 5000,
  });
  const projects = useQuery({
    queryKey: ["mobile-requests", offset],
    queryFn: () => imMobileApi.requests(offset),
    enabled: kind === "project",
    refetchInterval: 5000,
  });
  const detail = useQuery<OperationApproval | MobileRequest>({
    queryKey: ["mobile-approval", kind, id],
    queryFn: () =>
      kind === "operation"
        ? approvalsApi.detail(id!)
        : imMobileApi.request(id!),
    enabled: !!id,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  useEffect(() => {
    setNote("");
    setConfirm(null);
    setError("");
    const row = detail.data;
    if (row && "payload" in row) {
      setOwner(row.payload.business_owner || row.requester_username || "");
      setTargets(row.payload.targets.join("\n"));
      const startSource = row.payload.starts_at || row.created_at;
      const endSource = row.payload.ends_at || addMonthsIso(startSource, 6);
      setStarts(localDate(startSource) ?? "");
      setEnds(localDate(endSource) ?? "");
    }
  }, [detail.data]);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["mobile-approval"] });
    await client.invalidateQueries({ queryKey: ["mobile-operations"] });
    await client.invalidateQueries({ queryKey: ["mobile-requests"] });
  };
  const decide = async () => {
    if (!id || !detail.data || !note.trim() || confirm === null || busy) return;
    setBusy(true);
    setError("");
    try {
      if ("payload" in detail.data) {
        const startSource = detail.data.payload.starts_at || detail.data.created_at;
        const endSource = detail.data.payload.ends_at || addMonthsIso(startSource, 6);
        const defaultStartLocal = localDate(startSource) ?? "";
        const defaultEndLocal = localDate(endSource) ?? "";
        await imMobileApi.decide(id, {
          approve: confirm,
          reason: note.trim(),
          version: detail.data.version,
          approved_targets: targets
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          business_owner: owner.trim() || undefined,
          starts_at:
            starts === defaultStartLocal
              ? (parseUtcDate(startSource)?.toISOString() ?? undefined)
              : starts
                ? new Date(starts).toISOString()
                : undefined,
          ends_at:
            ends === defaultEndLocal
              ? (parseUtcDate(endSource)?.toISOString() ?? undefined)
              : ends
                ? new Date(ends).toISOString()
                : undefined,
        });
      } else
        await approvalsApi.decide(
          id,
          confirm ? "APPROVED" : "REJECTED",
          note.trim(),
        );
      setConfirm(null);
      await refresh();
    } catch (e) {
      setError(apiErrorMessage(e, "审批未完成，请刷新后核对状态"));
    } finally {
      setBusy(false);
    }
  };
  const selected = detail.data;
  const rows = kind === "operation" ? operations.data?.items : projects.data;
  return (
    <section className="space-y-4" aria-label="手机审批">
      {initialKind === "copilot" && (
        <p role="status" className="rounded-lg border border-line bg-surface p-3 text-xs text-ink-2">
          Copilot 对话中的授权确认属于对应会话，请切换到「对话」标签页查看并确认操作
          {initialId ? `（操作 #${initialId}）` : ""}。
          {onOpenConversation && (
            <button
              type="button"
              className="ml-2 font-medium text-accent underline"
              onClick={() => onOpenConversation(0)}
            >
              前往对话
            </button>
          )}
        </p>
      )}
      <nav className="flex flex-wrap gap-2" aria-label="审批类型">
        {(
          [
            { key: "operation", label: "高危操作", count: counts?.operation_approvals ?? 0 },
            { key: "project", label: "项目与范围", count: counts?.project_requests ?? 0 },
            { key: "human", label: "人工协助", count: counts?.human_interventions ?? 0 },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.key}
            aria-pressed={kind === tab.key}
            variant={kind === tab.key ? "primary" : "secondary"}
            onClick={() => {
              setKind(tab.key);
              setId(undefined);
              setOffset(0);
            }}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className="ml-1.5 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-danger px-1 text-[11px] text-white">
                {tab.count}
              </span>
            )}
          </Button>
        ))}
        <Button className="ml-auto" onClick={() => void refresh()}>
          刷新
        </Button>
      </nav>
      {kind === "human" ? (
        <HumanInterventionPanel initialId={id} compact />
      ) : (
        <>
      {((operations.isError && kind === "operation") ||
        (projects.isError && kind === "project")) && (
        <ErrorState
          title="审批列表加载失败"
          message={apiErrorMessage(
            kind === "operation" ? operations.error : projects.error,
          )}
          onRetry={() => void refresh()}
        />
      )}
      {!rows?.length && <p className="text-sm text-ink-3">暂无可见审批。</p>}
      <div className="space-y-2">
        {rows?.map((row) => (
          <button
            key={row.id}
            className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm ${row.id === id ? "border-accent bg-elevated" : "border-line bg-surface"}`}
            onClick={() => {
              setId(row.id);
              setError("");
            }}
          >
            <span>
              #{row.id} · {"tool" in row ? row.tool : row.title}
            </span>
            <span className="shrink-0 text-xs text-ink-3">
              {approvalStatuses[row.status as keyof typeof approvalStatuses]
                ?.label || row.status}
            </span>
          </button>
        ))}
      </div>
      {(offset > 0 || (rows?.length || 0) === 50) && (
        <div className="flex justify-end gap-2">
          <Button
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            上一页
          </Button>
          <Button
            disabled={(rows?.length || 0) < 50}
            onClick={() => setOffset(offset + 50)}
          >
            下一页
          </Button>
        </div>
      )}
      {detail.isFetching && <p role="status">正在读取审批详情…</p>}
      {detail.isError && (
        <ErrorState
          title="审批详情读取失败"
          message={apiErrorMessage(detail.error)}
          onRetry={() => void detail.refetch()}
        />
      )}
      {selected && !detail.isError && (
        <article className="space-y-4 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">审批详情 #{selected.id}</h2>
          {"tool" in selected ? (
            <>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-ink-3">操作工具</dt>
                  <dd className="break-all">{selected.tool}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-3">项目与任务</dt>
                  <dd>
                    {selected.context_snapshot.project_name ||
                      `项目 #${selected.project_id || "全局"}`}{" "}
                    ·{" "}
                    {selected.context_snapshot.task_name ||
                      `任务 #${selected.task_id || "无"}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-3">授权目标</dt>
                  <dd className="break-all">
                    {selected.context_snapshot.target || "未记录"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-3">风险说明</dt>
                  <dd>{selected.risk.reason || selected.summary}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-3">有效截止</dt>
                  <dd>{fmtTime(selected.expires_at)}</dd>
                </div>
              </dl>
              <Field label="完整操作参数">
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all bg-canvas p-3 text-xs">
                  {JSON.stringify(selected.arguments, null, 2)}
                </pre>
              </Field>
            </>
          ) : (
            <>
              <h3 className="text-sm">{selected.title}</h3>
              <p className="whitespace-pre-wrap break-words text-sm">
                {selected.reason}
              </p>
              <p className="text-xs text-ink-3">
                申请人：{selected.requester_username || `#${selected.requester_id}`} ·{" "}
                {selected.kind === "PROJECT"
                  ? "项目立项"
                  : selected.kind === "QUOTA"
                    ? "额度调整申请"
                    : `项目 #${selected.project_id} 范围变更`}
              </p>
              {selected.kind === "QUOTA" ? (
                <div className="space-y-1 rounded border border-line bg-canvas p-3 text-xs text-ink-2">
                  <p className="font-medium text-ink">申请额度上限：</p>
                  {selected.payload.requested_limits?.daily_tokens != null && <p>每日 Token：{selected.payload.requested_limits.daily_tokens.toLocaleString()}</p>}
                  {selected.payload.requested_limits?.max_concurrent_runs != null && <p>同时运行：{selected.payload.requested_limits.max_concurrent_runs}</p>}
                  {selected.payload.requested_limits?.max_runtime_seconds != null && <p>单次时长：{selected.payload.requested_limits.max_runtime_seconds} 秒</p>}
                </div>
              ) : (
                <Field label="核定授权目标（每行一项）">
                  <Textarea
                    aria-label="核定授权目标"
                    value={targets}
                    disabled={!selected.can_decide}
                    onChange={(e) => setTargets(e.target.value)}
                    rows={4}
                  />
                </Field>
              )}
              {selected.kind === "PROJECT" && (
                <>
                  <Field label="业务负责人">
                    <Input
                      aria-label="业务负责人"
                      placeholder={selected.requester_username || "默认由申请人担任"}
                      value={owner}
                      disabled={!selected.can_decide}
                      onChange={(e) => setOwner(e.target.value)}
                    />
                  </Field>
                  <Field label="授权开始时间（本地时间，固定为申请时间）">
                    <DateTimeInput
                      value={starts}
                      disabled
                      clearable={false}
                      onValueChange={setStarts}
                    />
                  </Field>
                  <Field label="授权结束时间（本地时间）">
                    <DateTimeInput
                      value={ends}
                      disabled={!selected.can_decide}
                      onValueChange={setEnds}
                    />
                  </Field>
                </>
              )}
            </>
          )}
          {selected.can_decide ? (
            <>
              <Field label="审批理由（必填）">
                <Textarea
                  aria-label="审批理由"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={2000}
                />
              </Field>
              <div className="flex gap-3">
                <Button
                  variant="primary"
                  disabled={busy || !note.trim() || detail.isFetching}
                  onClick={() => setConfirm(true)}
                >
                  批准
                </Button>
                <Button
                  variant="danger"
                  disabled={busy || !note.trim() || detail.isFetching}
                  onClick={() => setConfirm(false)}
                >
                  拒绝
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-3">
              状态：
              {approvalStatuses[
                selected.status as keyof typeof approvalStatuses
              ]?.label || selected.status}
              。
              {"decision_note" in selected
                ? selected.decision_note
                : selected.decision_reason}
              {selected.status === "PENDING"
                ? "当前账号没有此项审批权限。"
                : ""}
            </p>
          )}
        </article>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Modal
        open={confirm !== null}
        onOpenChange={(open) => !open && !busy && setConfirm(null)}
        title={confirm ? "确认批准" : "确认拒绝"}
      >
        <p className="text-sm">
          审批 #{id}：
          {confirm
            ? "批准后将授予已核对的授权范围或允许对应操作继续。"
            : "拒绝后本次申请不会执行。"}
        </p>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">
          审批理由：{note}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-3">
          <Button disabled={busy} onClick={() => setConfirm(null)}>
            返回核对
          </Button>
          <Button
            variant={confirm ? "primary" : "danger"}
            disabled={busy}
            onClick={() => void decide()}
          >
            确认{confirm ? "批准" : "拒绝"}
          </Button>
        </div>
      </Modal>
        </>
      )}
    </section>
  );
}
