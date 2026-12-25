import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Search, ShieldCheck } from "lucide-react";
import { getProjectCredentials } from "../../api/projectCredentials";
import { apiErrorMessage } from "../../api/errors";
import { Button, buttonVariants, EmptyState, Input, Pager, Spinner, StatusPill } from "../../ui";
import { dateTime, isProjectAccessError } from "./projectUi";
import ExecutionRecordLink from "./ExecutionRecordLink";

function CredChangeBadge({ changed }: { changed?: boolean }) {
  return changed
    ? <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-600">有变化</span>
    : <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-600">新发现</span>;
}

const types: Record<string, string> = {
  PASSWORD: "通用密码", WEB_LOGIN: "网页登录", SSH_PASSWORD: "SSH 密码", DATABASE_PASSWORD: "数据库密码",
  BASIC_AUTH: "HTTP Basic", SSH_KEY: "SSH 私钥", PRIVATE_KEY: "私钥", BEARER_TOKEN: "Bearer Token",
  API_KEY: "API Key", TOKEN: "Token", COOKIE: "Cookie", SESSION_COOKIE: "会话 Cookie", CUSTOM_HEADER: "自定义请求头",
  CERTIFICATE: "客户端证书", CUSTOM: "自定义材料",
};
const environments: Record<string, string> = { PRODUCTION: "生产环境", STAGING: "预发环境", DEVELOPMENT: "开发环境", TESTING: "测试环境", UNKNOWN: "未指定环境" };

export default function ProjectCredentials({ projectId, actorId, canRead, canManage = false }: { projectId: number; actorId: number; canRead: boolean; canManage?: boolean }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["projects", actorId, projectId, "credentials"], queryFn: () => getProjectCredentials(projectId), enabled: canRead, refetchInterval: 15000 });
  const items = isProjectAccessError(query.error) ? [] : query.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => (!status || item.status === status) && (!type || item.credential_type === type) &&
      (!q || [item.id, item.name, item.username, item.applicability_note, types[item.credential_type], environments[item.environment]].some((value) => String(value ?? "").toLowerCase().includes(q))));
  }, [items, search, status, type]);
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 15)));
  const update = (setter: (value: string) => void, value: string) => { setter(value); setPage(1); };
  return <section className="pm-credentials" aria-label="项目凭证">
    <div className="pm-panel-heading"><div><h2>项目凭证</h2><p className="mt-1 text-xs text-ink-3">查看项目内凭证引用、环境与适用说明。</p></div><span className="inline-flex items-center gap-1.5 text-xs text-ink-3"><ShieldCheck className="size-3.5" />材料由执行端按授权使用</span>{canManage && <Link className={buttonVariants({ size: "sm" })} to={`/credentials?project_id=${projectId}`}>管理项目凭证</Link>}</div>
    {!canRead ? <EmptyState title="尚未获得凭证使用权限" description="请联系管理员分配项目凭证使用权限。" dashed={false} /> : <>
      <div className="pm-asset-toolbar">
        <div className="relative min-w-0 flex-1 sm:max-w-sm"><Search className="absolute left-3 top-3 size-3.5 text-ink-3" /><Input className="pl-9" aria-label="搜索项目凭证" placeholder="搜索名称、账号或适用说明…" value={search} onChange={(event) => update(setSearch, event.target.value)} /></div>
        <label>类型<select aria-label="凭证类型" value={type} onChange={(event) => update(setType, event.target.value)}><option value="">全部类型</option>{[...new Set(items.map((item) => item.credential_type))].map((value) => <option key={value} value={value}>{types[value] ?? value}</option>)}</select></label>
        <label>状态<select aria-label="凭证状态" value={status} onChange={(event) => update(setStatus, event.target.value)}><option value="">全部状态</option>{[...new Set(items.map((item) => item.status))].map((value) => <option key={value} value={value}>{value === "ACTIVE" ? "生效中" : value === "DISABLED" ? "已禁用" : value}</option>)}</select></label>
        <span className="ml-auto text-xs text-ink-3">{filtered.length} / {items.length} 项凭证</span>
      </div>
      {query.error && <div role="alert" className="wb-notice is-error">{apiErrorMessage(query.error, "凭证读取失败")}<Button size="sm" onClick={() => void query.refetch()}>重试</Button></div>}
      {query.isPending && <div role="status" className="wb-loading"><Spinner />正在读取凭证…</div>}
      {!query.isPending && !query.error && !filtered.length && <EmptyState title={search || status || type ? "没有匹配的凭证" : "暂无项目凭证"} description="登记或执行中归集到本项目的凭证会出现在这里。" dashed={false} />}
      {!!filtered.length && <div className="pm-credential-list">{filtered.slice((safePage - 1) * 15, safePage * 15).map((item) => <article key={item.id} className="pm-credential-row">
        <div className="pm-credential-identity"><KeyRound className="mt-0.5 size-4 shrink-0 text-accent" /><div className="min-w-0"><h3 className="flex items-center gap-2 break-words text-sm font-semibold">{item.name}<CredChangeBadge changed={item.is_changed} /></h3><p className="mt-1 text-xs text-ink-3">#{item.id} · {types[item.credential_type] ?? item.credential_type}{item.discovered_by?.task_id ? <> · 发现于 <ExecutionRecordLink className="text-accent hover:underline" taskId={item.discovered_by.task_id} title={item.discovered_by.task_name ?? `执行 #${item.discovered_by.task_id}`}>执行#{item.discovered_by.task_id}</ExecutionRecordLink></> : ""}</p></div></div>
        <div><span className="pm-field-label">使用身份</span><p className="break-all text-sm text-ink-2">{item.username || "未指定账号"}</p><p className="mt-1 text-xs text-ink-3">{environments[item.environment] ?? item.environment}</p></div>
        <div className="min-w-0"><span className="pm-field-label">适用说明</span><p className="whitespace-pre-wrap break-words text-xs leading-6 text-ink-2">{item.applicability_note || "未记录适用条件，使用前需核对目标与授权。"}</p></div>
        <div className="text-xs text-ink-3"><StatusPill status={item.status} label={item.status === "ACTIVE" ? "生效中" : undefined} pulse={false} /><p className="mt-2">更新 {dateTime(item.updated_at)}</p></div>
      </article>)}</div>}
      {filtered.length > 15 && <Pager page={safePage} pageSize={15} total={filtered.length} onPageChange={setPage} />}
    </>}
  </section>;
}
