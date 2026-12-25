import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getProjectOutputs } from '../../api/projectOutputs';
import { isProjectAccessError } from './projectUi';

export default function ChatOutputContext({ projectId, actorId, taskId, onChange }: {
  projectId?: number; actorId: number; taskId?: number; onChange: (id?: number) => void;
}) {
  const query = useQuery({ queryKey: ['project-outputs', actorId, projectId, 1],
    queryFn: () => getProjectOutputs(projectId!), enabled: !!projectId });
  if (!projectId) return null;
  const data = isProjectAccessError(query.error) ? undefined : query.data;
  return <div className="wb-assessment-context"><label>正在查看成果 <select aria-label="成果来源执行" value={taskId || ''}
    disabled={!!query.error}
    onChange={event => onChange(Number(event.target.value) || undefined)}><option value="">项目输出总览</option>
    {data?.items?.flatMap(group => group.executions).map(task => <option key={task.id} value={task.id}>#{task.id} · {task.name}</option>)}
    {taskId && !data?.items?.some(group => group.executions.some(task => task.id === taskId)) && <option value={taskId}>执行 #{taskId}</option>}
  </select></label><Link to={`/projects/${projectId}?tab=results${taskId ? `&task_id=${taskId}` : ''}`}>打开项目成果 →</Link></div>;
}
