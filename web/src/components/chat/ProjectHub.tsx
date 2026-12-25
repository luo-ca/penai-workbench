import { HeaderControlsProvider, HeaderControlsSlot } from "../../ui/HeaderControls";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useProjectNavigation } from "../../utils/projectNavigation";
import { Plus } from "lucide-react";
import { Button, PageHeader, Tabs } from "../../ui";
import { listProjectRequests, type WorkBootstrap } from "../../api/chat";
import { ProjectsView } from "./ChatViews";
import { ProjectCreateDialog, RequestDialog } from "./ProjectForms";
import ProjectRequests from "./ProjectRequests";
import { projectPermissions } from "./projectUi";

export default function ProjectHub({ bootstrap, onRefresh, onWork, projectId, onSelect }: {
  bootstrap: WorkBootstrap; onRefresh: () => void; onWork: (id: number, goal?: string) => void; projectId?: number; onSelect?: (id: number | undefined) => void;
}) {
  const permissions = projectPermissions(bootstrap);
  const { selected, choose } = useProjectNavigation(projectId, onSelect);
  const [params, setParams] = useSearchParams();
  const requestedView = params.get("view");
  const tab = requestedView === "requests" || requestedView === "approvals" && permissions.decide ? requestedView : "projects";
  const setTab = (value: string) => setParams((previous) => { const next = new URLSearchParams(previous); next.set("view", value); next.delete("request_status"); return next; });
  const [create, setCreate] = useState(false);
  const [request, setRequest] = useState(false);
  const client = useQueryClient();
  const refresh = () => { void client.invalidateQueries({ queryKey: ["projects"] }); onRefresh(); };
  const requests = useQuery({ queryKey: ["projects", bootstrap.user.id, "requests", "all"], queryFn: () => listProjectRequests(), enabled: !selected && permissions.decide, refetchInterval: 15000 });
  const pending = requests.data?.filter((item) => item.can_decide && item.status === "PENDING").length;
  return <HeaderControlsProvider><div className="pm-root">
    {!selected && <><div className="pm-hub-heading"><PageHeader title="项目管理" description="管理项目资产与授权范围，跟踪执行记录、成果和成员协作" filters={<HeaderControlsSlot />} actions={<div className="wb-actions">{permissions.request && tab === "projects" && <Button onClick={() => setRequest(true)}>申请项目或范围</Button>}{permissions.create && tab === "projects" && <Button variant="primary" onClick={() => setCreate(true)}><Plus />创建项目</Button>}</div>} /></div>
    </>}
    {selected ? <ProjectsView bootstrap={bootstrap} onWork={onWork} initialProjectId={selected} onSelect={choose} onRefresh={onRefresh} /> : <Tabs.Root value={tab} onValueChange={setTab} className="flex min-w-0 flex-col gap-4">
      <Tabs.List aria-label="项目管理区域" className="overflow-x-auto overflow-y-hidden">{[["projects", "全部项目"], ["requests", "我的申请"], ...(permissions.decide ? [["approvals", `申请审批${pending === undefined ? "" : ` · ${pending}`}`]] : [])].map(([key, label]) => <Tabs.Trigger key={key} value={key}>{label}</Tabs.Trigger>)}</Tabs.List>
      <Tabs.Content value="projects"><ProjectsView bootstrap={bootstrap} onWork={onWork} onSelect={choose} onRefresh={onRefresh} /></Tabs.Content>
      <Tabs.Content value="requests"><ProjectRequests bootstrap={bootstrap} onRefresh={refresh} onWork={onWork} /></Tabs.Content>
      {permissions.decide && <Tabs.Content value="approvals"><ProjectRequests bootstrap={bootstrap} approvalOnly onRefresh={refresh} onWork={onWork} /></Tabs.Content>}
    </Tabs.Root>}
    <RequestDialog open={request} bootstrap={bootstrap} onClose={() => setRequest(false)} onSubmitted={() => { setTab("requests"); refresh(); }} />
    <ProjectCreateDialog canConfigureBudget={permissions.supports("project_budget_update")} open={create} onClose={() => setCreate(false)} onCreated={(id) => { refresh(); if (id) choose(id); }} />
  </div></HeaderControlsProvider>;
}
