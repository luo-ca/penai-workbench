import { useEffect, useState } from "react";
import { getResults, type ResultItem, type ResultRef } from "../../api/results";
import { apiErrorMessage } from "../../api/errors";

export interface Catalog {
  items: ResultItem[];
  loaded: boolean;
  error?: string;
  reportRestricted?: boolean;
}
const empty: Catalog = { items: [], loaded: false };
export const resultIdentity = (ref: ResultRef) =>
  [ref.kind, ref.id, ref.task_id, ref.assessment_round_id, ref.execution_cycle, ref.snapshot_id].join("/");
export function forWorks(items: ResultItem[], ids: number[]) {
  const selected = new Set(ids);
  return items.filter(item => selected.has(item.ref.work_id ?? -1) ||
    item.sources?.some(source => selected.has(source.work_id ?? -1)));
}

// One permission-filtered catalog feeds the reply, its count, and the reader.
export function useResultCatalog(id?: number, round?: number, revision?: string, work?: number, task?: number): Catalog {
  const key = JSON.stringify([id, round, work, task]);
  const [snapshot, setSnapshot] = useState<Catalog & { key: string }>();
  useEffect(() => {
    if (!id) { setSnapshot(undefined); return; }
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy || document.hidden || controller.signal.aborted) return;
      busy = true;
      try {
        const items = new Map<string, ResultItem>();
        let reportRestricted = false;
        for (let page = 1; ; page++) {
          const result = await getResults({ conversation_id: id, assessment_round_id: round, work_id: work, task_id: task,
            include_related: false, page, page_size: 100 }, controller.signal);
          if (controller.signal.aborted) return;
          reportRestricted ||= !!result.summary.restricted.report;
          for (const item of result.items) items.set(resultIdentity(item.ref), item);
          if (!result.items.length || page * result.page_size >= result.total) break;
        }
        setSnapshot({ key, loaded: true, items: [...items.values()], reportRestricted });
      } catch (cause) {
        if (!controller.signal.aborted) setSnapshot({ key, items: [], loaded: false, error: apiErrorMessage(cause, "成果暂时无法读取") });
      } finally { busy = false; }
    }
    void load();
    const timer = window.setInterval(load, 8000);
    document.addEventListener("visibilitychange", load);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [id, round, work, task, revision, key]);
  return snapshot?.key === key ? snapshot : empty;
}
