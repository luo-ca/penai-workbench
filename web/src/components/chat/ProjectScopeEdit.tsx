import { useEffect, useState } from "react";
import { apiErrorMessage } from "../../api/errors";
import { type ProjectDetail, type WorkAction } from "../../api/chat";
import { useDiscardChanges, useProjectOperation } from "./projectUi";
import { ActionPreview } from "./WorkPrimitives";
import { targetLines } from "./ProjectForms";
import { Button, Modal, Textarea, toast } from "../../ui";

export function ScopeEditDialog({ projectId, scope, open, onClose, onDone }: { projectId: number; scope: ProjectDetail["scope"]; open: boolean; onClose: () => void; onDone: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({ targets: "", denied_targets: "" });
  const [initial, setInitial] = useState("");
  const operation = useProjectOperation();
  const [action, setAction] = useState<WorkAction>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      operation.reset();
      setAction(undefined);
      const rules = scope?.rules;
      const lines = (key: string) => ((rules?.[key] || []) as { value?: string; kind?: string; ports?: number[] }[]).map((rule) => `${rule.kind === "DOMAIN_EXACT" ? "=" : ""}${rule.value || "*"}${rule.ports?.length ? ` | ${rule.ports.join(",")}` : ""}`).join("\n");
      const next = { targets: lines("allowed"), denied_targets: lines("denied") };
      setValues(next); setInitial(JSON.stringify(next));
    }
  }, [open, projectId]);
  const close = useDiscardChanges(open && JSON.stringify(values) !== initial, busy, onClose);
  return <Modal title="调整完整授权范围" open={open} onOpenChange={() => void close()} footer={null}>
    {action && <><ActionPreview action={action} onBusyChange={setBusy} onDone={(completed) => { operation.reset(); if (completed.status === "COMPLETED") { onDone(); onClose(); } else setAction(undefined); }} /><Button variant="ghost" className="mt-4" disabled={busy} onClick={() => setAction(undefined)}>返回编辑</Button></>}
    <div hidden={!!action}><form className="flex flex-col gap-4" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      if (!values.targets.trim()) { toast.warning("请填写允许目标"); return; }
      setBusy(true);
      try { setAction(await operation("project_scope_update", { project_id: projectId, targets: targetLines(values.targets), denied_targets: targetLines(values.denied_targets) })); }
      catch (e) { toast.error(apiErrorMessage(e, "范围调整失败")); } finally { setBusy(false); }
    }}>
      <p>将完整替换当前允许和排除目标。执行前会核对范围版本。每行一个目标，可用“目标 | 443,8443”限定端口。</p>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">允许目标<span className="ml-0.5 text-danger">*</span></span><Textarea rows={5} value={values.targets} onChange={(e) => setValues((prev) => ({ ...prev, targets: e.target.value }))} /></label>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-medium text-[var(--text-2)]">排除目标</span><Textarea rows={3} value={values.denied_targets} onChange={(e) => setValues((prev) => ({ ...prev, denied_targets: e.target.value }))} /></label>
      <Button variant="primary" type="submit" disabled={busy}>预览范围变更</Button>
    </form></div>
  </Modal>;
}
