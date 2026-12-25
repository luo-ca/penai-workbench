import type { ProjectDetail, ProjectMaterial, WorkProject } from "../../api/chat";
import { Button, buttonVariants, EmptyState, SectionCard, Table, TBody, TD, TH, THead, TR } from "../../ui";
import { dateTime, ProjectStatus } from "./projectUi";

export function ProjectInformation({ project }: { project: WorkProject }) {
  return <dl className="pm-properties"><div><dt>业务用途</dt><dd>{project.description || "待填写"}</dd></div><div><dt>业务负责人</dt><dd>{project.business_owner || "待填写"}</dd></div><div><dt>授权开始</dt><dd>{project.starts_at ? dateTime(project.starts_at) : "未限制"}</dd></div><div><dt>授权结束</dt><dd>{project.ends_at ? dateTime(project.ends_at) : "未限制"}</dd></div></dl>;
}

const scopeNames: Record<string, string> = { DOMAIN_EXACT: "精确域名", DOMAIN_SUFFIX: "域名及子域", IP: "IP", CIDR: "网段", URL_PREFIX: "URL 范围", WILDCARD: "全部目标" };
export function ProjectScope({ detail, onEdit }: { detail: ProjectDetail; onEdit?: () => void }) {
  const rules = detail.scope?.rules as { allowed?: { kind: string; value?: string; ports?: number[] }[]; denied?: { kind: string; value?: string; ports?: number[] }[] } | undefined;
  return <>
    <div className="pm-panel-heading"><div><h2>授权范围</h2><p className="mt-1 text-xs text-ink-3">{detail.scope ? `授权版本 v${detail.scope.version} · ${detail.scope.enabled ? "已启用" : "已停用"}` : "尚未配置授权范围"}</p></div>{onEdit && <Button size="sm" onClick={onEdit}>调整范围</Button>}</div>
    <Table className="overflow-x-auto" footer={!rules?.allowed?.length ? <EmptyState title="尚未核定允许目标" dashed={false} /> : undefined}>
      <THead><TR><TH>授权规则</TH><TH>类型</TH><TH>目标</TH><TH>端口</TH></TR></THead>
      <TBody>{(["allowed", "denied"] as const).flatMap((mode) => (rules?.[mode] || []).map((rule, index) => <TR key={`${mode}-${index}`}><TD>{mode === "allowed" ? "允许" : "排除"}</TD><TD>{scopeNames[rule.kind] || rule.kind}</TD><TD><code className="text-xs text-ink-2">{rule.value || (rule.kind === "WILDCARD" ? "*" : "—")}</code></TD><TD className="text-xs text-ink-3">{rule.ports?.join("、") || "未限制"}</TD></TR>))}</TBody>
    </Table>

  </>;
}

export function ProjectMaterials({ materials }: { materials: ProjectMaterial[] }) {
  return <>
    <div className="pm-panel-heading"><h2>共享材料</h2><span className="text-xs text-ink-3">{materials.length} 个文件</span></div><p className="text-xs text-ink-3">仅显示已明确发布到项目的文件。私人对话与附件保持私有。</p>
    <Table className="overflow-x-auto" footer={!materials.length ? <EmptyState title="暂无共享材料" description="在私人对话的附件旁选择“发布到项目”后，成员可在此读取。" dashed={false} /> : undefined}>
      <THead><TR><TH>文件</TH><TH>大小</TH><TH>发布时间</TH><TH>操作</TH></TR></THead><TBody>{materials.map((item) => <TR key={item.id}><TD className="font-medium">{item.filename}</TD><TD className="text-xs text-ink-3">{Math.ceil(item.size / 1024)} KB</TD><TD className="text-xs text-ink-3">{dateTime(item.created_at)}</TD><TD><a className={buttonVariants({ variant: "ghost", size: "sm" })} href={`/api/copilot/project-materials/${item.id}/download`}>下载材料</a></TD></TR>)}</TBody>
    </Table>
  </>;
}

export function ProjectBudget({ project, onEdit }: { project: WorkProject; onEdit?: () => void }) {
  return <>
    <div className="pm-panel-heading"><h2>资源额度</h2>{onEdit && <Button size="sm" onClick={onEdit}>调整项目额度</Button>}</div><p className="text-xs text-ink-3">平台、个人与项目限制同时生效。下列用量分别展示，不累加。</p>
    <Table className="overflow-x-auto"><THead><TR><TH>来源</TH><TH>今日已用 Token</TH><TH>剩余 Token</TH><TH>并发上限</TH><TH>时长上限</TH></TR></THead><TBody>{Object.entries(project.budget_sources || {}).map(([source, data]) => <TR key={source}><TD className="font-medium">{({ platform: "平台", user: "个人", project: "项目共享" } as Record<string, string>)[source] || source}</TD><TD className="tabular-nums">{data.used_tokens.toLocaleString()}</TD><TD className="tabular-nums text-ink-2">{data.remaining_tokens?.toLocaleString() ?? "未单独限制"}</TD><TD className="text-ink-3">{data.limits.max_concurrent_runs ?? "未单独限制"}</TD><TD className="text-ink-3">{data.limits.max_runtime_seconds ? `${data.limits.max_runtime_seconds} 秒` : "未单独限制"}</TD></TR>)}</TBody></Table>
  </>;
}
