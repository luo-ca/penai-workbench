import type { AnchorHTMLAttributes } from "react";
import { Link, useInRouterContext, useLocation } from "react-router-dom";
import { executionRecordUrl } from "../../api/projectExecutionRecords";
import { isConsolePath } from "../../utils/projectNavigation";

type ExecutionRecordLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  taskId: number;
};

function RoutedExecutionRecordLink({ taskId, ...props }: ExecutionRecordLinkProps) {
  const { pathname } = useLocation();
  return <Link to={executionRecordUrl(taskId, isConsolePath(pathname))} {...props} />;
}

function StandaloneExecutionRecordLink({ taskId, ...props }: ExecutionRecordLinkProps) {
  const pathname = typeof window !== "undefined" ? window.location.pathname : "";
  return <a href={executionRecordUrl(taskId, isConsolePath(pathname))} {...props} />;
}

/** 根据当前所处工作空间（工作台 vs 管理端）解析执行详情链接并在 Router 内走 SPA 跳转。 */
export default function ExecutionRecordLink(props: ExecutionRecordLinkProps) {
  return useInRouterContext() ? (
    <RoutedExecutionRecordLink {...props} />
  ) : (
    <StandaloneExecutionRecordLink {...props} />
  );
}
