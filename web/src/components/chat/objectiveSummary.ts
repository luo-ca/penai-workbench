export interface ObjectiveSummaryStep {
  index: number;
  headline?: string;
  isCodeHeadline?: boolean;
  detail: string;
}

export interface ParsedObjectiveSummary {
  mode: "structured" | "markdown";
  lead?: string;
  sectionLabel?: string;
  steps: ObjectiveSummaryStep[];
  markdown: string;
}

interface Marker {
  index: number;
  end: number;
  num: number;
}

const CIRCLED_NUMS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫";

const CN_DIGIT_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

function parseChineseOrArabicNum(token: string): number | undefined {
  if (/^\d+$/.test(token)) {
    const n = Number(token);
    return Number.isSafeInteger(n) && n > 0 ? n : undefined;
  }
  if (token in CN_DIGIT_MAP) return CN_DIGIT_MAP[token];
  if (token.startsWith("十") && token.length === 2 && token[1] in CN_DIGIT_MAP) {
    return 10 + CN_DIGIT_MAP[token[1]];
  }
  return undefined;
}

function hasExplicitMarkdownStructure(text: string): boolean {
  return (
    /\r?\n\s*\r?\n/.test(text) ||
    /(?:^|\r?\n)\s*(?:[-*+]|\d+[.)、]|#{1,6})\s+/.test(text)
  );
}

/**
 * 标出字符串中处于反引号或嵌套圆/花括号内部的索引位置。
 * 返回两个布尔数组：inBacktick[i] 与 parenDepth[i]（不包含编号自身外层括号）。
 */
function scanCodeAndParens(text: string): {
  inBacktick: boolean[];
  parenDepth: number[];
} {
  const n = text.length;
  const inBacktick = new Array<boolean>(n).fill(false);
  const parenDepth = new Array<number>(n).fill(0);
  let backtick = false;
  let depth = 0;

  for (let i = 0; i < n; i += 1) {
    const ch = text[i];
    if (ch === "`") {
      inBacktick[i] = true;
      backtick = !backtick;
      parenDepth[i] = depth;
      continue;
    }
    inBacktick[i] = backtick;
    if (!backtick) {
      if (ch === "(" || ch === "（") {
        parenDepth[i] = depth;
        depth += 1;
        continue;
      }
      if ((ch === ")" || ch === "）") && depth > 0) {
        depth -= 1;
      }
    }
    parenDepth[i] = depth;
  }

  return { inBacktick, parenDepth };
}

function selectSequentialMarkers(candidates: Marker[]): Marker[] {
  let best: Marker[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    if (candidates[i].num !== 1) continue;
    const seq: Marker[] = [candidates[i]];
    let expected = 2;
    for (let j = i + 1; j < candidates.length; j += 1) {
      if (candidates[j].index < seq[seq.length - 1].end) continue;
      if (candidates[j].num === expected) {
        seq.push(candidates[j]);
        expected += 1;
      }
    }
    if (seq.length > best.length) {
      best = seq;
    }
  }
  return best.length >= 2 ? best : [];
}

function findSequentialInlineMarkers(text: string): Marker[] {
  const { inBacktick, parenDepth } = scanCodeAndParens(text);

  // 1. 括号数字: (1) / （1）
  {
    const re = /[（(]\s*(\d+)\s*[)）]/g;
    const candidates: Marker[] = [];
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const idx = m.index;
      if (inBacktick[idx] || parenDepth[idx] > 0) continue;
      if (idx > 0 && /[A-Za-z0-9_.]/.test(text[idx - 1])) continue;
      const num = Number(m[1]);
      if (num >= 1 && num <= 30) {
        candidates.push({ index: idx, end: idx + m[0].length, num });
      }
    }
    const seq = selectSequentialMarkers(candidates);
    if (seq.length >= 2) return seq;
  }

  // 2. 圈号数字: ① ② ③
  {
    const candidates: Marker[] = [];
    for (let i = 0; i < text.length; i += 1) {
      if (inBacktick[i] || parenDepth[i] > 0) continue;
      const pos = CIRCLED_NUMS.indexOf(text[i]);
      if (pos >= 0) {
        candidates.push({ index: i, end: i + 1, num: pos + 1 });
      }
    }
    const seq = selectSequentialMarkers(candidates);
    if (seq.length >= 2) return seq;
  }

  // 3. 右括号数字: 1) / 1）
  {
    const re = /(\d+)\s*[)）]/g;
    const candidates: Marker[] = [];
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const idx = m.index;
      if (inBacktick[idx] || parenDepth[idx] > 0) continue;
      if (idx > 0 && !/[，,。；;：:\s]/.test(text[idx - 1])) continue;
      const num = Number(m[1]);
      if (num >= 1 && num <= 30) {
        candidates.push({ index: idx, end: idx + m[0].length, num });
      }
    }
    const seq = selectSequentialMarkers(candidates);
    if (seq.length >= 2) return seq;
  }

  // 4. 行内序号: 1. / 1、 （避开 IP 与版本号如 192.168.215.2 / 7.3.22）
  {
    const re = /(\d+)([.、])/g;
    const candidates: Marker[] = [];
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const idx = m.index;
      const end = idx + m[0].length;
      if (inBacktick[idx] || parenDepth[idx] > 0) continue;
      if (idx > 0 && !/[。；;：\s]/.test(text[idx - 1])) continue;
      if (idx > 0 && /\s/.test(text[idx - 1]) && idx >= 2 && /[0-9.]/.test(text[idx - 2])) {
        continue;
      }
      if (m[2] === "." && end < text.length && /[\d.]/.test(text[end])) continue;
      const num = Number(m[1]);
      if (num >= 1 && num <= 30) {
        candidates.push({ index: idx, end, num });
      }
    }
    const seq = selectSequentialMarkers(candidates);
    if (seq.length >= 2) return seq;
  }

  // 5. 中文步骤词: 第一步 / 步骤1 / 阶段1
  {
    const re = /(?:第([一二三四五六七八九十]+|\d+)步|(?:步骤|阶段)\s*(\d+))\s*[：:、.]?/g;
    const candidates: Marker[] = [];
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const idx = m.index;
      if (inBacktick[idx] || parenDepth[idx] > 0) continue;
      const num = parseChineseOrArabicNum(m[1] || m[2] || "");
      if (num && num >= 1 && num <= 30) {
        candidates.push({ index: idx, end: idx + m[0].length, num });
      }
    }
    const seq = selectSequentialMarkers(candidates);
    if (seq.length >= 2) return seq;
  }

  return [];
}

function findTopLevelDashIndex(body: string): { index: number; length: number } | null {
  const { inBacktick, parenDepth } = scanCodeAndParens(body);
  for (let i = 0; i < body.length; i += 1) {
    if (inBacktick[i] || parenDepth[i] > 0) continue;
    if (body.startsWith("——", i)) {
      return { index: i, length: 2 };
    }
    if (body[i] === "—" && i > 0 && /\s/.test(body[i - 1]) && i + 1 < body.length && /\s/.test(body[i + 1])) {
      return { index: i, length: 1 };
    }
  }
  return null;
}

function splitStepHeadline(body: string): {
  headline?: string;
  isCodeHeadline?: boolean;
  detail: string;
} {
  const cleaned = body.trim();
  const dash = findTopLevelDashIndex(cleaned);
  if (dash) {
    const head = cleaned.slice(0, dash.index).trim();
    const tail = cleaned.slice(dash.index + dash.length).trim();
    if (head && tail && head.length <= 120 && !head.includes("。")) {
      const isCodeHeadline =
        /^(?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|SSH|HTTP|TCP|UDP|CURL)\b/i.test(head) ||
        /(?:^|\s)\/[A-Za-z0-9_.-]/.test(head);
      return { headline: head, isCodeHeadline, detail: tail };
    }
  }

  const colonMatch = cleaned.match(/^([^：:\n]{2,28})[：:]\s*(.+)$/);
  if (colonMatch) {
    const head = colonMatch[1].trim();
    const tail = colonMatch[2].trim();
    if (
      head &&
      tail &&
      !/https?:\/\/|^(?:GET|POST|PUT|DELETE|PATCH)\b|\/|`|\(|（/i.test(head)
    ) {
      return { headline: head, isCodeHeadline: false, detail: tail };
    }
  }

  return { detail: cleaned };
}

function splitPrefixLeadAndLabel(prefix: string): {
  lead?: string;
  sectionLabel?: string;
} {
  const trimmed = prefix.trim();
  if (!trimmed) return {};
  const labelMatch = trimmed.match(
    /((?:(?:攻击|利用|验证|渗透)?链路|关键步骤|执行步骤|验证步骤|复现步骤|主要步骤|步骤|过程|路径))\s*[：:]\s*$/,
  );
  if (labelMatch && labelMatch.index !== undefined) {
    const lead = trimmed.slice(0, labelMatch.index).trim();
    return {
      lead: lead || undefined,
      sectionLabel: labelMatch[1],
    };
  }
  return { lead: trimmed.replace(/[：:]\s*$/, "").trim() || undefined };
}

function splitTopLevelBy(text: string, delimiterRe: RegExp): string[] {
  const { inBacktick, parenDepth } = scanCodeAndParens(text);
  const parts: string[] = [];
  let start = 0;

  const re = new RegExp(delimiterRe.source, "g");
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const idx = m.index;
    if (inBacktick[idx] || parenDepth[idx] > 0) continue;
    parts.push(text.slice(start, idx).trim());
    start = idx + m[0].length;
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

/**
 * 将单段挤在一起的目标达成摘要智能拆分为「总括结论 + 有序步骤列表」，
 * 若原文已包含清晰的多行 Markdown 结构或本身为简洁短句，则保留 markdown 模式渲染。
 */
export function parseObjectiveSummary(raw?: string | null): ParsedObjectiveSummary {
  const text = String(raw || "").trim();
  if (!text) {
    return { mode: "markdown", steps: [], markdown: "" };
  }

  if (hasExplicitMarkdownStructure(text)) {
    return { mode: "markdown", steps: [], markdown: text };
  }

  const markers = findSequentialInlineMarkers(text);
  if (markers.length >= 2) {
    const prefix = text.slice(0, markers[0].index);
    const { lead, sectionLabel } = splitPrefixLeadAndLabel(prefix);
    const steps: ObjectiveSummaryStep[] = [];

    for (let i = 0; i < markers.length; i += 1) {
      const current = markers[i];
      const nextStart = i + 1 < markers.length ? markers[i + 1].index : text.length;
      const body = text
        .slice(current.end, nextStart)
        .trim()
        .replace(/[；;]+$/, "")
        .trim();
      if (!body) continue;
      const parsedStep = splitStepHeadline(body);
      steps.push({
        index: steps.length + 1,
        ...parsedStep,
      });
    }

    if (steps.length >= 2) {
      return {
        mode: "structured",
        lead,
        sectionLabel,
        steps,
        markdown: text,
      };
    }
  }

  // 兜底 1：长文本按顶层分号拆解
  if (text.length >= 120) {
    const semiParts = splitTopLevelBy(text, /[；;]\s*/);
    if (semiParts.length >= 3 && semiParts.every((p) => p.length >= 12)) {
      let lead: string | undefined;
      let sectionLabel: string | undefined;
      const stepSources = [...semiParts];

      const first = stepSources[0];
      const periodIdx = first.indexOf("。");
      if (periodIdx > 0 && periodIdx < first.length - 1) {
        const prefix = first.slice(0, periodIdx + 1);
        const rest = first.slice(periodIdx + 1).trim();
        const extracted = splitPrefixLeadAndLabel(prefix);
        lead = extracted.lead;
        sectionLabel = extracted.sectionLabel;
        stepSources[0] = rest;
      } else {
        const colonIdx = first.search(/[：:](?!\/\/)/);
        if (colonIdx > 0 && colonIdx < first.length - 8) {
          const extracted = splitPrefixLeadAndLabel(first.slice(0, colonIdx + 1));
          if (extracted.lead || extracted.sectionLabel) {
            lead = extracted.lead;
            sectionLabel = extracted.sectionLabel;
            stepSources[0] = first.slice(colonIdx + 1).trim();
          }
        }
      }

      const steps: ObjectiveSummaryStep[] = stepSources
        .map((part) => part.replace(/[；;]+$/, "").trim())
        .filter(Boolean)
        .map((part, idx) => ({
          index: idx + 1,
          ...splitStepHeadline(part),
        }));

      if (steps.length >= 2) {
        return {
          mode: "structured",
          lead,
          sectionLabel,
          steps,
          markdown: text,
        };
      }
    }
  }

  // 兜底 2：超长文本按中文句号分段
  if (text.length >= 160) {
    const sentences = splitTopLevelBy(text, /。+/);
    if (sentences.length >= 3 && sentences.every((s) => s.length >= 10)) {
      const lead = `${sentences[0]}。`;
      const steps: ObjectiveSummaryStep[] = sentences.slice(1).map((s, idx) => ({
        index: idx + 1,
        ...splitStepHeadline(`${s}。`),
      }));
      return {
        mode: "structured",
        lead,
        steps,
        markdown: text,
      };
    }
  }

  return { mode: "markdown", steps: [], markdown: text };
}
