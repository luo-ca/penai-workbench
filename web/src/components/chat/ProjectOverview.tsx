import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileText, FolderOpen, KeyRound, ShieldCheck, Boxes, History, ShieldAlert, Loader, type LucideIcon } from "lucide-react";
import type { ProjectDetail } from "../../api/chat";
import { getProjectExecutionRecords } from "../../api/projectExecutionRecords";
import { addressLabel } from "../../utils/evidencePresentation";
import { getProjectAssets } from "../../api/projectAssets";
import { apiErrorMessage } from "../../api/errors";
import { Button, EmptyState, Spinner } from "../../ui";
import { dateTime, isProjectAccessError, ProjectStatus } from "./projectUi";
import { AssetState, assetTypeLabel } from "./projectAssetUi";

import { ChangeBadge as AssetChangeBadge } from "./AssetChangeHistory";

function Kpi({ icon: Icon, label, value, hint, onClick, danger }: {
  icon: LucideIcon; label: string; value: number | string; hint?: string; onClick: () => void; danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-left transition hover:border-accent/40 hover:shadow-sm"
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${danger ? "bg-rose-500/10 text-rose-500" : "bg-accent/10 text-accent"}`}>
        <Icon className="size-4.5" />
      </span>
      <span className="min-w-0">
        <span className={`block text-[22px] font-semibold leading-none ${danger ? "text-rose-500" : "text-ink"}`}>{value}</span>
        <span className="mt-1 block truncate text-[12px] text-ink-3">{label}{hint ? ` · ${hint}` : ""}</span>
      </span>
    </button>
  );
}

export default function ProjectOverview({ detail, actorId, onNavigate, onOpenExecution }: {
  detail: ProjectDetail; actorId: number;
  onNavigate: (tab: string) => void; onOpenExecution: (id: number) => void;
}) {
  const { project } = detail;
  const inventory = useQuery({
    queryKey: ["projects", actorId, project.id, "assets", "preview"],
    queryFn: () => getProjectAssets(project.id, { page_size: 4 }), refetchInterval: 15000,
  });
  const assets = isProjectAccessError(inventory.error) ? undefined : inventory.data;
  const executionQuery = useQuery({
    queryKey: ["projects", actorId, project.id, "execution-runs", "preview"],
    queryFn: () => getProjectExecutionRecords(project.id, { page_size: 3 }), refetchInterval: 10000,
  });
  const executions = isProjectAccessError(executionQuery.error) ? undefined : executionQuery.data;
  const inProgress = executions?.status_counts.IN_PROGRESS ?? (executions ? 0 : undefined);
  const verifiedCount = detail.cases.filter((c) => String(c.proof_state || "").toUpperCase().includes("PROVEN")).length;
  const authorized = !!project.execution_access?.allowed;

  return (
    <div className="space-y-6">
      <h2 className="sr-only">项目概览</h2>

      {/* 关键指标：只留对使用者最有意义的几项 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Boxes} label="项目资产" value={assets?.summary?.total ?? "—"} hint="主机/服务" onClick={() => onNavigate("assets")} />
        <Kpi icon={History} label="执行记录" value={executions?.total ?? "—"} hint={inProgress ? `推演中 ${inProgress}` : undefined} onClick={() => onNavigate("executions")} />
        <Kpi icon={ShieldAlert} label="已验证漏洞" value={verifiedCount} hint="已证实影响" danger={verifiedCount > 0} onClick={() => onNavigate("results")} />
        <Kpi icon={ShieldCheck} label="授权状态" value={authorized ? "有效" : "受限"} onClick={() => onNavigate("scope")} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_1fr]">
        {/* 主栏 */}
        <div className="space-y-5">
          {/* 资产概况 */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">资产概况</h3>
                <p className="mt-0.5 text-xs text-ink-3">最近发现的主机，可标注新发现/有变化</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate("assets")}>全部资产 <ArrowUpRight /></Button>
            </div>
            {inventory.error && <div role="alert" className="wb-notice is-error">{apiErrorMessage(inventory.error, "项目资产读取失败")}<Button size="sm" onClick={() => void inventory.refetch()}>重试</Button></div>}
            {inventory.isPending && <div className="wb-loading" role="status"><Spinner />正在读取资产…</div>}
            {assets?.summary && assets.summary.total > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {Object.entries(assets.summary.by_type).map(([type, count]) => (
                  <span key={type} className="rounded-md bg-canvas px-2 py-0.5 text-[12px] text-ink-2">{assetTypeLabel[type] ?? type} <b className="text-ink">{count}</b></span>
                ))}
              </div>
            )}
            {assets && (assets.items.length ? (
              <ul className="divide-y divide-line/70">
                {assets.items.map((asset) => (
                  <li key={asset.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 break-all font-mono text-[13px] text-ink">
                        {asset.display_value}
                        <AssetChangeBadge change={asset.latest_change} />
                      </p>
                      <span className="text-xs text-ink-3">
                        {assetTypeLabel[asset.asset_type] ?? asset.asset_type} · {asset.service_count} 项服务 · {asset.finding_count} 条关联发现
                        {asset.discovered_by?.task_id ? ` · 发现于 执行#${asset.discovered_by.task_id}` : ""}
                      </span>
                    </div>
                    <AssetState status={asset.status} />
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="暂无项目资产" description="已登记或执行中归集的资产会在这里汇总。" dashed={false} className="py-8" />)}
          </section>

          {/* 近期执行记录 */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-3">
              <h3 className="text-[14px] font-semibold text-ink">近期执行记录</h3>
              <Button variant="ghost" size="sm" onClick={() => onNavigate("executions")}>全部执行记录 <ArrowUpRight /></Button>
            </div>
            {executionQuery.error ? <p role="alert" className="wb-notice is-error">{apiErrorMessage(executionQuery.error, "执行记录读取失败，请刷新重试")}</p>
              : executionQuery.isPending ? <div className="wb-loading"><Spinner />正在读取执行记录…</div>
              : executions?.items.length ? (
                <ul className="divide-y divide-line/70">
                  {executions.items.map((record) => (
                    <li key={record.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <button className="text-left text-[13px] font-medium text-ink transition hover:text-accent" onClick={() => onOpenExecution(record.id)}>{record.name}</button>
                        <p className="mt-0.5 break-all text-xs text-ink-3">#{record.id} · {addressLabel(record.target)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <ProjectStatus value={record.status} />
                        <time className="text-xs text-ink-3">{dateTime(record.started_at || record.created_at)}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="暂无执行记录" description="派发的执行任务会在这里显示。" dashed={false} className="py-6" />}
          </section>

          {/* 近期成果 */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-3">
              <h3 className="text-[14px] font-semibold text-ink">近期成果</h3>
              <Button variant="ghost" size="sm" onClick={() => onNavigate("results")}>全部成果 <ArrowUpRight /></Button>
            </div>
            {detail.cases.length ? (
              <ul className="divide-y divide-line/70">
                {detail.cases.slice(0, 4).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 break-words text-sm text-ink">{item.title}</span>
                    <ProjectStatus value={item.proof_state} />
                  </li>
                ))}
              </ul>
            ) : <p className="py-5 text-xs text-ink-3">暂无漏洞成果，可前往成果页查看目标、证据与报告。</p>}
          </section>
        </div>

        {/* 侧栏 */}
        <aside className="space-y-5" aria-label="项目信息与待办">
          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-3">
              <h3 className="text-[14px] font-semibold text-ink">项目信息</h3>
              <Button variant="ghost" size="sm" onClick={() => onNavigate("information")}>查看信息</Button>
            </div>
            <p className="mb-3 text-[13px] leading-6 text-ink-2">{project.description || "尚未填写业务用途"}</p>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
              <dt className="text-ink-3">业务负责人</dt><dd className="text-ink">{project.business_owner || "待填写"}</dd>
              <dt className="text-ink-3">授权开始</dt><dd className="text-ink">{project.starts_at ? dateTime(project.starts_at) : "未限制"}</dd>
              <dt className="text-ink-3">授权结束</dt><dd className="text-ink">{project.ends_at ? dateTime(project.ends_at) : "未限制"}</dd>
              <dt className="text-ink-3">今日项目 Token</dt>
              <dd><Button variant="ghost" size="sm" className="h-auto px-0 text-accent tabular-nums" onClick={() => onNavigate("budget")}>
                {project.budget_sources?.project?.used_tokens.toLocaleString() ?? "—"}
              </Button></dd>
            </dl>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-3">
              <h3 className="text-[14px] font-semibold text-ink">授权与待办</h3>
              <ShieldCheck className="size-4 text-ink-3" />
            </div>
            {authorized
              ? <p className="text-xs leading-6 text-ok">当前授权有效，可以开展工作。</p>
              : <ul className="list-disc pl-4 text-xs leading-6 text-ink-2">{(project.execution_access?.reasons?.length ? project.execution_access.reasons : ["尚未获得项目执行授权"]).map((reason) => <li key={reason}>{reason}</li>)}</ul>}
            <p className="mt-2 text-xs text-ink-3">{detail.scope ? `授权范围 v${detail.scope.version} · ${detail.scope.enabled ? "已启用" : "已停用"}` : "尚未配置授权范围"}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => onNavigate("scope")}>查看授权</Button>
              {!!project.pending_request_count && <Button variant="ghost" size="sm" onClick={() => onNavigate("requests")}>{project.pending_request_count} 条申请待处理</Button>}
            </div>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h3 className="mb-3 border-b border-line pb-3 text-[14px] font-semibold text-ink">快捷入口</h3>
            <div className="space-y-1">
              <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] text-ink-2 transition hover:bg-canvas" onClick={() => onNavigate("materials")}><FolderOpen className="size-4 text-ink-3" /><span>共享材料</span><b className="ml-auto text-ink">{detail.materials?.length ?? 0}</b><ArrowUpRight className="size-3.5 text-ink-3" /></button>
              <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] text-ink-2 transition hover:bg-canvas" onClick={() => onNavigate("credentials")}><KeyRound className="size-4 text-ink-3" /><span>项目凭证</span><ArrowUpRight className="ml-auto size-3.5 text-ink-3" /></button>
              <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] text-ink-2 transition hover:bg-canvas" onClick={() => onNavigate("results")}><FileText className="size-4 text-ink-3" /><span>项目报告与证据</span><ArrowUpRight className="ml-auto size-3.5 text-ink-3" /></button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
