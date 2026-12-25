import { useEffect, useState } from "react";
import { AlertCircle, Building2, FolderPlus, Layers, ShieldPlus } from "lucide-react";
import api from "../../../api/client";
import { apiErrorMessage } from "../../../api/errors";
import { type WorkAction, type WorkBootstrap, type WorkRequest } from "../../../api/chat";
import { Button, DateTimeInput, Input, Modal, SimpleSelect, Textarea, cn, toast } from "../../../ui";
import { LimitFields, type LimitsValue } from "../AccessFields";
import { useDiscardChanges, useProjectOperation, useRequestIdentity } from "../projectUi";
import { ActionPreview } from "../WorkPrimitives";
import {
  BusinessFields,
  FieldWrap,
  ScopeFields,
  TargetSyntaxGuide,
  addMonthsIso,
  isoDate,
  localDate,
  parseUtcDate,
  targetLines,
  validateBusiness,
} from "./BusinessAndScopeFields";

export function RequestDialog({
  open,
  bootstrap,
  onClose,
  onSubmitted,
  projectId,
}: {
  open: boolean;
  bootstrap: WorkBootstrap;
  onClose: () => void;
  onSubmitted: () => void;
  projectId?: number;
}) {
  const [kind, setKind] = useState("PROJECT");
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<Record<string, any>>({});
  const [defaultEndLocal, setDefaultEndLocal] = useState("");
  const [error, setError] = useState("");

  const identity = useRequestIdentity();

  useEffect(() => {
    if (open) {
      identity.reset();
      setKind(projectId ? "SCOPE" : "PROJECT");
      if (projectId) {
        setDefaultEndLocal("");
        setValues({ project_id: projectId });
      } else {
        const nowIso = new Date().toISOString();
        const startLocal = localDate(nowIso) ?? "";
        const endLocal = localDate(addMonthsIso(nowIso, 6)) ?? "";
        setDefaultEndLocal(endLocal);
        setValues({
          business_owner: bootstrap.user?.username || "",
          starts_at: startLocal,
          ends_at: endLocal,
        });
      }
      setError("");
    }
  }, [open, projectId, bootstrap.user?.username]);

  const close = useDiscardChanges(
    open && !!(values.name || values.description || values.targets),
    busy,
    onClose,
  );

  const submit = async () => {
    if (busy) return;
    const errors = validateBusiness(values, false, false);
    if (Object.keys(errors).length) {
      setError(Object.values(errors)[0] || "请填写申请标题与需求说明");
      return;
    }
    if (kind === "SCOPE" && (!values.project_id || !values.targets?.trim())) {
      setError("请选择项目并填写目标范围");
      return;
    }
    if (kind === "QUOTA") {
      const lim = (values.requested_limits || {}) as LimitsValue;
      if (!lim.daily_tokens && !lim.max_concurrent_runs && !lim.max_runtime_seconds) {
        setError("请至少填写一项期望调整的额度上限");
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      const payload = {
        kind,
        project_id: kind === "PROJECT" ? null : (values.project_id ?? null),
        title: values.name,
        reason: values.description,
        business_owner: values.business_owner || null,
        starts_at: kind === "PROJECT" ? null : isoDate(values.starts_at as string),
        ends_at:
          kind === "PROJECT"
            ? values.ends_at && values.ends_at !== defaultEndLocal
              ? isoDate(values.ends_at as string)
              : null
            : isoDate(values.ends_at as string),
        targets: kind === "QUOTA" ? [] : targetLines(values.targets as string),
        requested_limits: kind === "QUOTA" ? values.requested_limits || {} : null,
      };
      await api.post("/api/copilot/requests", { ...payload, client_request_id: identity(payload) });
      setValues({});
      onSubmitted();
      onClose();
      toast.success("申请已提交");
    } catch (e) {
      toast.error(apiErrorMessage(e, "申请提交失败"));
    } finally {
      setBusy(false);
    }
  };

  const currentProject = projectId ? bootstrap.projects.find((p) => p.id === projectId) : null;

  return (
    <Modal
      open={open}
      onOpenChange={() => void close()}
      title="提交授权与额度申请"
      description="向管理员发起业务项目立项、新增授权资产范围或额度调整申请，审核批准后生效"
      size="lg"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="secondary" disabled={busy} type="button" onClick={() => void close()}>
            取消
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void submit()}>
            {busy ? "正在提交…" : "提交申请"}
          </Button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {!projectId ? (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-[var(--text-2)]">申请类型</span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setKind("PROJECT")}
                className={cn("pm-choice-card", kind === "PROJECT" && "is-selected")}
              >
                <div className="flex items-center gap-2">
                  <FolderPlus
                    className={cn(
                      "size-4",
                      kind === "PROJECT" ? "text-[var(--accent)]" : "text-[var(--text-3)]",
                    )}
                  />
                  <span className="text-xs font-semibold text-[var(--text-1)]">新业务项目</span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  为全新业务系统建立独立项目，业务负责人默认归属申请人，由管理员核定初始边界
                </p>
              </button>
              <button
                type="button"
                onClick={() => setKind("SCOPE")}
                className={cn("pm-choice-card", kind === "SCOPE" && "is-selected")}
              >
                <div className="flex items-center gap-2">
                  <ShieldPlus
                    className={cn(
                      "size-4",
                      kind === "SCOPE" ? "text-[var(--accent)]" : "text-[var(--text-3)]",
                    )}
                  />
                  <span className="text-xs font-semibold text-[var(--text-1)]">已有项目增加目标</span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  向已授权的业务项目中追加新的域名、IP、网段或资产目标
                </p>
              </button>
              <button
                type="button"
                onClick={() => setKind("QUOTA")}
                className={cn("pm-choice-card", kind === "QUOTA" && "is-selected")}
              >
                <div className="flex items-center gap-2">
                  <Layers
                    className={cn(
                      "size-4",
                      kind === "QUOTA" ? "text-[var(--accent)]" : "text-[var(--text-3)]",
                    )}
                  />
                  <span className="text-xs font-semibold text-[var(--text-1)]">额度与并发申请</span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  申请提升个人或指定项目的每日 Token、并发运行或单次时长上限
                </p>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--hover)] p-3">
              <Building2 className="size-4 shrink-0 text-[var(--accent)]" />
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-[var(--text-1)]">
                  当前项目：{currentProject?.name || `#${projectId}`}
                </span>
                <span className="text-[11px] text-[var(--text-3)]">
                  可为该项目申请增加授权目标范围或调整项目资源额度
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setKind("SCOPE")}
                className={cn("pm-choice-card", kind === "SCOPE" && "is-selected")}
              >
                <span className="text-xs font-semibold text-[var(--text-1)]">增加目标范围</span>
              </button>
              <button
                type="button"
                onClick={() => setKind("QUOTA")}
                className={cn("pm-choice-card", kind === "QUOTA" && "is-selected")}
              >
                <span className="text-xs font-semibold text-[var(--text-1)]">申请项目额度</span>
              </button>
            </div>
          </div>
        )}

        {(kind === "SCOPE" || kind === "QUOTA") && !projectId && (
          <FieldWrap
            label={kind === "QUOTA" ? "关联项目（留空表示申请个人额度）" : "所属项目"}
            required={kind === "SCOPE"}
          >
            <SimpleSelect
              ariaLabel="所属项目"
              value={values.project_id ? String(values.project_id) : "none"}
              onValueChange={(v) =>
                setValues((prev) => ({
                  ...prev,
                  project_id: v === "none" ? undefined : Number(v),
                }))
              }
              options={[
                ...(kind === "QUOTA" ? [{ value: "none", label: "个人全局额度" }] : []),
                ...bootstrap.projects.map((p) => ({ value: String(p.id), label: p.name })),
              ]}
              placeholder="选择项目"
            />
          </FieldWrap>
        )}

        <BusinessFields
          purpose={kind === "QUOTA" ? "额度调整说明" : "希望完成的工作"}
          ownerExtra={kind === "PROJECT" ? "默认由申请发起人担任，留空时将自动归属当前申请人" : undefined}
          startReadOnly={kind === "PROJECT"}
          startExtra={kind === "PROJECT" ? "授权开始时间固定为申请提交时间" : undefined}
          endExtra={kind === "PROJECT" ? "默认为申请时间后 6 个月，可按需调整" : undefined}
          value={values}
          onChange={(v) => setValues((prev) => ({ ...prev, ...v }))}
        />

        {kind === "QUOTA" ? (
          <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
            <span className="text-xs font-semibold text-[var(--text-1)]">期望调整后的额度上限</span>
            <LimitFields
              scope={values.project_id ? "project" : "user"}
              limits={(values.requested_limits as LimitsValue) ?? {}}
              onChange={(requested_limits) =>
                setValues((prev) => ({ ...prev, requested_limits }))
              }
            />
          </div>
        ) : (
          <ScopeFields
            optional={kind === "PROJECT"}
            value={values.targets ?? ""}
            onChange={(v) => setValues((prev) => ({ ...prev, targets: v }))}
          />
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-danger/30 bg-danger/10 px-3.5 py-2 text-xs text-danger">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </form>
    </Modal>
  );
}

export function RequestDecisionDialog({
  request,
  onClose,
  onDone,
}: {
  request?: WorkRequest;
  onClose: () => void;
  onDone: (projectId?: number) => void;
}) {
  const [action, setAction] = useState<WorkAction>();
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<Record<string, any>>({});

  const operation = useProjectOperation();

  const defaultOwner = request
    ? request.payload.business_owner?.trim() || request.requester_username?.trim() || ""
    : "";
  const defaultStartSource = request
    ? request.payload.starts_at || request.created_at
    : undefined;
  const defaultEndSource = request
    ? request.payload.ends_at || addMonthsIso(defaultStartSource, 6) || undefined
    : undefined;
  const defaultStartLocal = localDate(defaultStartSource) ?? "";
  const defaultEndLocal = localDate(defaultEndSource) ?? "";

  useEffect(() => {
    if (request) {
      operation.reset();
      setAction(undefined);
      setValues({
        approved_targets: request.payload.targets.join("\n"),
        business_owner: defaultOwner,
        starts_at: defaultStartLocal,
        ends_at: defaultEndLocal,
        reason: "",
      });
    }
  }, [request?.id]);

  const close = useDiscardChanges(
    !!request &&
      JSON.stringify(values) !==
        JSON.stringify({
          approved_targets: request?.payload.targets.join("\n"),
          business_owner: defaultOwner,
          starts_at: defaultStartLocal,
          ends_at: defaultEndLocal,
          reason: "",
        }),
    busy,
    onClose,
  );

  const finish = (completed: WorkAction) => {
    operation.reset();
    if (completed.status !== "COMPLETED") {
      setAction(undefined);
      return;
    }

    const decision = completed.result.data as Pick<WorkRequest, "status" | "project_id"> | undefined;
    onClose();
    onDone(decision?.status === "APPROVED" ? decision.project_id ?? undefined : undefined);
  };

  const submit = async () => {
    if (!request || busy) return;
    if (request.kind !== "QUOTA" && !values.approved_targets?.trim()) {
      toast.warning("请填写最终授权目标");
      return;
    }
    const resolvedOwner = values.business_owner?.trim() || defaultOwner || null;
    const effectiveStart =
      parseUtcDate(defaultStartSource)?.toISOString() ?? isoDate(values.starts_at as string);
    const effectiveEnd =
      values.ends_at && values.ends_at !== defaultEndLocal
        ? isoDate(values.ends_at as string)
        : (parseUtcDate(defaultEndSource)?.toISOString() ?? null);
    if (
      request.kind === "PROJECT" &&
      effectiveStart &&
      effectiveEnd &&
      new Date(effectiveEnd) <= new Date(effectiveStart)
    ) {
      toast.warning("授权结束时间必须晚于开始时间");
      return;
    }
    setBusy(true);
    try {
      const preview = await operation("request_decide", {
        request_id: request.id,
        approve: true,
        reason: values.reason || "",
        approved_targets:
          request.kind === "QUOTA" ? [] : targetLines(values.approved_targets as string),
        business_owner: resolvedOwner,
        starts_at: effectiveStart,
        ends_at: effectiveEnd,
      });
      if (preview.status === "COMPLETED") finish(preview);
      else setAction(preview);
    } catch (e) {
      toast.error(apiErrorMessage(e, "审批预览失败"));
    } finally {
      setBusy(false);
    }
  };

  const approvedCount = targetLines(values.approved_targets).length;
  const kindMeta = request
    ? ({
        PROJECT: { modalTitle: "核定项目授权", modalDesc: "核实业务需求并确定最终授权目标范围，确认后生效；若存在等待该授权的挂起工作将自动继续。", label: "新业务项目" },
        SCOPE: { modalTitle: "核定范围扩展申请", modalDesc: "核实业务需求并确定最终授权目标范围，确认后生效；若存在等待该授权的挂起工作将自动继续。", label: "增加目标范围" },
        QUOTA: { modalTitle: "核定额度调整申请", modalDesc: "核实额度调整需求，确认后更新配额并恢复受限工作。", label: "额度调整申请" },
      }[request.kind] ?? { modalTitle: "核定项目授权", modalDesc: "核实业务需求并确定最终授权目标范围，确认后生效；若存在等待该授权的挂起工作将自动继续。", label: request.kind })
    : { modalTitle: "核定项目授权", modalDesc: "核实业务需求并确定最终授权目标范围。", label: "" };

  return (
    <Modal
      open={!!request}
      onOpenChange={() => void close()}
      title={kindMeta.modalTitle}
      description={kindMeta.modalDesc}
      size="lg"
      footer={
        action ? null : (
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => void close()}>
              取消
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void submit()}>
              {busy ? "正在检查…" : "预览批准结果"}
            </Button>
          </div>
        )
      }
    >
      {action ? (
        <ActionPreview
          action={action}
          onBusyChange={setBusy}
          onDone={finish}
        />
      ) : (
        request && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                    {kindMeta.label}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-3)]">申请 #{request.id}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-3)]">
                  <span>申请人：{request.requester_username || `用户 #${request.requester_id}`}</span>
                  {request.project_id != null && (
                    <span>所属项目：{request.project_name || `#${request.project_id}`}</span>
                  )}
                </div>
              </div>
              <h3 className="text-sm font-semibold text-[var(--text-1)]">{request.title}</h3>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-2)]">{request.reason}</p>
            </div>

            {request.kind === "QUOTA" ? (
              <div className="space-y-1 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5 text-xs text-[var(--text-2)]">
                <p className="font-semibold text-[var(--text-1)]">申请调整的额度上限：</p>
                {request.payload.requested_limits?.daily_tokens != null && (
                  <p>
                    每日 Token 上限：{request.payload.requested_limits.daily_tokens.toLocaleString()}
                  </p>
                )}
                {request.payload.requested_limits?.max_concurrent_runs != null && (
                  <p>同时运行上限：{request.payload.requested_limits.max_concurrent_runs}</p>
                )}
                {request.payload.requested_limits?.max_runtime_seconds != null && (
                  <p>单次运行上限：{request.payload.requested_limits.max_runtime_seconds} 秒</p>
                )}
                <p className="pt-1 text-[11px] text-[var(--text-3)]">
                  批准后将自动更新额度配置并恢复因额度暂停的工作/对话。
                </p>
              </div>
            ) : (
              <>
                <FieldWrap
                  label="最终授权目标"
                  required
                  badge={
                    approvedCount > 0 ? (
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                        已核定 {approvedCount} 项目标
                      </span>
                    ) : undefined
                  }
                  extra="每行一个域名、IP、网段或 URL；精确域名加 = 前缀，可用“目标 | 443,8443”限定端口。"
                >
                  <Textarea
                    className="font-mono text-xs leading-relaxed"
                    rows={4}
                    value={values.approved_targets ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, approved_targets: e.target.value }))
                    }
                  />
                </FieldWrap>
                <TargetSyntaxGuide />
              </>
            )}

            {request.kind === "PROJECT" && (
              <>
                <FieldWrap
                  label="业务负责人"
                  extra="默认由申请发起人担任，留空时将自动归属申请人；如需指定其他接口人可修改"
                >
                  <Input
                    placeholder={defaultOwner || "默认由申请发起人担任"}
                    value={values.business_owner ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, business_owner: e.target.value }))
                    }
                  />
                </FieldWrap>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrap label="授权开始时间" extra="固定为申请发起时间">
                    <DateTimeInput
                      value={values.starts_at ?? ""}
                      disabled
                      clearable={false}
                      onValueChange={(v) => setValues((prev) => ({ ...prev, starts_at: v }))}
                    />
                  </FieldWrap>
                  <FieldWrap label="授权结束时间" extra="默认为申请时间后 6 个月，留空时自动按 6 个月生效">
                    <DateTimeInput
                      value={values.ends_at ?? ""}
                      onValueChange={(v) => setValues((prev) => ({ ...prev, ends_at: v }))}
                    />
                  </FieldWrap>
                </div>
              </>
            )}

            <FieldWrap label="审批说明" extra="向申请人说明审批意见、范围核减原因或合规注意事项">
              <Textarea
                rows={2}
                placeholder="例如：已核实业务授权，限定端口为 Web 业务端口"
                value={values.reason ?? ""}
                onChange={(e) => setValues((prev) => ({ ...prev, reason: e.target.value }))}
              />
            </FieldWrap>
          </div>
        )
      )}
    </Modal>
  );
}
