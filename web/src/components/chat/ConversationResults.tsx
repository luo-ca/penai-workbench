import { ArrowUpRight, FileText } from "lucide-react";
import { resultLabels, type ResultItem } from "../../api/results";
import { resultIdentity, useResultCatalog, type Catalog } from "./turnResults";

const groups = [
  { title: "报告", accepts: (item: ResultItem) => item.ref.kind === "report" },
  { title: "发现", accepts: (item: ResultItem) => item.ref.kind === "case" },
  { title: "其他材料", accepts: (item: ResultItem) => item.ref.kind !== "report" && item.ref.kind !== "case" },
];
export function ResultLinks({
  items,
  onRead,
  activeSelectionKey,
}: {
  items: ResultItem[];
  onRead: (item: ResultItem) => void;
  activeSelectionKey?: string;
}) {
  return <ul className="ws-result-links">{items.map(item => {
    const key = resultIdentity(item.ref);
    const selected = activeSelectionKey === `result:${key}`;
    return <li key={key}>
      <button
        type="button"
        aria-label={item.title}
        aria-current={selected ? "true" : undefined}
        className={selected ? "is-selected" : undefined}
        onClick={() => onRead(item)}
      >
        <FileText size={16} /><span>{item.title}</span><small>{resultLabels[item.verification] ?? item.verification}</small><ArrowUpRight size={14} />
      </button>
    </li>;
  })}</ul>;
}
export function GroupedResults({ catalog, onRead }: { catalog: Catalog; onRead: (item: ResultItem) => void }) {
  if (catalog.error) return <p role="alert">{catalog.error}</p>;
  if (!catalog.loaded) return <p role="status">正在读取归档记录…</p>;
  return <div className="ws-grouped-results">
    {groups.map(group => {
      const items = catalog.items.filter(group.accepts);
      return items.length > 0 && <section key={group.title}><h3>{group.title} <small>{items.length}</small></h3>
        <ResultLinks items={items} onRead={onRead} /></section>;
    })}
    {!catalog.items.length && <p>当前可见范围暂无归档成果。</p>}
    {catalog.reportRestricted && <p>报告阅读受限</p>}
  </div>;
}
export default function ConversationResults({ id, workId, taskId, assessmentRoundId, onRead }: {
  id: number; workId?: number; taskId?: number; assessmentRoundId?: number; onRead: (item: ResultItem) => void;
}) {
  const catalog = useResultCatalog(id, assessmentRoundId, undefined, workId, taskId);
  return <GroupedResults catalog={catalog} onRead={onRead} />;
}
