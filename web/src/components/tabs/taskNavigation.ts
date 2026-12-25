import {
  FileText,
  Fingerprint,
  FolderOpen,
  History,
  LayoutDashboard,
  Network,
  Route,
  ScrollText,
  Waypoints,
  type LucideIcon,
} from "lucide-react";

export type TaskSection =
  | "overview"
  | "objective"
  | "topology"
  | "process"
  | "logs"
  | "results"
  | "traffic"
  | "findings"
  | "artifacts"
  | "report";

export interface TaskNavItem {
  value: TaskSection;
  label: string;
  icon: LucideIcon;
}

export const TASK_NAV_ITEMS: readonly TaskNavItem[] = [
  { value: "overview", label: "任务概览", icon: LayoutDashboard },
  { value: "objective", label: "目标链路", icon: Route },
  { value: "topology", label: "隧道与资产", icon: Waypoints },
  { value: "process", label: "执行过程", icon: History },
  { value: "logs", label: "实时日志", icon: ScrollText },
  { value: "results", label: "本次成果", icon: Fingerprint },
  { value: "traffic", label: "网络流量", icon: Network },
  { value: "findings", label: "发现与漏洞", icon: Fingerprint },
  { value: "artifacts", label: "工作区文件", icon: FolderOpen },
  { value: "report", label: "渗透报告", icon: FileText },
];

export function getTaskNavItems(hasProject: boolean): TaskNavItem[] {
  return TASK_NAV_ITEMS.filter((item) => item.value !== "objective" || hasProject);
}
