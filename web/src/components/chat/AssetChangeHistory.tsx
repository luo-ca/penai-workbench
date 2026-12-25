import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getProjectAssetChanges } from "../../api/projectAssets";
import { apiErrorMessage } from "../../api/errors";
import type { AssetChangeRec } from "../../api/types";
import { Button, Pager, Spinner } from "../../ui";
import { dateTime, isProjectAccessError } from "./projectUi";

// 按后端事件契约翻译；未知事件保留原始类型，不通过名称片段推测含义。
const changeLabels: Record<string, string> = {
  NEW_ASSET: "新发现资产", NEW_SERVICE: "新增服务", SERVICE_CHANGED: "服务变化",
  SERVICE_DISAPPEARED: "服务不再可见", NEW_WEB_ORIGIN: "新增 Web 站点",
  WEB_ORIGIN_CHANGED: "Web 站点变化", NEW_ENDPOINT: "新增端点",
  NEW_RELATION: "新增资产关系", FINGERPRINT_CHANGED: "指纹变化",
};
const fieldLabels: Record<string, string> = {
  port: "端口", transport_protocol: "传输协议", application_protocol: "应用协议",
  protocol: "协议", product: "产品", version: "版本", status: "状态", title: "页面标题",
  status_code: "HTTP 状态码", hostname: "主机名", scheme: "协议方案", path: "路径",
  method: "请求方法", content_type: "内容类型", auth_requirement: "认证要求",
  asset_type: "资产类型", canonical_key: "规范标识", relation_type: "关系类型",
  source_asset_id: "源资产 ID", target_asset_id: "目标资产 ID", confidence: "置信度",
  fingerprint_confidence: "指纹置信度", redirect_target: "重定向目标",
};
export const assetChangeLabel = (type: string) => changeLabels[type] ?? type;

export function ChangeBadge({ change, onClick, expanded }: {
  change?: { change_type: string } | null; onClick?: () => void; expanded?: boolean;
}) {
  if (!change) return null;
  const isNew = change.change_type === "NEW_ASSET";
  const label = isNew ? "新发现" : `有变化 · ${assetChangeLabel(change.change_type)}`;
  const className = `rounded px-1.5 py-0.5 text-[10px] ${isNew ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"}`;
  return onClick
    ? <button type="button" className={`${className} underline-offset-2 hover:underline`} aria-expanded={expanded} aria-label={`查看资产变更：${assetChangeLabel(change.change_type)}`} onClick={onClick}>{label}</button>
    : <span className={className}>{label}</span>;
}

type Field = { path: string[]; value: unknown };
function fields(value: Record<string, unknown>, path: string[] = []): Field[] {
  return Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).flatMap(([key, item]) => {
    const next = [...path, key];
    return item !== null && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length
      ? fields(item as Record<string, unknown>, next) : [{ path: next, value: item }];
  });
}
function comparison(change: AssetChangeRec) {
  const before = new Map(fields(change.before ?? {}).map((item) => [JSON.stringify(item.path), item]));
  const after = new Map(fields(change.after ?? {}).map((item) => [JSON.stringify(item.path), item]));
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((key) => {
    const left = before.get(key), right = after.get(key);
    if (left && right && JSON.stringify(left.value) === JSON.stringify(right.value)) return [];
    return [{ key, path: (left ?? right)!.path, left, right }];
  });
}
function valueText(field?: Field) {
  if (!field) return "未记录";
  if (field.value === null) return "空值";
  if (field.value === "") return "空字符串";
  return typeof field.value === "object" ? JSON.stringify(field.value) : String(field.value);
}

function ChangeComparison({ change }: { change: AssetChangeRec }) {
  const rows = comparison(change);
  return <article className="rounded-lg border border-line p-3">
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <h4 className="font-medium">{assetChangeLabel(change.change_type ?? "变更记录")}</h4>
      <time className="text-ink-3">{dateTime(change.detected_at)}</time>
      <span className="text-ink-3">#{change.id}{change.service_id ? ` · 服务 #${change.service_id}` : ""}{change.web_origin_id ? ` · 站点 #${change.web_origin_id}` : ""}{change.endpoint_id ? ` · 端点 #${change.endpoint_id}` : ""}</span>
    </div>
    {change.before == null && change.change_type !== "NEW_ASSET" && <p className="mb-2 text-xs text-ink-3">未记录变更前快照，以下展示变更后记录。</p>}
    {rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-xs">
      <thead><tr className="text-ink-3"><th className="p-2 font-normal">字段</th><th className="p-2 font-normal">变更前</th><th className="p-2 font-normal">变更后</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.key} className="border-t border-line">
        <th scope="row" className="p-2 align-top font-normal">{row.path.map((part) => fieldLabels[part] ?? part).join(" / ")}</th>
        <td className="max-w-sm break-all whitespace-pre-wrap p-2 align-top font-mono text-ink-3">{valueText(row.left)}</td>
        <td className="max-w-sm break-all whitespace-pre-wrap p-2 align-top font-mono">{valueText(row.right)}</td>
      </tr>)}</tbody>
    </table></div> : <p className="text-xs text-ink-3">此记录未包含可对比的字段变化。</p>}
    <details className="mt-2 text-xs text-ink-3"><summary className="cursor-pointer">完整变更快照</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">
      <div>变更前<pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-canvas p-2">{JSON.stringify(change.before ?? null, null, 2)}</pre></div>
      <div>变更后<pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-canvas p-2">{JSON.stringify(change.after ?? null, null, 2)}</pre></div>
    </div></details>
  </article>;
}

export default function AssetChangeHistory({ projectId, assetId, actorId }: { projectId: number; assetId: number; actorId: number }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["projects", actorId, projectId, "assets", assetId, "changes", page],
    queryFn: () => getProjectAssetChanges(projectId, assetId, page),
    refetchInterval: 15000,
  });
  const data = isProjectAccessError(query.error) ? undefined : query.data;
  return <section aria-label="资产变更记录" className="mt-4 space-y-3">
    <h3 className="text-sm font-medium">变更记录{data ? ` · ${data.total} 条` : ""}</h3>
    {query.isPending && <div role="status" className="flex items-center gap-2 text-xs text-ink-3"><Spinner />正在读取变更记录…</div>}
    {query.error && <div role="alert" className="wb-notice is-error">{apiErrorMessage(query.error, "资产变更记录读取失败")}<Button size="sm" onClick={() => void query.refetch()}>重试</Button></div>}
    {data?.items.map((change) => <ChangeComparison key={change.id} change={change} />)}
    {data?.total === 0 && <p className="text-xs text-ink-3">暂无资产变更记录。</p>}
    {data && data.total > 10 && <Pager page={page} pageSize={10} total={data.total} onPageChange={setPage} />}
  </section>;
}
