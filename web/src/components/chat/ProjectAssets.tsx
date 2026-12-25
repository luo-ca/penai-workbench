import HostInventoryPanel from "../HostInventoryPanel";
import { Fragment, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, Search } from "lucide-react";
import { getProjectAssets } from "../../api/projectAssets";
import { apiErrorMessage } from "../../api/errors";
import { Button, EmptyState, Input, Pager, Spinner, Table, TBody, TD, TH, THead, TR } from "../../ui";
import { dateTime, isProjectAccessError } from "./projectUi";
import ExecutionRecordLink from "./ExecutionRecordLink";

import { AssetState, assetStatusLabel, assetTypeLabel } from "./projectAssetUi";
import AssetChangeHistory, { ChangeBadge } from "./AssetChangeHistory";

export default function ProjectAssets({ projectId, actorId, onScope }: { projectId: number; actorId: number; onScope: () => void }) {
  const [params, setParams] = useSearchParams();
  const q = params.get("asset_q") || "";
  const type = params.get("asset_type") || "";
  const status = params.get("asset_status") || "";
  const requestedPage = Number(params.get("asset_page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [search, setSearch] = useState(q);
  const [expanded, setExpanded] = useState<number>();
  const update = (key: string, value: string) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "asset_page") next.delete("asset_page");
    return next;
  });
  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    if (q === search) return;
    const timer = setTimeout(() => update("asset_q", search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search, q]);
  const query = useQuery({
    queryKey: ["projects", actorId, projectId, "assets", q, type, status, page],
    queryFn: () => getProjectAssets(projectId, { q, asset_type: type, status, page, page_size: 20 }),
    refetchInterval: 15000,
    placeholderData: keepPreviousData,
  });
  const data = isProjectAccessError(query.error) ? undefined : query.data;
  return <>
    <div className="pm-panel-heading"><div><h2>项目资产</h2><p className="mt-1 text-xs text-ink-3">查看资产、服务与发现；资产登记不自动扩大执行授权。</p></div><Button size="sm" onClick={onScope}>查看授权范围</Button></div>
    <HostInventoryPanel projectId={projectId} actorId={actorId} workbench />
    <div className="pm-asset-toolbar">
      <div className="relative min-w-0 flex-1 sm:max-w-sm"><Search className="absolute left-3 top-3 size-3.5 text-ink-3" /><Input className="pl-9" aria-label="搜索项目资产" placeholder="搜索资产地址、标识或来源…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <label>类型<select aria-label="资产类型" value={type} onChange={(event) => update("asset_type", event.target.value)}><option value="">全部类型</option>{Object.entries(data?.summary?.by_type ?? {}).map(([value, count]) => <option key={value} value={value}>{assetTypeLabel[value] ?? value} · {count}</option>)}</select></label>
      <label>状态<select aria-label="资产状态" value={status} onChange={(event) => update("asset_status", event.target.value)}><option value="">全部状态</option>{Object.entries(data?.summary?.by_status ?? {}).map(([value, count]) => <option key={value} value={value}>{assetStatusLabel[value] ?? value} · {count}</option>)}</select></label>
      {(q || type || status) && <Button size="sm" variant="ghost" onClick={() => { setSearch(""); setParams((previous) => { const next = new URLSearchParams(previous); ["asset_q", "asset_type", "asset_status", "asset_page"].forEach((key) => next.delete(key)); return next; }); }}>清除筛选</Button>}
      <span className="ml-auto text-xs text-ink-3">{query.isFetching ? "更新中 · " : ""}匹配 {data?.total ?? "—"} / 项目共 {data?.summary?.total ?? "—"} 项</span>
    </div>
    {query.error && <div className="wb-notice is-error" role="alert">{apiErrorMessage(query.error, "项目资产读取失败")}<Button size="sm" onClick={() => void query.refetch()}>重试</Button></div>}
    {query.isPending && <div className="wb-loading" role="status"><Spinner />正在读取项目资产…</div>}
    {data && <Table className="overflow-x-auto [&_table]:min-w-[760px]" footer={data.items.length === 0 ? <EmptyState title={q || type || status ? "没有匹配的资产" : "暂无项目资产"} description="已登记或执行过程中归集的资产会显示在这里。" dashed={false} /> : undefined}>
      <THead><TR><TH>资产 / 标识</TH><TH>类型</TH><TH>状态</TH><TH>服务</TH><TH>端点</TH><TH>关联发现</TH><TH>最近发现</TH></TR></THead>
      <TBody>{data.items.map((asset) => <Fragment key={asset.id}>
        <TR><TD><button type="button" aria-expanded={expanded === asset.id} aria-controls={`project-asset-${asset.id}`} className="pm-asset-link" onClick={() => setExpanded(expanded === asset.id ? undefined : asset.id)}><span className="break-all font-mono">{asset.display_value}</span><ChevronDown className={`size-3.5 shrink-0 ${expanded === asset.id ? "rotate-180" : ""}`} /></button><span className="mt-1 block text-[11px] text-ink-3">#{asset.id}{asset.discovered_by?.task_id ? <> · 发现于 <ExecutionRecordLink className="text-accent hover:underline" taskId={asset.discovered_by.task_id} title={asset.discovered_by.task_name ?? `执行 #${asset.discovered_by.task_id}`}>执行#{asset.discovered_by.task_id}</ExecutionRecordLink></> : asset.source ? ` · ${asset.source}` : ""}</span></TD><TD>{assetTypeLabel[asset.asset_type] ?? asset.asset_type}</TD><TD><div className="flex items-center gap-1.5"><AssetState status={asset.status} /><ChangeBadge change={asset.latest_change} expanded={expanded === asset.id} onClick={() => setExpanded(expanded === asset.id ? undefined : asset.id)} /></div></TD><TD className="tabular-nums">{asset.service_count}</TD><TD className="tabular-nums">{asset.endpoint_count}</TD><TD className="tabular-nums">{asset.finding_count}</TD><TD className="text-xs text-ink-3">{dateTime(asset.last_seen_at)}</TD></TR>
        {expanded === asset.id && <TR><TD colSpan={7}><section id={`project-asset-${asset.id}`} aria-label={`资产 #${asset.id}详情`} className="pm-asset-detail"><dl className="pm-properties"><div><dt>规范标识</dt><dd className="font-mono">{asset.canonical_key}</dd></div><div><dt>来源</dt><dd>{asset.source || "未记录"}</dd></div><div><dt>发现执行</dt><dd>{asset.discovered_by?.task_id ? <ExecutionRecordLink className="text-accent hover:underline" taskId={asset.discovered_by.task_id}>执行 #{asset.discovered_by.task_id}{asset.discovered_by.task_name ? ` · ${asset.discovered_by.task_name}` : ""}</ExecutionRecordLink> : "未记录"}</dd></div><div><dt>最近变更</dt><dd><span className="inline-flex items-center gap-1.5"><ChangeBadge change={asset.latest_change} />{asset.latest_change?.detected_at ? dateTime(asset.latest_change.detected_at) : asset.latest_change ? "" : "无"}</span></dd></div><div><dt>首次发现</dt><dd>{dateTime(asset.first_seen_at)}</dd></div><div><dt>最近验证</dt><dd>{dateTime(asset.last_tested_at)}</dd></div><div><dt>标签</dt><dd>{asset.tags?.join(" · ") || "未设置"}</dd></div></dl><AssetChangeHistory key={asset.id} projectId={projectId} assetId={asset.id} actorId={actorId} /></section></TD></TR>}
      </Fragment>)}</TBody>
    </Table>}
    {data && data.total > 0 && <Pager page={page} pageSize={20} total={data.total} onPageChange={(value) => update("asset_page", String(value))} />}
  </>;
}
