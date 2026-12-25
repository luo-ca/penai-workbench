import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getBootstrap } from "../api/chat";
import { apiErrorMessage } from "../api/errors";
import { useChatShell } from "../shell/ChatShell";
import { useAuth } from "../hooks/useAuth";
import { Button, Spinner } from "../ui";
import { projectBasePath } from "../utils/projectNavigation";
import ProjectHub from "../components/chat/ProjectHub";
import "../chat.css";
import "../project-management.css";

export default function ProjectManagement() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const base = projectBasePath(useLocation().pathname);
  const shell = useChatShell();
  const bootstrap = useQuery({ queryKey: ["project-bootstrap", user?.id], queryFn: getBootstrap, refetchInterval: shell ? false : 15000, enabled: !shell });
  const data = shell?.bootstrap || bootstrap.data;
  const numericId = id === undefined ? undefined : Number(id);
  if (id !== undefined && (!Number.isSafeInteger(numericId) || numericId! <= 0)) return <div className="pm-page"><p role="alert">项目编号无效</p><Button onClick={() => nav(base)}>返回项目列表</Button></div>;
  return <div className="pm-page">
    {!shell && bootstrap.error && <div className="wb-notice is-error" role="alert">{apiErrorMessage(bootstrap.error, "项目管理读取失败")}<Button size="sm" onClick={() => void bootstrap.refetch()}>重试</Button></div>}
    {!shell && bootstrap.isPending && <div className="wb-loading" role="status"><Spinner />正在读取项目管理…</div>}
    {data && <ProjectHub bootstrap={data} projectId={numericId}
      onRefresh={() => { if (shell) shell.refresh(); else void bootstrap.refetch(); }}
      onWork={(projectId, goal) => nav("/chat", { state: { projectId, goal, draftKey: crypto.randomUUID() } })} />}
  </div>;
}
