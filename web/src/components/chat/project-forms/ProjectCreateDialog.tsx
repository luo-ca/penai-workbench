import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Info,
  Layers,
  Save,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import api from "../../../api/client";
import { apiErrorMessage } from "../../../api/errors";
import { type WorkAction } from "../../../api/chat";
import { Button, Modal, MultiSelect, SimpleSelect, Textarea, cn, toast } from "../../../ui";
import { LimitFields } from "../AccessFields";
import { memberRoles, useDiscardChanges, useProjectOperation } from "../projectUi";
import { ActionPreview } from "../WorkPrimitives";
import {
  BusinessFields,
  FieldWrap,
  ScopeFields,
  projectFormPayload,
  targetLines,
  validateBusiness,
} from "./BusinessAndScopeFields";

const CREATE_STEPS = [
  { label: "业务信息", desc: "基础信息与负责人" },
  { label: "授权目标", desc: "范围清单与排除边界" },
  { label: "成员与额度", desc: "人员权限与预算" },
  { label: "检查并启用", desc: "信息核对与确认" },
];

function CreateStepNav({ step, onSelect }: { step: number; onSelect: (idx: number) => void }) {
  return (
    <nav className="wb-create-steps pm-stepper" aria-label="创建步骤">
      {CREATE_STEPS.map((item, index) => {
        const isCurrent = index === step;
        const isDone = index < step;
        const isClickable = isDone;
        return (
          <div key={item.label} className="flex min-w-0 flex-1 items-center">
            <button
              type="button"
              disabled={!isClickable}
              onClick={() => isClickable && onSelect(index)}
              className={cn(
                "pm-stepper-item",
                isCurrent && "is-active",
                isDone && "is-done",
                isClickable && "is-clickable",
              )}
            >
              <div className="pm-stepper-badge">
                {isDone ? <Check className="size-3.5 stroke-[2.5]" /> : index + 1}
              </div>
              <div className="pm-stepper-text">
                <span className={cn("pm-stepper-title", isCurrent && "is-active")}>
                  {index + 1}. {item.label}
                </span>
                <span className="pm-stepper-desc hidden sm:inline">{item.desc}</span>
              </div>
            </button>
            {index < CREATE_STEPS.length - 1 && (
              <div className={cn("pm-stepper-line hidden md:block", isDone && "is-done")} />
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function ProjectCreateDialog({
  open,
  onClose,
  onCreated,
  canConfigureBudget = false,
}: {
  canConfigureBudget?: boolean;
  open: boolean;
  onClose: () => void;
  onCreated: (projectId?: number) => void;
}) {
  const [users, setUsers] = useState<{ id: number; username: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<WorkAction>();
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const selectedMembers: number[] = values.member_ids || [];

  useEffect(() => {
    if (!open) return;
    let active = true;
    api
      .get<{ id: number; username: string }[]>("/api/copilot/manageable-users")
      .then((res) => {
        if (active) setUsers(res.data || []);
      })
      .catch(() => {
        if (active) setUsers([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const operation = useProjectOperation();

  useEffect(() => {
    if (open) {
      operation.reset();
      setValues({});
      setErrors({});
      setStep(0);
      setAction(undefined);
    }
  }, [open]);

  const close = useDiscardChanges(
    open && Object.values(values).some((value) => value != null && value !== ""),
    busy,
    onClose,
  );

  const submit = async (draft = false) => {
    if (busy) return;
    const errs = validateBusiness(values, draft);
    if (!draft && !values.targets?.trim()) Object.assign(errs, { targets: "请填写授权目标" });
    setErrors(errs);
    if (Object.keys(errs).length) {
      setStep(errs.name || errs.description || errs.business_owner || errs.ends_at ? 0 : 1);
      return;
    }
    setBusy(true);
    try {
      const done = await operation(
        draft ? "project_draft_create" : "project_create",
        projectFormPayload(values),
      );
      if (done.status === "COMPLETED") {
        toast.success(draft ? "项目草稿已保存" : "项目已创建");
        onCreated((done.result?.data as { project_id?: number })?.project_id);
        onClose();
      } else {
        setAction(done);
      }
    } catch (error) {
      toast.error(apiErrorMessage(error, draft ? "保存草稿失败" : "创建预览失败"));
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    const errs: Record<string, string> =
      step === 0
        ? validateBusiness(values)
        : step === 1 && !values.targets?.trim()
          ? { targets: "请填写授权目标" }
          : {};
    setErrors(errs);
    if (!Object.keys(errs).length) setStep(step + 1);
  };

  const allowedList = targetLines(values.targets);
  const deniedList = targetLines(values.denied_targets);

  return (
    <Modal
      open={open}
      onOpenChange={() => void close()}
      title="创建业务项目"
      size="lg"
      footer={
        action ? null : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void submit(true)}
              className="text-xs"
            >
              <Save className="mr-1 size-3.5" />
              保存草稿
            </Button>
            <div className="flex items-center gap-2">
              {step > 0 && (
                <Button disabled={busy} onClick={() => setStep(step - 1)}>
                  <ArrowLeft className="mr-1 size-3.5" />
                  上一步
                </Button>
              )}
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => (step === 3 ? void submit() : next())}
              >
                {step === 3 ? "检查并启用" : "下一步"}
                {step < 3 && <ArrowRight className="ml-1 size-3.5" />}
              </Button>
            </div>
          </div>
        )
      }
    >
      {action ? (
        <ActionPreview
          action={action}
          onBusyChange={setBusy}
          onDone={(done) => {
            operation.reset();
            if (done.status === "COMPLETED") {
              setValues({});
              setStep(0);
              onCreated((done.result?.data as { project_id?: number })?.project_id);
              onClose();
            } else {
              setAction(undefined);
            }
          }}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <CreateStepNav step={step} onSelect={(idx) => setStep(idx)} />

          <div className="flex min-w-0 flex-col gap-4">
            {step === 0 && (
              <BusinessFields
                requiredOwner
                value={values}
                onChange={(v) => setValues((prev) => ({ ...prev, ...v }))}
                errors={errors}
              />
            )}

            {step === 1 && (
              <>
                <ScopeFields
                  value={values.targets ?? ""}
                  onChange={(v) => setValues((prev) => ({ ...prev, targets: v }))}
                  error={errors.targets}
                />
                <FieldWrap
                  label="排除目标(可选)"
                  badge={
                    deniedList.length > 0 ? (
                      <span className="rounded-full bg-danger/10 px-2 py-0.5 font-mono text-[11px] font-medium text-danger">
                        已排除 {deniedList.length} 项
                      </span>
                    ) : undefined
                  }
                  extra="排除目标具有最高准入拦截优先级，命中排除项的探测请求将被严格阻断。"
                >
                  <Textarea
                    className="font-mono text-xs leading-relaxed"
                    rows={2}
                    placeholder="每行一个明确排除的目标"
                    value={values.denied_targets ?? ""}
                    onChange={(e) => setValues((prev) => ({ ...prev, denied_targets: e.target.value }))}
                  />
                </FieldWrap>
              </>
            )}

            {step === 2 && (
              <>
                <FieldWrap
                  label="项目成员"
                  extra="获授权成员将可以在其工作台中查看该项目并执行已授权的工作"
                >
                  <MultiSelect
                    ariaLabel="项目成员"
                    value={selectedMembers.map(String)}
                    onChange={(ids: string[]) =>
                      setValues((prev) => ({ ...prev, member_ids: ids.map(Number) }))
                    }
                    options={users.map((user) => ({ value: String(user.id), label: user.username }))}
                    placeholder="选择获授权员工；也可创建后分配"
                  />
                </FieldWrap>

                {selectedMembers.length > 0 ? (
                  <div className="flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-1)]">
                        <Users className="size-3.5 text-[var(--accent)]" />
                        成员角色权限配置 ({selectedMembers.length} 人)
                      </span>
                      {selectedMembers.length > 1 && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="text-[var(--text-3)]">快捷分配:</span>
                          <button
                            type="button"
                            onClick={() => {
                              const roles: Record<string, string> = {};
                              selectedMembers.forEach((id) => (roles[String(id)] = "operator"));
                              setValues((prev) => ({
                                ...prev,
                                member_roles: { ...(prev.member_roles || {}), ...roles },
                              }));
                            }}
                            className="cursor-pointer text-[var(--accent)] hover:underline"
                          >
                            全设为执行员
                          </button>
                          <span className="text-[var(--border)]">|</span>
                          <button
                            type="button"
                            onClick={() => {
                              const roles: Record<string, string> = {};
                              selectedMembers.forEach((id) => (roles[String(id)] = "viewer"));
                              setValues((prev) => ({
                                ...prev,
                                member_roles: { ...(prev.member_roles || {}), ...roles },
                              }));
                            }}
                            className="cursor-pointer text-[var(--accent)] hover:underline"
                          >
                            全设为查看者
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {selectedMembers.map((id) => {
                        const userObj = users.find((u) => u.id === id);
                        const username = userObj?.username || String(id);
                        const initial = username.slice(0, 1).toUpperCase();
                        return (
                          <div
                            key={id}
                            className="flex flex-col gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] p-3 transition hover:border-[var(--accent)]/40"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[11px] font-semibold text-[var(--accent)]">
                                  {initial}
                                </span>
                                <span
                                  className="truncate text-xs font-medium text-[var(--text-1)]"
                                  title={username}
                                >
                                  {username}
                                </span>
                              </div>
                              <button
                                type="button"
                                aria-label={`移除成员 ${username}`}
                                onClick={() => {
                                  setValues((prev) => {
                                    const nextIds = (prev.member_ids || []).filter(
                                      (mId: number) => mId !== id,
                                    );
                                    const nextRoles = { ...(prev.member_roles || {}) };
                                    delete nextRoles[String(id)];
                                    return {
                                      ...prev,
                                      member_ids: nextIds,
                                      member_roles: nextRoles,
                                    };
                                  });
                                }}
                                className="rounded p-1 text-[var(--text-3)] transition-colors hover:text-danger"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                            <FieldWrap label="项目角色">
                              <SimpleSelect
                                value={values.member_roles?.[String(id)] ?? "operator"}
                                onValueChange={(role) =>
                                  setValues((prev) => ({
                                    ...prev,
                                    member_roles: {
                                      ...(prev.member_roles || {}),
                                      [String(id)]: role,
                                    },
                                  }))
                                }
                                options={memberRoles}
                              />
                            </FieldWrap>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/30 p-6 text-center text-xs text-[var(--text-3)]">
                    <Users className="size-8 text-[var(--text-3)] opacity-40" />
                    <span>尚未选择成员，可从上方下拉框选择成员并分配其角色权限</span>
                    <span className="text-[11px] opacity-75">
                      （也可在项目创建完成后随时在“项目设置 - 成员”中添加）
                    </span>
                  </div>
                )}

                {canConfigureBudget && (
                  <div className="flex flex-col gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-1)]">
                      <Layers className="size-3.5 text-[var(--accent)]" />
                      项目资源共享上限
                    </span>
                    <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                      项目额度为共享上限，个人及平台上限同时生效。留空表示不设置额外上限。
                    </p>
                    <LimitFields
                      scope="project"
                      limits={values.limits ?? {}}
                      onChange={(limits) => setValues((prev) => ({ ...prev, limits }))}
                    />
                  </div>
                )}
              </>
            )}

            {step === 3 && (
              <div className="flex flex-col gap-3">
                <dl className="wb-properties pm-review-card">
                  <div className="pm-review-row">
                    <dt className="pm-review-label">项目</dt>
                    <dd className="pm-review-value font-semibold text-[var(--text-1)]">
                      {values.name || "-"}
                    </dd>
                  </div>
                  <div className="pm-review-row">
                    <dt className="pm-review-label">负责人</dt>
                    <dd className="pm-review-value">{values.business_owner || "-"}</dd>
                  </div>
                  <div className="pm-review-row">
                    <dt className="pm-review-label">授权目标</dt>
                    <dd className="pm-review-value">
                      <span className="font-mono text-xs">{allowedList.join("、") || "未填写"}</span>
                      {allowedList.length > 0 && (
                        <span className="ml-2 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                          共 {allowedList.length} 项
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="pm-review-row">
                    <dt className="pm-review-label">排除目标</dt>
                    <dd className="pm-review-value">
                      <span className="font-mono text-xs">{deniedList.join("、") || "无"}</span>
                      {deniedList.length > 0 && (
                        <span className="ml-2 rounded bg-danger/10 px-1.5 py-0.5 text-[10.5px] font-medium text-danger">
                          排除 {deniedList.length} 项
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="pm-review-row">
                    <dt className="pm-review-label">成员</dt>
                    <dd className="pm-review-value">{(values.member_ids || []).length} 人</dd>
                  </div>
                  <div className="pm-review-row">
                    <dt className="pm-review-label">结果</dt>
                    <dd className="pm-review-value flex items-center gap-1.5 font-medium text-ok">
                      <ShieldCheck className="size-4 shrink-0 text-ok" />
                      确认后启用项目；不会启动检测任务。
                    </dd>
                  </div>
                </dl>

                <div className="flex items-start gap-2.5 rounded-md border border-[var(--border)] bg-[var(--hover)] p-3 text-xs text-[var(--text-2)]">
                  <Info className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
                  <div className="flex flex-col gap-1">
                    <span className="font-semibold text-[var(--text-1)]">项目启用说明</span>
                    <span className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                      创建确认后，项目将立即进入可用状态。团队成员可进入该项目开展测试，所有活动均受上述授权边界严格约束。
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
