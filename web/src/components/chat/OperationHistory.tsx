import { useState } from "react";
import { Search, Settings2, SlidersHorizontal } from "lucide-react";
import type { ActivityFact, WorkActivity } from "../../api/chat";
import { Button } from "../../ui";
import "./operation-history.css";

function Facts({ values }: { values: ActivityFact[] }) {
  return <dl className="wb-activity-facts">{values.map((fact, index) => <div key={index}>
    <dt>{fact.label}</dt><dd>{fact.value}</dd>
  </div>)}</dl>;
}

export default function OperationHistory({ entries }: { entries: WorkActivity[] }) {
  const [limit, setLimit] = useState(20);
  return <section className="wb-operation-history" aria-label="操作记录">
    <header><h3>操作记录</h3><span>{entries.length} 条记录</span></header>
    {!entries.length ? <p className="wb-activity-empty">当前对话尚无已保存的操作回执。查询与变更的实际结果会在这里显示。</p>
      : <ol className="wb-activity-list">{entries.slice(0, limit).map((entry) => {
        const Icon = entry.kind === 'query' ? Search : entry.kind === 'change' ? Settings2 : SlidersHorizontal;
        return <li key={entry.id} className="wb-activity-item">
          <div className="wb-activity-heading"><Icon size={15} aria-hidden="true" /><h4>{entry.title}</h4><span className={`wb-activity-status is-${entry.status.toLowerCase()}`}>{entry.status_label}</span></div>
          <time dateTime={entry.occurred_at}>{new Date(entry.occurred_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</time>
          <p className="wb-activity-summary">{entry.summary}</p>
          {!!entry.facts.length && <Facts values={entry.facts} />}
          {!!entry.sections.length && <details className="wb-activity-details"><summary>查看详情</summary>
            {entry.sections.map((section, index) => <section key={index}><h5>{section.title}{!!section.items.length && <small>{section.items.length} 项</small>}</h5>
              {!!section.facts.length && <Facts values={section.facts} />}
              {!!section.items.length && <ul>{section.items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
            </section>)}
          </details>}
        </li>;
      })}</ol>}
    {entries.length > limit && <Button variant="ghost" size="sm" onClick={() => setLimit(limit + 20)}>显示更多记录（还有 {entries.length - limit} 条）</Button>}
  </section>;
}
