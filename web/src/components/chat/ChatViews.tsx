import { useProjectNavigation } from "../../utils/projectNavigation";
import type { WorkBootstrap } from "../../api/chat";
import ProjectList from "./ProjectList";
import ProjectWorkspace from "./ProjectWorkspace";

export function ProjectsView({ bootstrap, onWork, initialProjectId, onSelect, onRefresh }: {
  bootstrap: WorkBootstrap; onWork: (id: number, goal?: string) => void; initialProjectId?: number; onSelect?: (id: number | undefined) => void; onRefresh?: () => void;
}) {
  const { selected, choose } = useProjectNavigation(initialProjectId, onSelect);
  return selected ? <ProjectWorkspace key={selected} projectId={selected} bootstrap={bootstrap} onWork={onWork} onBack={() => choose(undefined)} onRefresh={onRefresh} /> : <ProjectList actorId={bootstrap.user.id} canAdminister={bootstrap.can_administer} onSelect={choose} />;
}
