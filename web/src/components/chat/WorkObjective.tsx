import type { WorkSnapshot } from "../../api/chat";
import { addressLabel } from "../../utils/evidencePresentation";
import { dateTime } from "./projectUi";

export default function WorkObjective({ work }: { work: WorkSnapshot }) {
  return <section className="wb-work-section wb-work-objective">
    <h3>本轮工作目标</h3>
    <p className="line-clamp-3 whitespace-pre-wrap break-words">{work.spec.goal || "尚未填写工作目标"}</p>
    <details className="wb-work-objective-details"><summary>完整要求、目标与验收</summary>
      <div className="pm-work-expanded-grid">
        <div><h4 className="pm-field-label">完整工作要求</h4><p className="whitespace-pre-wrap break-words">{work.spec.goal || "未填写"}</p>
          {!!work.spec.acceptance.length && <><h4 className="pm-field-label mt-4">验收要求</h4><ul className="list-inside list-disc text-xs leading-7">{work.spec.acceptance.map((item) => <li key={item}>{item}</li>)}</ul></>}
        </div>
        <div><h4 className="pm-field-label">执行目标</h4><div className="wb-work-targets">{work.spec.targets.map((target) => <code key={target}>{addressLabel(target)}</code>)}</div>
          {work.spec.cadence.mode !== "ONCE" && <p className="mt-4">每轮间隔 {work.spec.cadence.interval_seconds ? work.spec.cadence.interval_seconds / 60 : "—"} 分钟{work.next_run_at ? ` · 下次运行 ${dateTime(work.next_run_at)}` : ""}</p>}
        </div>
      </div>
    </details>
  </section>;
}
