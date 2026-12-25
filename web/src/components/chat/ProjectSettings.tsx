import { useEffect, useState } from "react";
import { apiErrorMessage } from "../../api/errors";
import type { WorkAction, WorkProject } from "../../api/chat";
import { ActionPreview } from "./WorkPrimitives";
import { BusinessFields, localDate, isoDate, validateBusiness } from "./ProjectForms";
import { LimitFields, type LimitsValue } from "./AccessFields";
import { Button, Modal, toast } from "../../ui";
import { useDiscardChanges, useProjectOperation } from "./projectUi";

export default function ProjectSettings({ project, kind, onClose, onDone }: {
  project: WorkProject; kind?: "information" | "budget"; onClose: () => void; onDone: () => void;
}) {
  const [values, setValues] = useState<Record<string, any>>({});
  const [initial, setInitial] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [action, setAction] = useState<WorkAction>();
  const [busy, setBusy] = useState(false);
  const operation = useProjectOperation();
  useEffect(() => {
    if (!kind) return;
    operation.reset();
    const next = kind === "budget" ? { ...project.budget_limits } : {
      name: project.name, description: project.description || "", business_owner: project.business_owner || "",
      starts_at: localDate(project.starts_at), ends_at: localDate(project.ends_at),
    };
    setAction(undefined); setErrors({}); setValues(next); setInitial(JSON.stringify(next));
  }, [kind, project.id]);
  const close = useDiscardChanges(!!kind && JSON.stringify(values) !== initial, busy, onClose);
  const submit = async () => {
    if (busy) return;
    const nextErrors = kind === "budget" ? {} : validateBusiness(values, project.status === "DRAFT");
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    try {
      setAction(await operation(kind === "budget" ? "project_budget_update" : "project_information_update", kind === "budget" ? {
        project_id: project.id, limits: { daily_tokens: values.daily_tokens ?? null,
          max_concurrent_runs: values.max_concurrent_runs ?? null, max_runtime_seconds: values.max_runtime_seconds ?? null },
      } : { project_id: project.id, name: values.name, description: values.description,
        business_owner: values.business_owner, starts_at: isoDate(values.starts_at), ends_at: isoDate(values.ends_at) }));
    } catch (error) { toast.error(apiErrorMessage(error, "项目配置预览失败")); }
    finally { setBusy(false); }
  };
  return <Modal open={!!kind} onOpenChange={() => void close()} title={kind === "budget" ? "项目资源额度" : "业务信息与授权有效期"}>
    {action ? <><ActionPreview action={action} onBusyChange={setBusy} onDone={(completed) => { operation.reset(); if (completed.status === "COMPLETED") { onDone(); onClose(); } else setAction(undefined); }} /><Button variant="ghost" className="mt-4" disabled={busy} onClick={() => setAction(undefined)}>返回编辑</Button></> : <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      {kind === "budget" ? <><p>所有成员在本项目内共用这些额度。留空表示不单独限制该项；个人与平台总额度同时生效。</p><LimitFields scope="project" limits={values} onChange={(limits: LimitsValue) => setValues((previous) => ({ ...previous, ...limits }))} /></> : <BusinessFields requiredOwner value={values} onChange={(next) => setValues((previous) => ({ ...previous, ...next }))} errors={errors} />}
      <Button variant="primary" disabled={busy} type="submit">{busy ? "正在检查…" : "预览变更"}</Button>
    </form>}
  </Modal>;
}
