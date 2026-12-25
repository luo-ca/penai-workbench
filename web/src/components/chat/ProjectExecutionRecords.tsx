import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Search } from "lucide-react";
import { getProjectExecutionRecords } from "../../api/projectExecutionRecords";
import ExecutionRecordLink from "./ExecutionRecordLink";
import { apiErrorMessage } from "../../api/errors";
import { Button, buttonVariants, EmptyState, Input, Pager, Spinner, StatusPill, Table, THead, TBody, TH, TD, TR } from "../../ui";
import { statusLabel } from "../../ui/StatusPill";
import { addressLabel } from "../../utils/evidencePresentation";
import { projectBasePath, getProjectUrl } from "../../utils/projectNavigation";
import { dateTime, isProjectAccessError } from "./projectUi";

const profileNames: Record<string, string> = { PENTEST: "渗透测试", BOUNTY: "安全运营", SRC: "SRC 挖掘" };
export default function ProjectExecutionRecords({ projectId, actorId }: { projectId: number; actorId: number }) {
  const projectUrl = getProjectUrl(projectId, projectBasePath(useLocation().pathname));
  const [params, setParams] = useSearchParams();
  const q = params.get("execution_q") || "";
  const status = params.get("execution_status") || "";
  const requestedPage = Number(params.get("execution_page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [search, setSearch] = useState(q);
  const update = (key: string, value: string) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    value ? next.set(key, value) : next.delete(key);
    if (key !== "execution_page") next.delete("execution_page");
    return next;
  }, { replace: true });
  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    if (search === q) return;
    const timer = setTimeout(() => update("execution_q", search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search, q]);
  const query = useQuery({ queryKey: ["projects", actorId, projectId, "execution-runs", q, status, page], queryFn: () => getProjectExecutionRecords(projectId, { q, status, page, page_size: 20 }), refetchInterval: 10000 });
  const data = isProjectAccessError(query.error) ? undefined : query.data;
  return <>
    <div className="pm-panel-heading"><div><h2>执行记录</h2><p className="mt-1 text-xs text-ink-3">项目下的实际执行任务，点击记录直接查看执行详情。</p></div><span className="text-xs text-ink-3">{data?.total ?? "—"} 条记录</span></div>
    <div className="pm-asset-toolbar">
      <div className="relative min-w-0 flex-1 sm:max-w-sm"><Search className="absolute left-3 top-3 size-3.5 text-ink-3" /><Input className="pl-9" aria-label="搜索执行记录" placeholder="搜索记录名称或执行目标…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <label>状态<select aria-label="执行状态" value={status} onChange={(event) => update("execution_status", event.target.value)}><option value="">全部状态</option>{Object.entries(data?.status_counts ?? {}).map(([value, count]) => <option key={value} value={value}>{statusLabel(value)} · {count}</option>)}</select></label>
    </div>
    {query.error && <div className="wb-notice is-error" role="alert">{apiErrorMessage(query.error, "执行记录读取失败")}<Button size="sm" onClick={() => void query.refetch()}>重试</Button></div>}
    {query.isPending && <div className="wb-loading" role="status"><Spinner />正在读取执行记录…</div>}
    {data && <Table className="overflow-x-auto [&_table]:min-w-[760px]" footer={!data.items.length ? <EmptyState title={q || status ? "没有匹配的执行记录" : "暂无执行记录"} description="任务开始派发后会在这里显示。" dashed={false} /> : undefined}>
      <THead><TR><TH>执行记录</TH><TH>目标</TH><TH>类型</TH><TH>状态</TH><TH>开始时间</TH><TH>操作</TH></TR></THead>
      <TBody>{data.items.map((record) => <TR key={record.id}><TD><ExecutionRecordLink className="pm-row-link" taskId={record.id}>{record.name}</ExecutionRecordLink><span className="mt-1 block text-xs text-ink-3">#{record.id}</span></TD><TD><code className="break-all text-xs text-ink-2">{addressLabel(record.target)}</code></TD><TD>{profileNames[record.execution_profile ?? ""] ?? record.execution_profile ?? "—"}</TD><TD><StatusPill status={record.status} stopReason={record.stop_reason} /></TD><TD className="text-xs text-ink-3">{dateTime(record.started_at || record.created_at)}</TD><TD><ExecutionRecordLink className={buttonVariants({ variant: "ghost", size: "sm" })} taskId={record.id}>执行详情<ArrowUpRight /></ExecutionRecordLink><Link className={buttonVariants({ variant: "ghost", size: "sm" })} to={`${projectUrl}?tab=results&task_id=${record.id}`}>本次成果</Link></TD></TR>)}</TBody>
    </Table>}
    {!!data?.total && <Pager total={data.total} page={page} pageSize={20} onPageChange={(value) => update("execution_page", String(value))} />}
  </>;
}
