import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { ArrowUpRight, FolderKanban } from "lucide-react";
import { Link, useInRouterContext, useLocation } from "react-router-dom";
import { cn } from "../../ui";
import {
  isConsolePath,
  projectDetailUrl,
  resolveProjectName,
  type ProjectSummaryLike,
} from "../../utils/projectNavigation";

export type ProjectLinkVariant = "header" | "pill" | "inline" | "banner";

export type ProjectLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  projectId: number;
  projectName?: string | null;
  projects?: ProjectSummaryLike[];
  variant?: ProjectLinkVariant;
  badge?: string;
  showIcon?: boolean;
  showArrow?: boolean;
  stopPropagation?: boolean;
};

interface InnerProps extends Omit<ProjectLinkProps, "projects" | "projectName"> {
  label: string;
  to: string;
  inRouter: boolean;
}

function ProjectLinkInner({
  projectId: _projectId,
  variant = "inline",
  badge,
  showIcon = true,
  showArrow = true,
  stopPropagation = true,
  label,
  to,
  inRouter,
  className,
  title,
  onClick,
  ...rest
}: InnerProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (stopPropagation) event.stopPropagation();
    onClick?.(event);
  };
  const iconSize = variant === "banner" ? 15 : variant === "header" ? 12 : variant === "pill" ? 11 : 13;
  const arrowSize = variant === "banner" ? 14 : variant === "header" ? 12 : variant === "pill" ? 11 : 12;
  const sharedProps = {
    ...rest,
    title: title ?? `前往项目详情：${label}`,
    className: cn("ws-project-link", `is-${variant}`, className),
    onClick: handleClick,
  };
  const content = variant === "banner" ? (
    <>
      {showIcon && <FolderKanban size={iconSize} aria-hidden="true" />}
      {badge && (
        <span className="ws-project-link-badge" aria-hidden="true">
          {badge}
        </span>
      )}
      <span className="ws-project-link-name">{label}</span>
      {showArrow && <ArrowUpRight size={arrowSize} aria-hidden="true" />}
    </>
  ) : (
    <>
      {showIcon && <FolderKanban size={iconSize} aria-hidden="true" />}
      <span>{label}</span>
      {showArrow && <ArrowUpRight size={arrowSize} aria-hidden="true" />}
    </>
  );

  return inRouter ? (
    <Link to={to} {...sharedProps}>
      {content}
    </Link>
  ) : (
    <a href={to} {...sharedProps}>
      {content}
    </a>
  );
}

function RoutedProjectLink(props: Omit<InnerProps, "to" | "inRouter">) {
  const { pathname } = useLocation();
  const to = projectDetailUrl(props.projectId, isConsolePath(pathname));
  return <ProjectLinkInner {...props} to={to} inRouter />;
}

function StandaloneProjectLink(props: Omit<InnerProps, "to" | "inRouter">) {
  const pathname = typeof window !== "undefined" ? window.location.pathname : "";
  const to = projectDetailUrl(props.projectId, isConsolePath(pathname));
  return <ProjectLinkInner {...props} to={to} inRouter={false} />;
}

/** 跨端统一的项目直达链接组件：按工作空间（工作台 vs 管理后台）解析目标路径，并在 Router 内走 SPA 跳转。 */
export default function ProjectLink({
  projectId,
  projectName,
  projects,
  ...rest
}: ProjectLinkProps) {
  const inRouter = useInRouterContext();
  const label = resolveProjectName(projectId, projectName, projects);
  return inRouter ? (
    <RoutedProjectLink {...rest} projectId={projectId} label={label} />
  ) : (
    <StandaloneProjectLink {...rest} projectId={projectId} label={label} />
  );
}
