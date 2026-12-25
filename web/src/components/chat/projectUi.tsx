import { useCallback, useEffect, useRef } from "react";
import { MetricStrip, StatusPill, useOptionalConfirm } from "../../ui";
import { performOperation, type WorkBootstrap, type WorkProject } from "../../api/chat";

export const projectStates: Record<string, string> = { DRAFT: "草稿", ACTIVE: "已启用", CLOSED: "已关闭", ARCHIVED: "已归档", DISABLED: "已停用" };
export const memberRoles = [{ value: "viewer", label: "只读成员" }, { value: "operator", label: "执行成员" }, { value: "manager", label: "项目管理者" }];
export const day = (value?: string | null) => value ? new Date(value).toLocaleDateString("zh-CN") : "未限制";
export const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString("zh-CN") : "—";
export function isProjectAccessError(error: unknown) {
  return [401, 403, 404].includes((error as { response?: { status?: number } })?.response?.status || 0);
}
export function projectPermissions(bootstrap: WorkBootstrap, project?: WorkProject) {
  const supports = (name: string) => bootstrap.operations.some((operation) => operation.name === name);
  const authorize = (name: string) => !!project?.can_manage_authorization && supports(name);
  return { supports, authorize, manageMembers: project?.member_role === "manager" && supports("project_member_set"),
    create: supports("project_create"), request: supports("request_submit"),
    decide: supports("request_decide"), canLaunch: bootstrap.user.role === "admin" || !!bootstrap.user.is_default_admin || !!bootstrap.user.workbench_capabilities?.includes("work.execute"), execute: !!project?.execution_access?.allowed };
}
export function ProjectStats({ items }: { items: [string, number | string][] }) {
  return <MetricStrip className="ws-project-metrics" items={items.map(([label, value]) => ({ label, value }))} />;
}

export function ProjectStatus({ value, label }: { value: string; label?: string }) {
  return <StatusPill status={value} label={label} pulse={false} />;
}

/** Retry a payload with the same request identity; edited payloads are new requests. */
export function useRequestIdentity() {
  const pending = useRef<{ key: string; id: string }>();
  const identify = useCallback((payload: unknown) => {
    const key = JSON.stringify(payload);
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    return pending.current.id;
  }, []);
  return Object.assign(identify, { reset: () => { pending.current = undefined; } });
}
export function useProjectOperation() {
  const identity = useRequestIdentity();
  const perform = useCallback((operation: string, args: Record<string, unknown>) =>
    performOperation(operation, args, identity([operation, args])), [identity]);
  return Object.assign(perform, { reset: identity.reset });
}

export function useDiscardChanges(dirty: boolean, busy: boolean, onClose: () => void) {
  const confirm = useOptionalConfirm();
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
  return async () => {
    if (busy) return;
    if (!dirty) {
      onClose();
      return;
    }
    const ok = confirm
      ? await confirm({ title: "放弃未保存的修改？", description: "本次填写的内容尚未保存。", confirmText: "放弃修改", cancelText: "继续编辑" })
      : true;
    if (ok) onClose();
  };
}
