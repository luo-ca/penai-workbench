import { useEffect, useState } from "react";
import {
  FileText,
  Layers,
  Loader2,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import api from "../../api/client";
import {
  updateProject,
  type ProjectUpdatePayload,
  type WorkProject,
} from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import {
  Button,
  DateTimeInput,
  ErrorState,
  Input,
  Modal,
  SimpleSelect,
  Textarea,
  toast,
} from "../../ui";
import { MultiSelect } from "../../ui/MultiSelect";
import { useDiscardChanges } from "./projectUi";
import { LimitFields, type LimitsValue } from "./AccessFields";
import {
  FieldWrap,
  ScopeFields,
  isoDate,
  localDate,
  targetLines,
} from "./ProjectForms";
import { memberRoles } from "./projectUi";

interface SystemUser {
  id: number;
  username: string;
}

interface ScopePolicyRule {
  kind?: string;
  value?: string;
  ports?: number[];
}

interface ScopePolicyItem {
  id: number;
  version: number;
  rules?: {
    allowed?: ScopePolicyRule[];
    denied?: ScopePolicyRule[];
  };
}

interface ProjectMemberItem {
  user_id: number;
  username: string;
  role: string;
}

interface BudgetPolicyItem {
  id: number;
  max_tokens_per_day?: number | null;
  max_concurrent_runs?: number | null;
  max_runtime_seconds?: number | null;
}

function rulesToTargetText(rules?: ScopePolicyRule[]): string {
  if (!rules || !Array.isArray(rules)) return "";
  return rules
    .map((r) => {
      let line = "";
      if (r.kind === "WILDCARD") {
        line = "*";
      } else if (r.kind === "DOMAIN_EXACT") {
        line = `=${r.value}`;
      } else {
        line = r.value || "";
      }
      if (r.ports && r.ports.length > 0) {
        line += ` | ${r.ports.join(",")}`;
      }
      return line;
    })
    .filter(Boolean)
    .join("\n");
}

type TabKey = "business" | "scope" | "members" | "budget";

export default function ProjectEditDialog({
  project,
  open,
  onClose,
  onUpdated,
}: {
  project?: WorkProject;
  open: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>("business");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadEpoch, setReloadEpoch] = useState(0);
  const [initialSnapshot, setInitialSnapshot] = useState("");

  // 1. 业务信息
  const [name, setName] = useState("");
  const [businessOwner, setBusinessOwner] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [startsAt, setStartsAt] = useState<string | undefined>();
  const [endsAt, setEndsAt] = useState<string | undefined>();

  // 2. 授权目标
  const [targets, setTargets] = useState("");
  const [deniedTargets, setDeniedTargets] = useState("");

  // 3. 成员与角色
  const [allUsers, setAllUsers] = useState<SystemUser[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<number[]>([]);
  const [rolesMap, setRolesMap] = useState<Record<string, string>>({});
  const [lookupUsername, setLookupUsername] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);

  // 4. 资源额度
  const [limits, setLimits] = useState<LimitsValue>({});

  // 错误信息
  const [errors, setErrors] = useState<Record<string, string>>({});

  // 打开对话框时初始化表单并拉取详细信息
  useEffect(() => {
    if (!open || !project) return;

    setActiveTab("business");
    setErrors({});
    setName(project.name || "");
    setBusinessOwner(project.business_owner || "");
    setDescription(project.description || "");
    setStatus(project.status || "ACTIVE");
    setStartsAt(localDate(project.starts_at));
    setEndsAt(localDate(project.ends_at));

    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    const fetchData = async () => {
      try {
        const [scopeRes, membersRes, budgetRes] = await Promise.all([
          api.get<ScopePolicyItem[]>(`/api/projects/${project.id}/scope-policies`, { signal: controller.signal }),
          api.get<ProjectMemberItem[]>(`/api/copilot/projects/${project.id}/members`, { signal: controller.signal }),
          api.get<BudgetPolicyItem[]>(`/api/projects/${project.id}/budget-policies`, { signal: controller.signal }),
        ]);

        if (cancelled) return;

        // 还原 Scope 规则
        const policies = scopeRes.data || [];
        let nextTargets = "";
        let nextDenied = "";
        if (policies.length > 0) {
          const latest = policies[0];
          nextTargets = rulesToTargetText(latest.rules?.allowed);
          nextDenied = rulesToTargetText(latest.rules?.denied);
        }
        setTargets(nextTargets);
        setDeniedTargets(nextDenied);

        // 还原成员列表
        const members = membersRes.data || [];
        setAllUsers(members.map((m) => ({ id: m.user_id, username: m.username })));
        const memberIds = members.map((m) => m.user_id);
        const roles: Record<string, string> = {};
        members.forEach((m) => {
          roles[String(m.user_id)] = m.role || "operator";
        });
        setSelectedMembers(memberIds);
        setRolesMap(roles);

        // 还原资源额度
        const budgets = budgetRes.data || [];
        let nextLimits: LimitsValue = {};
        if (budgets.length > 0) {
          const latestBudget = budgets[0];
          nextLimits = {
            daily_tokens: latestBudget.max_tokens_per_day ?? null,
            max_concurrent_runs: latestBudget.max_concurrent_runs ?? null,
            max_runtime_seconds: latestBudget.max_runtime_seconds ?? null,
          };
        }
        setLimits(nextLimits);

        setInitialSnapshot(
          JSON.stringify({
            name: project.name || "",
            businessOwner: project.business_owner || "",
            description: project.description || "",
            status: project.status || "ACTIVE",
            startsAt: localDate(project.starts_at),
            endsAt: localDate(project.ends_at),
            targets: nextTargets,
            deniedTargets: nextDenied,
            selectedMembers: memberIds,
            rolesMap: roles,
            limits: nextLimits,
          }),
        );
      } catch (e) {
        if (cancelled || controller.signal.aborted) return;
        setLoadError(apiErrorMessage(e, "加载项目配置失败，为防止数据覆盖已禁止保存"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchData();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, project, reloadEpoch]);

  const currentSnapshot = JSON.stringify({
    name,
    businessOwner,
    description,
    status,
    startsAt,
    endsAt,
    targets,
    deniedTargets,
    selectedMembers,
    rolesMap,
    limits,
  });
  const isDirty = open && !loading && !loadError && initialSnapshot !== "" && currentSnapshot !== initialSnapshot;
  const requestClose = useDiscardChanges(isDirty, saving, onClose);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!project || saving || loading || loadError) return;

    const newErrors: Record<string, string> = {};
    if (!name.trim()) newErrors.name = "项目名称不能为空";
    if (!description.trim()) newErrors.description = "业务用途不能为空";
    if (!businessOwner.trim()) newErrors.businessOwner = "业务负责人不能为空";
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      newErrors.endsAt = "授权结束时间必须晚于开始时间";
    }

    const allowedList = targetLines(targets);
    const deniedList = targetLines(deniedTargets);

    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) {
      setActiveTab("business");
      return;
    }

    setSaving(true);
    try {
      const payload: ProjectUpdatePayload = {
        name: name.trim(),
        description: description.trim(),
        business_owner: businessOwner.trim(),
        starts_at: isoDate(startsAt),
        ends_at: isoDate(endsAt),
        status,
        scope: {
          allowed: allowedList,
          denied: deniedList,
        },
        members: selectedMembers.map((uid) => ({
          user_id: uid,
          role: rolesMap[String(uid)] || "operator",
        })),
        budget: {
          daily_tokens: limits.daily_tokens ? Number(limits.daily_tokens) : null,
          max_concurrent_runs: limits.max_concurrent_runs ? Number(limits.max_concurrent_runs) : null,
          max_runtime_seconds: limits.max_runtime_seconds ? Number(limits.max_runtime_seconds) : null,
        },
      };

      await updateProject(project.id, payload);
      toast.success("项目详细信息已更新");
      onUpdated();
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "更新项目失败"));
    } finally {
      setSaving(false);
    }
  };

  const allowedCount = targetLines(targets).length;
  const deniedCount = targetLines(deniedTargets).length;

  return (
    <Modal
      open={open}
      onOpenChange={(val) => {
        if (!val) void requestClose();
      }}
      title="编辑业务项目"
      size="lg"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="text-xs text-[var(--text-3)]">
            {loading
              ? "正在同步项目详细配置…"
              : loadError
                ? "配置加载异常，请重试后再保存"
                : "修改后将同步更新授权范围与成员配额"}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" disabled={saving} onClick={() => void requestClose()} type="button">
              取消
            </Button>
            <Button variant="primary" disabled={saving || loading || Boolean(loadError)} onClick={handleSubmit} type="button">
              {saving ? "保存中…" : "保存更改"}
            </Button>
          </div>
        </div>
      }
    >
      {loadError ? (
        <ErrorState
          title="项目配置加载失败"
          error={loadError}
          onRetry={() => setReloadEpoch((prev) => prev + 1)}
        />
      ) : (
      <div className="flex flex-col gap-4 text-left">
        {/* 顶部选项卡导航 */}
        <div className="flex items-center gap-2 border-b border-line pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("business")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors border ${
              activeTab === "business"
                ? "bg-accent text-on-accent border-accent shadow-xs"
                : "bg-surface border-line text-ink-2 hover:bg-hover hover:text-ink"
            }`}
          >
            <FileText className="size-3.5" />
            业务信息
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("scope")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors border ${
              activeTab === "scope"
                ? "bg-accent text-on-accent border-accent shadow-xs"
                : "bg-surface border-line text-ink-2 hover:bg-hover hover:text-ink"
            }`}
          >
            <Shield className="size-3.5" />
            授权目标
            {allowedCount > 0 && (
              <span
                className={`ml-1 rounded-full px-1.5 py-0.2 text-[10.5px] font-mono font-medium ${
                  activeTab === "scope"
                    ? "bg-on-accent/20 text-on-accent"
                    : "bg-elevated border border-line text-ink-2"
                }`}
              >
                {allowedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("members")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors border ${
              activeTab === "members"
                ? "bg-accent text-on-accent border-accent shadow-xs"
                : "bg-surface border-line text-ink-2 hover:bg-hover hover:text-ink"
            }`}
          >
            <Users className="size-3.5" />
            成员与权限
            {selectedMembers.length > 0 && (
              <span
                className={`ml-1 rounded-full px-1.5 py-0.2 text-[10.5px] font-mono font-medium ${
                  activeTab === "members"
                    ? "bg-on-accent/20 text-on-accent"
                    : "bg-elevated border border-line text-ink-2"
                }`}
              >
                {selectedMembers.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("budget")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors border ${
              activeTab === "budget"
                ? "bg-accent text-on-accent border-accent shadow-xs"
                : "bg-surface border-line text-ink-2 hover:bg-hover hover:text-ink"
            }`}
          >
            <Layers className="size-3.5" />
            资源额度
          </button>
        </div>

        {/* 加载指示器 */}
        {loading && (
          <div className="flex items-center justify-center gap-2 py-4 text-xs text-[var(--text-3)] bg-[var(--bg-elevated)]/50 rounded-lg">
            <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
            <span>正在加载项目详细配置（授权范围、成员权限、共享配额）…</span>
          </div>
        )}

        {/* 选项卡内容区 */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Tab 1: 业务信息 */}
          {activeTab === "business" && (
            <div className="flex flex-col gap-3.5 animate-fadeIn">
              <label className="flex flex-col gap-1.5">
                <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-2)]">
                  项目名称<span className="text-danger font-semibold">*</span>
                </span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：统一身份认证平台 (SSO)"
                  maxLength={200}
                  invalid={!!errors.name}
                />
                {errors.name && <span className="text-[11.5px] text-danger">{errors.name}</span>}
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-2)]">
                  业务负责人<span className="text-danger font-semibold">*</span>
                </span>
                <Input
                  value={businessOwner}
                  onChange={(e) => setBusinessOwner(e.target.value)}
                  placeholder="负责该系统安全授权与沟通对接的人员"
                  maxLength={200}
                  invalid={!!errors.businessOwner}
                />
                {errors.businessOwner && <span className="text-[11.5px] text-danger">{errors.businessOwner}</span>}
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-2)]">
                  业务用途<span className="text-danger font-semibold">*</span>
                </span>
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="描述业务系统边界与验证目标"
                  maxLength={5000}
                  invalid={!!errors.description}
                />
                {errors.description && <span className="text-[11.5px] text-danger">{errors.description}</span>}
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[var(--text-2)]">项目状态</span>
                <SimpleSelect
                  value={status}
                  onValueChange={setStatus}
                  options={[
                    { value: "DRAFT", label: "草稿 (DRAFT)" },
                    { value: "ACTIVE", label: "已启用 (ACTIVE)" },
                    { value: "CLOSED", label: "已关闭 (CLOSED)" },
                    { value: "ARCHIVED", label: "已归档 (ARCHIVED)" },
                    { value: "DISABLED", label: "已停用 (DISABLED)" },
                  ]}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--text-2)]">授权开始时间</span>
                  <DateTimeInput
                    value={startsAt ?? ""}
                    onValueChange={(v) => setStartsAt(v || undefined)}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--text-2)]">授权结束时间</span>
                  <DateTimeInput
                    value={endsAt ?? ""}
                    onValueChange={(v) => setEndsAt(v || undefined)}
                    invalid={!!errors.endsAt}
                  />
                  {errors.endsAt && <span className="text-[11.5px] text-danger">{errors.endsAt}</span>}
                </label>
              </div>
            </div>
          )}

          {/* Tab 2: 授权目标 */}
          {activeTab === "scope" && (
            <div className="flex flex-col gap-3.5 animate-fadeIn">
              <ScopeFields
                value={targets}
                onChange={setTargets}
                error={errors.targets}
              />

              <FieldWrap
                label="排除目标 (可选)"
                badge={
                  deniedCount > 0 ? (
                    <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-mono font-medium text-danger">
                      已排除 {deniedCount} 项
                    </span>
                  ) : undefined
                }
                extra="排除目标具有最高准入拦截优先级，命中排除项的探测请求将被严格阻断。"
              >
                <Textarea
                  className="font-mono text-xs leading-relaxed"
                  rows={2}
                  placeholder="每行一个明确排除的目标（例如：admin.example.com 或 192.168.1.1）"
                  value={deniedTargets}
                  onChange={(e) => setDeniedTargets(e.target.value)}
                />
              </FieldWrap>
            </div>
          )}

          {/* Tab 3: 成员与权限 */}
          {activeTab === "members" && (
            <div className="flex flex-col gap-3.5 animate-fadeIn">
              <FieldWrap label="按账号添加项目成员" extra="通过项目目录检索并加入授权成员">
                <div className="flex items-center gap-2">
                  <Input
                    value={lookupUsername}
                    onChange={(e) => setLookupUsername(e.target.value)}
                    placeholder="输入员工账号"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={lookupBusy || !lookupUsername.trim() || !project}
                    onClick={async () => {
                      if (!project || !lookupUsername.trim()) return;
                      setLookupBusy(true);
                      try {
                        const { data } = await api.get<{ id: number; username: string }>(
                          `/api/copilot/projects/${project.id}/directory`,
                          { params: { username: lookupUsername.trim() } },
                        );
                        setAllUsers((prev) =>
                          prev.some((u) => u.id === data.id) ? prev : [...prev, data],
                        );
                        setSelectedMembers((prev) =>
                          prev.includes(data.id) ? prev : [...prev, data.id],
                        );
                        setRolesMap((prev) => ({
                          ...prev,
                          [String(data.id)]: prev[String(data.id)] || "operator",
                        }));
                        setLookupUsername("");
                      } catch (err) {
                        toast.error(apiErrorMessage(err, "未找到可添加的成员账号"));
                      } finally {
                        setLookupBusy(false);
                      }
                    }}
                  >
                    {lookupBusy ? "检索中…" : "添加"}
                  </Button>
                </div>
              </FieldWrap>
              <FieldWrap label="项目获授权成员" extra="获授权成员将可以在其工作台中查看该项目并执行对应权限范围的工作">
                <MultiSelect
                  ariaLabel="项目成员"
                  value={selectedMembers.map(String)}
                  onChange={(ids: string[]) => {
                    const numIds = ids.map(Number);
                    setSelectedMembers(numIds);
                    setRolesMap((prev) => {
                      const next = { ...prev };
                      numIds.forEach((id) => {
                        if (!next[String(id)]) next[String(id)] = "operator";
                      });
                      return next;
                    });
                  }}
                  options={allUsers.map((u) => ({ value: String(u.id), label: u.username }))}
                  placeholder="从员工列表中选择获授权成员"
                />
              </FieldWrap>

              {selectedMembers.length > 0 ? (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-1)] flex items-center gap-1.5">
                      <Users className="size-3.5 text-[var(--accent)]" />
                      成员角色权限配置 ({selectedMembers.length} 人)
                    </span>
                    {selectedMembers.length > 1 && (
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="text-[var(--text-3)]">快捷设置:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, string> = {};
                            selectedMembers.forEach((id) => (next[String(id)] = "operator"));
                            setRolesMap((prev) => ({ ...prev, ...next }));
                          }}
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          全设为执行员
                        </button>
                        <span className="text-[var(--border)]">|</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, string> = {};
                            selectedMembers.forEach((id) => (next[String(id)] = "viewer"));
                            setRolesMap((prev) => ({ ...prev, ...next }));
                          }}
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          全设为查看者
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedMembers.map((id) => {
                      const userObj = allUsers.find((u) => u.id === id);
                      const username = userObj?.username || String(id);
                      const initial = username.slice(0, 1).toUpperCase();
                      return (
                        <div
                          key={id}
                          className="rounded-md border border-[var(--border)] bg-[var(--bg-surface)] p-3 flex flex-col gap-2 transition hover:border-[var(--accent)]/40"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[11px] font-semibold text-[var(--accent)]">
                                {initial}
                              </span>
                              <span className="truncate text-xs font-medium text-[var(--text-1)]" title={username}>
                                {username}
                              </span>
                            </div>
                            <button
                              type="button"
                              aria-label={`移除成员 ${username}`}
                              onClick={() => {
                                setSelectedMembers((prev) => prev.filter((mId) => mId !== id));
                                setRolesMap((prev) => {
                                  const next = { ...prev };
                                  delete next[String(id)];
                                  return next;
                                });
                              }}
                              className="text-[var(--text-3)] hover:text-danger p-1 rounded transition-colors"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                          <FieldWrap label="成员角色">
                            <SimpleSelect
                              value={rolesMap[String(id)] ?? "operator"}
                              onValueChange={(role) =>
                                setRolesMap((prev) => ({ ...prev, [String(id)]: role }))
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
                <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-3)] flex flex-col items-center justify-center gap-2 bg-[var(--bg-elevated)]/30">
                  <Users className="size-8 text-[var(--text-3)] opacity-40" />
                  <span>尚未选择获授权成员，可从上方下拉框搜索并添加成员</span>
                </div>
              )}
            </div>
          )}

          {/* Tab 4: 资源额度 */}
          {activeTab === "budget" && (
            <div className="flex flex-col gap-3.5 animate-fadeIn">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5 flex flex-col gap-2.5">
                <span className="text-xs font-semibold text-[var(--text-1)] flex items-center gap-1.5">
                  <Layers className="size-3.5 text-[var(--accent)]" />
                  项目资源共享上限
                </span>
                <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  项目额度为团队共享上限，个人及平台上限同时生效。留空表示不设置额外单独限制。
                </p>
                <LimitFields
                  scope="project"
                  limits={limits}
                  onChange={setLimits}
                />
              </div>
            </div>
          )}
        </form>
      </div>
      )}
    </Modal>
  );
}
