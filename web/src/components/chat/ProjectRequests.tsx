import { HeaderControls } from "../../ui/HeaderControls";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { listProjectRequests, type WorkAction, type WorkBootstrap, type WorkRequest } from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import { useProjectNavigation } from "../../utils/projectNavigation";
import { Button, Modal, SimpleSelect, Spinner, Textarea, toast } from "../../ui";
import { RequestDecisionDialog, RequestDialog } from "./ProjectForms";
import { ActionPreview } from "./WorkPrimitives";
import { dateTime, ProjectStatus, isProjectAccessError, projectPermissions, useDiscardChanges, useProjectOperation } from "./projectUi";

export default function ProjectRequests({ bootstrap, projectId, approvalOnly = false, onRefresh, onWork }: {
  bootstrap: WorkBootstrap; projectId?: number; approvalOnly?: boolean; onRefresh: () => void; onWork: (id: number, goal?: string) => void;
}) {
  const [params, setParams] = useSearchParams();
  const { choose } = useProjectNavigation();
  const filter = params.get("request_status") || (approvalOnly ? "PENDING" : "ALL");
  const result = useQuery({ queryKey: ["projects", bootstrap.user.id, "requests", projectId ?? "all"], queryFn: () => listProjectRequests(projectId), refetchInterval: 15000 });
  const [request, setRequest] = useState(false);
  const [deciding, setDeciding] = useState<WorkRequest>();
  const [rejecting, setRejecting] = useState<WorkRequest>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<WorkAction>();
  const operation = useProjectOperation();
  const permissions = projectPermissions(bootstrap);
  const closeReject = useDiscardChanges(!!rejecting && !!reason, busy, () => setRejecting(undefined));
  const records = (isProjectAccessError(result.error) ? [] : result.data || []).filter((item) => approvalOnly ? item.can_decide : projectId !== undefined || item.requester_id === bootstrap.user.id);
  const visible = records.filter((item) => filter === "ALL" || item.status === filter);
  const done = () => onRefresh();
  return <section className="flex min-w-0 flex-col gap-4" aria-label={projectId ? "项目申请" : approvalOnly ? "申请审批" : "我的申请"}>
    <div className="pm-panel-heading"><div><h2>{projectId ? "项目申请" : approvalOnly ? "申请审批" : "我的申请"}</h2><p className="wb-view-description">{approvalOnly ? "核定业务需求与目标范围后批准；审批本身不启动检测。" : "查看申请进度，批准后继续原需求。"}</p></div>{permissions.request && <Button onClick={() => setRequest(true)}>{projectId ? "申请增加范围" : "申请项目或范围"}</Button>}</div>
    <HeaderControls><div className="pm-list-tools"><SimpleSelect ariaLabel="筛选申请状态" triggerClassName="w-40" value={filter} onValueChange={(value) => setParams((previous) => { const next = new URLSearchParams(previous); next.set("request_status", value); return next; })} options={[{ value: "ALL", label: "全部记录" }, { value: "PENDING", label: "待审批" }, { value: "APPROVED", label: "已批准" }, { value: "REJECTED", label: "已拒绝" }]} /><span className="wb-muted">{records.filter((item) => item.status === "PENDING").length} 条待审批 · 共 {records.length} 条</span><Button variant="ghost" size="sm" disabled={result.isFetching} onClick={() => void result.refetch()}>刷新申请</Button></div></HeaderControls>
    {result.error && <p className="wb-notice is-error" role="alert">{apiErrorMessage(result.error, "申请读取失败")}<Button onClick={() => void result.refetch()}>重试</Button></p>}
    {result.isPending ? <div className="wb-loading" role="status"><Spinner />正在读取申请…</div> : !visible.length && !result.error && <div className="wb-empty-state"><h3>暂无匹配的申请</h3><p>新的申请与审批进度会显示在这里。</p></div>}
    {visible.map((item) => <article className="rounded-md border border-line bg-surface p-3.5 shadow-card" key={item.id}><div className="pm-panel-heading"><h3>{item.title}</h3><ProjectStatus value={item.status} label={{ PENDING: "待审批", APPROVED: "已批准", REJECTED: "已拒绝" }[item.status]} /></div><p>{item.reason}</p><p className="wb-muted">{item.kind === "SCOPE" ? "增加目标范围" : item.kind === "QUOTA" ? "额度调整申请" : "新业务项目"}{item.requester_username ? ` · 申请人：${item.requester_username}` : ""} · {dateTime(item.created_at)}{item.kind === "PROJECT" ? ` · 业务负责人：${item.payload.approved_details?.business_owner || item.payload.business_owner || item.requester_username || "待补充"}` : ""}</p>{item.kind === "QUOTA" ? <div className="wb-target-list">{item.payload.requested_limits?.daily_tokens != null && <code>每日 {item.payload.requested_limits.daily_tokens.toLocaleString()} Tokens</code>}{item.payload.requested_limits?.max_concurrent_runs != null && <code>并发 {item.payload.requested_limits.max_concurrent_runs}</code>}{item.payload.requested_limits?.max_runtime_seconds != null && <code>时长 {item.payload.requested_limits.max_runtime_seconds}s</code>}</div> : <div className="wb-target-list">{(item.payload.approved_targets || item.payload.targets).map((target) => <code key={target}>{target}</code>)}{!item.payload.targets.length && item.status === "PENDING" && <span>待管理员核定目标范围</span>}</div>}{item.decision_reason && <p>处理说明：{item.decision_reason}</p>}<div className="wb-actions">{permissions.decide && item.can_decide && item.status === "PENDING" && <><Button onClick={() => setDeciding(item)}>{item.kind === "QUOTA" ? "审核并批准额度" : "审核并核定范围"}</Button><Button onClick={() => { setRejecting(item); setReason(""); }}>拒绝申请</Button></>}{item.status === "APPROVED" && item.project_id && item.requester_id === bootstrap.user.id && <Button variant="primary" onClick={() => onWork(item.project_id!, item.reason)}>继续本次需求 →</Button>}</div></article>)}
    <RequestDialog projectId={projectId} open={request} bootstrap={bootstrap} onClose={() => setRequest(false)} onSubmitted={done} />
    <RequestDecisionDialog request={deciding} onClose={() => setDeciding(undefined)} onDone={(approvedProjectId) => {
      done();
      if (approvedProjectId !== undefined) choose(approvedProjectId);
    }} />
    <Modal title="拒绝申请" open={!!rejecting} onOpenChange={() => void closeReject()} size="sm" footer={<><Button disabled={busy} onClick={() => void closeReject()}>取消</Button><Button variant="primary" disabled={busy} onClick={async () => {
      if (!rejecting || busy) return; setBusy(true);
      try { setAction(await operation("request_decide", { request_id: rejecting.id, approve: false, reason })); setRejecting(undefined); }
      catch (error) { toast.error(apiErrorMessage(error, "审批未完成")); } finally { setBusy(false); }
    }}>{busy ? "正在准备…" : "预览拒绝结果"}</Button></>}><Textarea aria-label="拒绝说明" placeholder="向申请人说明原因与下一步" value={reason} onChange={(event) => setReason(event.target.value)} /></Modal>
    <Modal title="审批结果确认" open={!!action} onOpenChange={() => { if (!busy) setAction(undefined); }} footer={null}>{action && <ActionPreview action={action} onBusyChange={setBusy} onDone={(completed) => { operation.reset(); setAction(undefined); if (completed.status === "COMPLETED") done(); }} />}</Modal>
  </section>;
}
