import { matchPath } from "react-router-dom";
import type { ContextRef } from "../api/chat";
import { APP_ROUTES } from "../product";

const contextRoutes: Array<[string, ContextRef["kind"]]> = [
  [`${APP_ROUTES.projects}/:id`, "project"],
  ["/chat/execution-runs/:id", "task"],
  ["/vulnerabilities/:id", "case"],
  ["/reports/:id", "task"],
];
export function pageContext(pathname: string): ContextRef | undefined {
  for (const [path, kind] of contextRoutes) {
    const id = Number(matchPath(path, pathname)?.params.id);
    if (Number.isSafeInteger(id) && id > 0) return { kind, id };
  }
}
