export const assetTypeLabel: Record<string, string> = {
  DOMAIN: "根域名", SUBDOMAIN: "子域名", IP: "IP 地址", CIDR: "网段", URL: "URL", WEB_APP: "Web 应用",
  API: "API", SOURCE_CODE: "源码", BINARY: "二进制文件", FILE: "文件",
};
export const assetStatusLabel: Record<string, string> = {
  DISCOVERED: "已发现", ACTIVE: "活跃", MONITORING: "监测中", STALE: "待更新", ARCHIVED: "已归档",
  RETIRED: "已退役", DELETED: "已删除", MERGED: "已合并", INFRASTRUCTURE: "基础设施",
};
export function AssetState({ status }: { status: string }) {
  return <span className="pm-asset-state"><span />{assetStatusLabel[status] ?? status}</span>;
}

