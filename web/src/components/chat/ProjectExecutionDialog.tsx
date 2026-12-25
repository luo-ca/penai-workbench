import { useRef, useState } from "react";
import { useDiscardChanges, useRequestIdentity } from "./projectUi";
import { cn } from "../../ui/cn";
import { Button, Modal, MultiSelect, Textarea, toast } from "../../ui";
import { apiErrorMessage } from "../../api/errors";
import { createWork, reviseWork, type ProjectMaterial, type WorkProject, type WorkSnapshot, type WorkSpec } from "../../api/chat";

const inputCls = "w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-[13px] text-[var(--text-1)] outline-none transition placeholder:text-[var(--text-3)] focus:border-[var(--accent)]";

function ModeOptions({ value, onChange, disabled, options }: { value: string; onChange: (v: string) => void; disabled?: boolean; options: Array<{ value: string; label: string }> }) {
  return <div className="wb-mode-options">
    {options.map((option) => (
      <Button
        key={option.value}
        variant="ghost"
        type="button"
        disabled={disabled}
        aria-pressed={value === option.value}
        onClick={() => onChange(option.value)}
        className={cn(
          "flex-1 cursor-pointer border border-r-0 border-[var(--border)] px-2 py-2 text-center text-xs transition-colors first:rounded-l-md last:rounded-r-md last:border-r-1 disabled:cursor-not-allowed disabled:opacity-45",
          value === option.value ? "bg-accent-soft font-medium text-accent" : "text-ink-2 hover:text-ink",
        )}
      >
        {option.label}
      </Button>
    ))}
  </div>;
}

export default function ProjectExecutionDialog({ project, work, materials = [], onClose, onStarted }: {
  project: WorkProject; work?: WorkSnapshot; materials?: ProjectMaterial[]; onClose: () => void; onStarted: (work: WorkSnapshot) => void;
}) {
  const [values, setValues] = useState<Record<string, any>>(() => work ? {
    ...work.spec, ...work.spec.limits, targets: work.spec.targets.join("\n"), acceptance: work.spec.acceptance.join("\n"),
    interval_minutes: work.spec.cadence.interval_seconds ? work.spec.cadence.interval_seconds / 60 : undefined,
    objective_target_state: work.spec.objective_contract?.target_state ?? "",
    objective_acceptance_evidence: (work.spec.objective_contract?.acceptance_evidence || []).join("\n"),
    objective_target_asset: work.spec.objective_contract?.target_asset ?? "",
    internal_pentest: Boolean(work.spec.internal_pentest),
    internal_scope_cidrs: (work.spec.internal_scope_cidrs || []).join("\n"),
  } : { internal_pentest: false, internal_scope_cidrs: "" });
  const [kind, setKind] = useState<WorkSpec["kind"]>(work?.spec.kind || "PENTEST");
  const [stopAtControl, setStopAtControl] = useState<boolean>(Boolean(work?.spec.stop_at_control));
  const [cadence, setCadence] = useState<WorkSpec["cadence"]["mode"]>(work?.spec.cadence.mode || "ONCE");
  const [busy, setBusy] = useState(false);
  const identity = useRequestIdentity();
  const initial = useRef(JSON.stringify({ values, kind, stopAtControl, cadence }));
  const close = useDiscardChanges(JSON.stringify({ values, kind, stopAtControl, cadence }) !== initial.current, busy, onClose);
  const set = (key: string, value: unknown) => setValues((prev) => ({ ...prev, [key]: value }));
  const submit = async () => {
    if (busy) return;
    if (!String(values.name ?? "").trim()) { toast.warning("请填写工作名称"); return; }
    if (!String(values.goal ?? "").trim()) { toast.warning("请填写目标与验收要求"); return; }
    if (!String(values.targets ?? "").trim()) { toast.warning("请填写授权目标"); return; }
    setBusy(true);
    try {
      const targets = String(values.targets || "").split("\n").map((value) => value.trim()).filter(Boolean);
      const minutes = Number(values.interval_minutes || 0);
      if (cadence !== "ONCE" && (!Number.isInteger(minutes) || minutes < 10)) throw new Error("周期工作至少间隔 10 分钟");
      const numeric = (field: string) => values[field] ? Number(values[field]) : null;
      // 终态目标契约（可选）：声明后系统据此建立 Objective 并绘制端到端目标链路。
      // target_state 与至少一条验收证据必须同时提供。
      const objectiveState = String(values.objective_target_state || "").trim();
      const objectiveEvidence = String(values.objective_acceptance_evidence || "").split("\n").map((value) => value.trim()).filter(Boolean);
      const objectiveAsset = String(values.objective_target_asset || "").trim();
      let objectiveContract: WorkSpec["objective_contract"] = null;
      if (objectiveState || objectiveEvidence.length || objectiveAsset) {
        if (!objectiveState || !objectiveEvidence.length) throw new Error("声明终态目标时，终态目标状态与至少一条验收证据必须同时填写");
        objectiveContract = { target_state: objectiveState, acceptance_evidence: objectiveEvidence, ...(objectiveAsset ? { target_asset: objectiveAsset } : {}) };
      }
      const internalPentest = kind === "PENTEST" ? Boolean(values.internal_pentest) : false;
      const internalScopeCidrs = internalPentest
        ? String(values.internal_scope_cidrs || "")
            .split(/[\n,]+/)
            .map((value) => value.trim())
            .filter(Boolean)
        : [];
      for (const cidr of internalScopeCidrs) {
        const slash = cidr.indexOf("/");
        if (slash <= 0 || slash === cidr.length - 1) {
          throw new Error(`无效的内网网段 CIDR: ${cidr}`);
        }
        const addr = cidr.slice(0, slash);
        const prefix = Number(cidr.slice(slash + 1));
        if (!Number.isInteger(prefix) || prefix < 0) {
          throw new Error(`无效的 CIDR 前缀长度: ${cidr}`);
        }
        if (addr.includes(".")) {
          const octets = addr.split(".");
          if (octets.length !== 4 || octets.some((o) => !/^\d+$/.test(o) || Number(o) > 255) || prefix > 32) {
            throw new Error(`无效的 IPv4 CIDR: ${cidr}`);
          }
        } else if (addr.includes(":")) {
          if (prefix > 128) throw new Error(`无效的 IPv6 CIDR: ${cidr}`);
        } else {
          throw new Error(`无效的 CIDR 地址: ${cidr}`);
        }
      }
      const spec: WorkSpec = {
        project_id: project.id,
        name: String(values.name).trim(), kind, stop_at_control: internalPentest ? false : stopAtControl,
        targets, goal: String(values.goal).trim(),
        cadence: { mode: cadence, interval_seconds: cadence === "ONCE" ? null : minutes * 60 },
        limits: {
          daily_tokens: numeric("daily_tokens"),
          max_concurrent_runs: numeric("max_concurrent_runs"),
          max_runtime_seconds: numeric("max_runtime_seconds"),
          token_stop_loss: numeric("token_stop_loss"),
        },
        acceptance: String(values.acceptance || "").split("\n").map((value) => value.trim()).filter(Boolean),
        specialist: kind === 'PENTEST' ? values.specialist || null : work?.spec.specialist || null,
        internal_pentest: internalPentest,
        internal_scope_cidrs: internalScopeCidrs,
        attachment_ids: [],
        project_material_ids: (values.project_material_ids as number[] | undefined) || [],
        objective_contract: objectiveContract,
      };
      const result = work ? await reviseWork(work.id, spec, work.revision, identity(spec)) : await createWork(spec, identity(spec));
      if ("request_id" in result) {
        toast.info(result.status === "NEEDS_INPUT" ? `授权申请 #${result.request_id} 已处理：${result.reason || "请补充条件"}` : `已提交授权申请 #${result.request_id}；批准后自动继续原工作`);
        onClose();
      } else {
        toast.success(work ? `工作 #${result.id} 已更新为第 ${result.revision} 版` : `工作 #${result.id} 已加入队列`);
        onStarted(result); onClose();
      }
    } catch (error) { toast.error(error instanceof Error && !("response" in (error as object)) ? error.message : apiErrorMessage(error, "工作创建失败")); }
    finally { setBusy(false); }
  };
  return <Modal open onOpenChange={() => void close()} size="lg" title={`${work ? `调整工作 #${work.id}` : "新建工作"} · ${project.name}`}
    footer={<div className="flex flex-wrap items-center justify-end gap-2"><Button onClick={() => void close()} disabled={busy}>取消</Button><Button variant="primary" disabled={busy} onClick={() => void submit()}>{work ? "保存新版本" : "创建工作"}</Button></div>}>
    <div className="flex max-h-[72dvh] flex-col gap-4 overflow-y-auto pr-1">
      {work && <p className="wb-muted">保存后重新检查授权和资源。目标改变时会停止旧版本执行；业务类型和策略需在新工作中选择。</p>}
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">本次工作</span>
        <ModeOptions disabled={!!work} value={kind} onChange={(value) => setKind(value as WorkSpec["kind"])}
          options={[{ value: "PENTEST", label: "渗透测试" }, { value: "SRC", label: "SRC 漏洞挖掘" }]} />
      </label>
      {kind === 'PENTEST' && !work && <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">评估方式</span>
        <select className={inputCls} value={values.specialist || ''} onChange={event => set('specialist', event.target.value || null)}>
          <option value="">常规渗透测试</option>
          <option value="RECON">资产侦察</option>
          <option value="PENTEST">漏洞验证</option>
          <option value="CODE_AUDIT">代码审计</option>
          <option value="PWN">二进制利用</option>
          <option value="REVERSE">逆向分析</option>
        </select>
      </label>}
      {kind === 'PENTEST' && <div className="space-y-2 rounded-md border border-[var(--line)] bg-[var(--bg-muted)]/40 p-3">
        <label className="flex cursor-pointer items-start gap-2.5 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={Boolean(values.internal_pentest)}
            onChange={(event) => set('internal_pentest', event.target.checked)}
          />
          <span>
            <span className="font-medium text-[var(--text-1)]">启用内网渗透模式</span>
            <span className="mt-0.5 block text-[11px] text-[var(--text-3)]">
              开启 RFC1918/内网路由发现、隧道级联代理调度与跨资产凭证复用。
            </span>
          </span>
        </label>
        {Boolean(values.internal_pentest) && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-[var(--text-2)]">额外授权内网网段（CIDR，每行或逗号分隔，可选）</span>
            <textarea
              rows={2}
              className={inputCls}
              placeholder="例如：10.20.0.0/16&#10;172.16.10.0/24"
              value={String(values.internal_scope_cidrs || '')}
              onChange={(event) => set('internal_scope_cidrs', event.target.value)}
            />
          </label>
        )}
      </div>}
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">工作名称<span className="ml-0.5 text-danger">*</span></span><input maxLength={80} placeholder="便于在项目中识别本次工作" className={inputCls} value={values.name ?? ""} onChange={(e) => set("name", e.target.value)} /></label>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[var(--line)] bg-[var(--bg-muted)]/40 p-3 text-xs">
        <input
          type="checkbox"
          className="mt-0.5"
          disabled={!!work || Boolean(values.internal_pentest)}
          checked={Boolean(values.internal_pentest) ? false : stopAtControl}
          onChange={(event) => setStopAtControl(event.target.checked)}
        />
        <span>
          <span className="font-medium text-[var(--text-1)]">点到为止合规边界（stop_at_control）</span>
          <span className="mt-0.5 block text-[11px] text-[var(--text-3)]">
            取得控制或突破类高危实证即止，禁止后渗透、提权与内网横向；不限制 AI 自主侦察与战术节奏决策。
          </span>
        </span>
      </label>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">授权目标<span className="ml-0.5 text-danger">*</span></span><span className="text-[11.5px] leading-snug text-[var(--text-3)]">每行一个 URL、域名、IP 或 host:port；AI 编排器将自主决定侦察与派发策略。</span><Textarea rows={3} placeholder="https://service.example.com" value={values.targets ?? ""} onChange={(e) => set("targets", e.target.value)} /></label>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">目标与验收要求<span className="ml-0.5 text-danger">*</span></span><Textarea rows={3} maxLength={20000} placeholder="说明这次希望验证的风险或达成的安全目标" value={values.goal ?? ""} onChange={(e) => set("goal", e.target.value)} /></label>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">交付验收(可选,每行一条)</span><Textarea rows={2} placeholder="例如：保存可复现证据并整理修复建议" value={values.acceptance ?? ""} onChange={(e) => set("acceptance", e.target.value)} /></label>
      <details className="wb-advanced"><summary>终态目标契约(可选)</summary>
        <p>声明一个明确的终态目标与验收证据后，系统会据此建立 Objective 并绘制端到端目标链路；留空则按任务范围做广度探索，不收口终态目标。不会从上面的目标描述文本自动推断。</p>
        <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">终态目标状态</span><input maxLength={2000} className={inputCls} placeholder="例如：读取 192.168.110.50 的 /etc/hostname 内容" value={values.objective_target_state ?? ""} onChange={(e) => set("objective_target_state", e.target.value)} /></label>
        <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">验收证据(每行一条)</span><Textarea rows={2} placeholder="例如：提交验证输出及其来源动作回执" value={values.objective_acceptance_evidence ?? ""} onChange={(e) => set("objective_acceptance_evidence", e.target.value)} /></label>
        <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">目标资产定位(可选)</span><span className="text-[11.5px] leading-snug text-[var(--text-3)]">终态目标所在资产的规范标识(如内网主机 IP)；须唯一匹配本次授权资产，留空则按证据自动收敛。</span><input maxLength={255} className={inputCls} placeholder="192.168.110.50" value={values.objective_target_asset ?? ""} onChange={(e) => set("objective_target_asset", e.target.value)} /></label>
      </details>
      {!!materials.length && <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">项目共享材料</span><MultiSelect ariaLabel="项目共享材料" value={(values.project_material_ids || []).map(String)} onChange={(ids: string[]) => set("project_material_ids", ids.map(Number))} options={materials.map((item) => ({ value: String(item.id), label: item.filename }))} placeholder="明确选择本次工作使用的材料" /></label>}
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">运行周期</span>
        <ModeOptions value={cadence} onChange={(value) => setCadence(value as WorkSpec["cadence"]["mode"])} options={[{ value: "ONCE", label: "仅本次" }, { value: "CONTINUOUS", label: "持续" }, { value: "SCHEDULED", label: "定时" }]} />
      </label>
      {cadence !== "ONCE" && <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">重复间隔(分钟)<span className="ml-0.5 text-danger">*</span></span><input type="number" min={10} className={inputCls} value={values.interval_minutes ?? ""} onChange={(e) => set("interval_minutes", e.target.value)} /></label>}
      <details className="wb-advanced"><summary>本次工作资源上限(可选)</summary><p>留空继承平台、个人与项目的限制；这里的数值只能进一步收紧。</p>
        <div className="wb-form-pair"><label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">Token 上限</span><input type="number" min={1} className={inputCls} value={values.daily_tokens ?? ""} onChange={(e) => set("daily_tokens", e.target.value)} /></label><label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">单目标 Token 止损</span><input type="number" min={1000} className={inputCls} placeholder="可选，如 30000" value={values.token_stop_loss ?? ""} onChange={(e) => set("token_stop_loss", e.target.value)} /></label><label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">并发上限</span><input type="number" min={1} className={inputCls} value={values.max_concurrent_runs ?? ""} onChange={(e) => set("max_concurrent_runs", e.target.value)} /></label><label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">运行秒数</span><input type="number" min={60} className={inputCls} value={values.max_runtime_seconds ?? ""} onChange={(e) => set("max_runtime_seconds", e.target.value)} /></label></div>
      </details>
    </div>
  </Modal>;
}
