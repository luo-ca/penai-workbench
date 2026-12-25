import type { ResultSource } from "../../api/results";
import ExecutionRecordLink from "./ExecutionRecordLink";

export default function ResultSourceLinks({ sources, compact = false }: { sources: ResultSource[]; compact?: boolean }) {
  const source = (value: ResultSource, index: number) => <div className="result-source" key={`${value.task_id}-${value.work_id}-${index}`}>
    {value.task_id ? <ExecutionRecordLink taskId={value.task_id} aria-label={`执行记录 #${value.task_id}${value.task_name ? ` ${value.task_name}` : ""}`}>
      <span>执行记录 #{value.task_id}</span>{value.task_name && <small>{value.task_name}</small>}
    </ExecutionRecordLink> : <span>尚未派发执行任务</span>}
    {!compact && value.revision && <small className="wb-result-muted">执行方案 · 第 {value.revision} 版</small>}
  </div>;
  if (!sources.length) return <span className="wb-result-muted">尚未关联执行记录</span>;
  return <div className="result-sources">
    {source(sources[0], 0)}
    {sources.length > 1 && (compact ? <details><summary>关联 {sources.length} 次执行</summary>{sources.slice(1).map((value, index) => source(value, index + 1))}</details> : <>
      <p className="wb-result-muted">此成果关联 {sources.length} 次执行</p>{sources.slice(1).map((value, index) => source(value, index + 1))}
    </>)}
  </div>;
}
