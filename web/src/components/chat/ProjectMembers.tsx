import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "../../api/client";
import { apiErrorMessage } from "../../api/errors";
import type { WorkAction } from "../../api/chat";
import { ActionPreview } from "./WorkPrimitives";
import { Table, THead, TBody, TH, TD, TR, Button, Modal, SimpleSelect, Spinner, toast } from "../../ui";
import { isProjectAccessError, memberRoles, useDiscardChanges, useProjectOperation } from "./projectUi";

type Member = { user_id: number; username: string; role: string };
export default function ProjectMembers({ projectId, actorId, canAssignManager, canEdit = true, canRemove = true }: {
  projectId: number; actorId: number; canAssignManager: boolean; canEdit?: boolean; canRemove?: boolean;
}) {
  const result = useQuery({ queryKey: ["projects", actorId, projectId, "members"], queryFn: async () => (await api.get<Member[]>(`/api/copilot/projects/${projectId}/members`)).data, refetchInterval: 15000 });
  const [role, setRole] = useState("operator");
  const [username, setUsername] = useState("");
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<Member>();
  const [action, setAction] = useState<WorkAction>();
  const [busy, setBusy] = useState(false);
  const operation = useProjectOperation();
  const close = useDiscardChanges(editing && (selected ? selected.role !== role : !!username || role !== "operator"), busy, () => setEditing(false));
  const prepare = async (name: string, args: Record<string, unknown>) => {
    if (busy) return; setBusy(true);
    try { setAction(await operation(name, { project_id: projectId, ...args })); }
    catch (error) { toast.error(apiErrorMessage(error, "成员授权准备失败")); }
    finally { setBusy(false); }
  };
  const members = isProjectAccessError(result.error) ? [] : result.data || [];
  const options = memberRoles.filter((item) => canAssignManager || item.value !== "manager");
  return <section className="flex min-w-0 flex-col gap-4"><div className="pm-panel-heading"><h2>项目成员</h2>{canEdit && <Button onClick={() => { setUsername(""); setRole("operator"); setSelected(undefined); setEditing(true); }}>添加成员</Button>}</div><p className="wb-view-description">成员共享项目业务成果；个人会话和附件保持私有。只读成员可以查看，执行成员可以开展工作，管理者可以管理成员。</p>
    {result.error && <p className="wb-notice is-error" role="alert">{apiErrorMessage(result.error, "成员读取失败")}<Button onClick={() => void result.refetch()}>重试</Button></p>}
    {result.isPending ? <div className="wb-loading"><Spinner /></div> : <Table className="overflow-x-auto" footer={!members.length && !result.error ? <p className="px-3.5 py-8 text-center text-xs text-ink-3">尚未分配成员。管理员范围授权在账号管理中单独配置。</p> : undefined}><THead><TR><TH>成员账号</TH><TH>项目角色</TH><TH>操作</TH></TR></THead><TBody>{members.map((member) => <TR key={member.user_id}><TD>{member.username}</TD><TD>{memberRoles.find((item) => item.value === member.role)?.label || member.role}</TD><TD><div className="wb-actions">{canEdit && (canAssignManager || member.role !== "manager") && <Button disabled={busy} onClick={() => { setSelected(member); setUsername(""); setRole(member.role); setEditing(true); }}>调整角色</Button>}{canRemove && (canAssignManager || member.role !== "manager") && <Button disabled={busy} onClick={() => void prepare("project_member_remove", { user_id: member.user_id })}>撤销授权</Button>}</div></TD></TR>)}</TBody></Table>}
    <Modal open={editing} onOpenChange={() => void close()} title={selected ? `调整 ${selected.username} 的角色` : "添加项目成员"} footer={<Button variant="primary" disabled={busy || !selected && !username.trim()} onClick={async () => {
      if (busy) return;
      if (selected) { await prepare("project_member_set", { user_id: selected.user_id, role }); return; }
      setBusy(true);
      try { const { data } = await api.get<{ id: number }>(`/api/copilot/projects/${projectId}/directory`, { params: { username: username.trim() } }); setAction(await operation("project_member_set", { project_id: projectId, user_id: data.id, role })); }
      catch (error) { toast.error(apiErrorMessage(error, "员工授权准备失败")); } finally { setBusy(false); }
    }}>{busy ? "正在检查…" : "预览成员授权"}</Button>}>
      <div className="flex flex-col gap-4">{!selected && <label>成员账号<input aria-label="成员账号" className="mt-2 w-full rounded-sm border border-line bg-elevated p-2 text-sm" placeholder="输入员工账号" value={username} onChange={(event) => setUsername(event.target.value)} /></label>}<label>项目角色<SimpleSelect ariaLabel="成员项目角色" value={role} onValueChange={setRole} options={options} /></label></div>
    </Modal>
    <Modal open={!!action} onOpenChange={() => { if (!busy) setAction(undefined); }} footer={null} title="确认成员授权" size="lg">{action && <ActionPreview action={action} onBusyChange={setBusy} onDone={(completed) => { operation.reset(); setAction(undefined); if (completed.status === "COMPLETED") { setEditing(false); setUsername(""); void result.refetch(); } }} />}</Modal>
  </section>;
}
