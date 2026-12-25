import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, ShieldAlert, Target, KeyRound, Boxes, Camera, FileText, MessageCircleQuestion, ChevronDown, ChevronUp } from "lucide-react";
import { Button, SeverityBadge, StatusPill, type StatusTone } from "../../ui";
import { resultLabels, type ResultItem, type ResultRef } from "../../api/results";
import { addressLabel, evidenceBasisLabels } from "../../utils/evidencePresentation";
import CopilotMarkdown from "../copilot/CopilotMarkdown";
import ResultSourceLinks from "./ResultSourceLinks";

const verificationTone: Record<string, StatusTone> = {
  VERIFIED: "ok", RESOLVED: "ok", PENDING: "wait", NO_RESULT: "idle", INVALIDATED: "idle", REFUTED: "fail", RECORDED: "idle", DUPLICATE: "idle", RISK_ACCEPTED: "idle",
};

// 面向非安全专业用户（如开发者）的通俗类别：图标 + 口语化名称 + 一句话解释。
const KIND_META: Record<string, { label: string; icon: typeof ShieldAlert; hint: string }> = {
  case: { label: "安全问题", icon: ShieldAlert, hint: "可被攻击者利用的缺陷" },
  objective: { label: "达成的目标", icon: Target, hint: "本次评估要验证的目标" },
  capability: { label: "获得的权限/能力", icon: KeyRound, hint: "攻击者拿到的控制力" },
  artifact: { label: "利用产物", icon: Boxes, hint: "攻击过程中产出的文件/数据" },
  evidence: { label: "证据材料", icon: Camera, hint: "截图/报文等佐证" },
  report: { label: "评估报告", icon: FileText, hint: "结论性文档" },
};

// 左侧色条：按严重度给非专业用户直观的"要不要紧"信号。
const SEVERITY_BAR: Record<string, string> = {
  CRITICAL: "bg-rose-500", HIGH: "bg-orange-500", MEDIUM: "bg-amber-500", LOW: "bg-sky-500", INFO: "bg-slate-300",
};

function ResultCardMarkdown({ content, compact }: { content: string; compact: boolean }) {
  const maxHeight = compact ? 140 : 220;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    setExpanded(false);
  }, [content, compact]);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      setOverflows(el.scrollHeight > maxHeight + 8);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [content, maxHeight]);

  const collapsed = overflows && !expanded;
  return (
    <div className="mt-1.5">
      <div
        ref={wrapRef}
        className={`result-list-md-wrap${collapsed ? " is-collapsed" : ""}`}
        style={collapsed ? { maxHeight: `${maxHeight}px` } : undefined}
      >
        <CopilotMarkdown className="result-list-markdown">{content}</CopilotMarkdown>
      </div>
      {overflows && (
        <button
          type="button"
          className="result-list-md-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? (
            <>
              收起
              <ChevronUp className="size-3.5" />
            </>
          ) : (
            <>
              展开全部
              <ChevronDown className="size-3.5" />
            </>
          )}
        </button>
      )}
    </div>
  );
}

export default function ResultList({ items, onSelect, compact = false, onRecordCase, onAsk }: {
  items: ResultItem[];
  onSelect: (reference: ResultRef) => void;
  compact?: boolean;
  onRecordCase?: (id: number, title: string) => void;
  onAsk?: (reference: ResultRef, title: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-3" aria-label="成果列表">
      {items.map((item) => {
        const meta = KIND_META[item.ref.kind] ?? { label: resultLabels[item.ref.kind] || item.ref.kind, icon: Boxes, hint: "" };
        const Icon = meta.icon;
        const lead = item.reading?.lead || (item.ref.kind !== "evidence" ? item.summary : undefined);
        const barColor = (item.severity && SEVERITY_BAR[item.severity.toUpperCase()]) || "bg-line-strong";
        return (
          <li
            key={`${item.ref.kind}-${item.ref.id}`}
            className="group relative overflow-hidden rounded-xl border border-line bg-surface transition hover:border-accent/40 hover:shadow-sm"
          >
            <span className={`absolute inset-y-0 left-0 w-1 ${barColor}`} aria-hidden="true" />
            <div className="pl-5 pr-4 py-4">
              {/* 类别 + 严重度 + 状态：一眼知道是什么、要不要紧、靠不靠谱 */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-canvas px-2 py-0.5 text-[12px] font-medium text-ink-2">
                  <Icon className="size-3.5 text-ink-3" />
                  {meta.label}
                </span>
                {item.severity && <SeverityBadge severity={item.severity} />}
                <StatusPill
                  label={item.reading?.status_label || resultLabels[item.verification] || item.verification}
                  tone={verificationTone[item.verification] || "idle"}
                  pulse={false}
                />
                {item.delivery_state && (
                  <span className="rounded bg-canvas px-1.5 py-0.5 text-[11px] text-ink-3">
                    交付：{resultLabels[item.delivery_state] || item.delivery_state}
                  </span>
                )}
                <span className="ml-auto text-[11px] text-ink-3">#{item.ref.id}</span>
              </div>

              {/* 标题 */}
              <button
                className="mt-2 block w-full text-left text-[15px] font-semibold leading-6 text-ink transition hover:text-accent"
                onClick={() => onSelect(item.ref)}
              >
                {item.title}
              </button>

              {/* 这意味着什么：通俗一句话（非证据类渲染 Markdown，证据摘要保持纯文本） */}
              {lead && (
                item.ref.kind === "evidence" ? (
                  <p className="mt-1.5 text-[13px] leading-6 text-ink-2">
                    {item.reading?.description_basis && (
                      <span className="mr-1 text-ink-3">{evidenceBasisLabels[item.reading.description_basis]}</span>
                    )}
                    {lead}
                  </p>
                ) : (
                  <ResultCardMarkdown content={lead} compact={compact} />
                )
              )}

              {/* 位置 */}
              {item.target && (
                <code className="mt-2 inline-block max-w-full truncate rounded bg-canvas px-2 py-0.5 font-mono text-[12px] text-ink-2">
                  {addressLabel(item.target)}
                </code>
              )}

              {/* 不靠谱原因（若有），弱化显示 */}
              {item.reading?.status_reason && (
                <p className="mt-1.5 text-[12px] leading-5 text-ink-3">{item.reading.status_reason}</p>
              )}

              {/* 底部：来源/时间 + 操作 */}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/70 pt-3 text-[12px] text-ink-3">
                <ResultSourceLinks sources={item.sources} compact />
                <time dateTime={item.occurred_at}>
                  {new Date(item.occurred_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}
                </time>
                <div className="ml-auto flex items-center gap-1.5">
                  {onAsk && (
                    <Button variant="ghost" size="sm" onClick={() => onAsk(item.ref, item.title)} title="让 Copilot 用大白话解释这条成果">
                      <MessageCircleQuestion />
                      问 Copilot
                    </Button>
                  )}
                  {onRecordCase && item.ref.kind === "case" && (
                    <Button size="sm" variant="ghost" onClick={() => onRecordCase(Number(item.ref.id), item.title)}>
                      记录验证结论
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => onSelect(item.ref)}>
                    {compact ? "查看摘要" : "查看详情"}
                    <ArrowUpRight />
                  </Button>
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
