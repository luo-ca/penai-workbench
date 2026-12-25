import type { WorkTimelineFinding } from "../../api/chat";
import { resultLabels, type ResultItem } from "../../api/results";
import { resultIdentity } from "./turnResults";

export interface FindingPresentation {
  title: string;
  summary: string;
  bodyWithoutTech: string;
  technicalDetailsMd?: string;
  hasTechnicalDetails: boolean;
  vulnType?: string;
  entrypoint?: string;
  parameter?: string;
  proofStateLabel?: string;
  caseId?: number;
  exploitContract?: unknown;
}

const TECH_DETAILS_HEADING_RE = /(?:^|\n)#{1,6}\s*技术细节\s*(?:\n|$)/;

const SECTION_HEADINGS = [
  "漏洞来源",
  "漏洞产生点",
  "漏洞发现过程",
  "漏洞详细描述",
] as const;

type ContractSectionName = (typeof SECTION_HEADINGS)[number];

const GENERIC_FINDING_TYPES = new Set([
  "VULNERABILITY",
  "EXPLOIT_RESULT",
  "NOTE",
]);

const PROOF_STATE_LABELS: Record<string, string> = {
  IMPACT_PROVEN: "影响已证明",
  REPRODUCED: "已复现",
  OBSERVED: "已有观察",
  VERIFIED: "已验证",
  PENDING: "待验证",
  UNTESTED: "未验证",
};

const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  INFO: 4,
};

const EXCLUDED_CASE_VERIFICATIONS = new Set([
  "REFUTED",
  "INVALIDATED",
  "DUPLICATE",
]);

export interface FinishedVulnerabilityCard {
  key: string;
  severity: string;
  title: string;
  vulnType?: string;
  proofStateLabel?: string;
  summary: string;
  entrypoint?: string;
  parameter?: string;
  hasTechnicalDetails: boolean;
  selectionKey: string;
  resultItem?: ResultItem;
  finding?: WorkTimelineFinding;
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function parsePositiveInt(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) && value > 0 ? value : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return undefined;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

function stripMarkdown(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/_([^_\n]+)_/g, "$1")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripMarkdownLine(line: string): string {
  return stripMarkdown(line).replace(/^[#*\-\s:：]+/, "").trim();
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

function firstSentence(text: string): string {
  const cleaned = stripMarkdown(text);
  if (!cleaned) return "";
  const match = cleaned.match(/^(.+?[。！？!?；;])(?:\s|$)/);
  return (match?.[1] ?? cleaned).trim();
}

function splitTechnicalDetails(content: string): {
  bodyWithoutTech: string;
  technicalDetailsMd?: string;
} {
  const match = TECH_DETAILS_HEADING_RE.exec(content);
  if (!match || match.index == null) {
    return { bodyWithoutTech: content.trim() };
  }
  const bodyWithoutTech = content.slice(0, match.index).trim();
  const techRaw = content.slice(match.index + match[0].length).trim();
  return {
    bodyWithoutTech,
    technicalDetailsMd: techRaw || undefined,
  };
}

function parseContractSections(bodyWithoutTech: string): {
  sections: Partial<Record<ContractSectionName, string>>;
  isContractTemplate: boolean;
} {
  const headingRe = /^#{1,6}\s*(漏洞来源|漏洞产生点|漏洞发现过程|漏洞详细描述)\s*(?:[:：]\s*(.*))?$/gm;
  const matches: Array<{
    name: ContractSectionName;
    start: number;
    contentStart: number;
    inlineRest: string;
  }> = [];

  for (let m = headingRe.exec(bodyWithoutTech); m !== null; m = headingRe.exec(bodyWithoutTech)) {
    const name = m[1] as ContractSectionName;
    matches.push({
      name,
      start: m.index,
      contentStart: m.index + m[0].length,
      inlineRest: (m[2] ?? "").trim(),
    });
  }

  if (matches.length === 0) {
    return { sections: {}, isContractTemplate: false };
  }

  const sections: Partial<Record<ContractSectionName, string>> = {};
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : bodyWithoutTech.length;
    const slice = bodyWithoutTech.slice(current.contentStart, nextStart).trim();
    const combined = [current.inlineRest, slice].filter(Boolean).join("\n").trim();
    if (combined) {
      sections[current.name] = combined;
    }
  }

  return {
    sections,
    isContractTemplate: matches.some(
      (item) => item.name === "漏洞来源" || item.name === "漏洞详细描述" || item.name === "漏洞产生点",
    ),
  };
}

function extractDirectEffectFromDetail(detailSection?: string): string {
  if (!detailSection) return "";
  const match = detailSection.match(/已观测到的直接安全影响为[：:]\s*([\s\S]+)/);
  if (match?.[1]) {
    return stripMarkdown(match[1]);
  }
  return stripMarkdown(detailSection);
}

/**
 * 将时间线中的 Finding 原始内容与元数据解析为对话流卡片和右侧阅读器所需的精简结构化数据。
 */
export function extractFindingPresentation(finding: WorkTimelineFinding): FindingPresentation {
  const metadata = (finding.metadata && typeof finding.metadata === "object"
    ? finding.metadata
    : {}) as Record<string, unknown>;

  const rawContent = String(finding.content || "").trim();
  const { bodyWithoutTech, technicalDetailsMd } = splitTechnicalDetails(rawContent);
  const { sections, isContractTemplate } = parseContractSections(bodyWithoutTech);

  const caseId =
    parsePositiveInt(finding.security_case_id) ?? parsePositiveInt(metadata.case_id);

  const rawType = String(finding.type || "").trim();
  const vulnType =
    nonEmptyString(metadata.vuln_type) ??
    nonEmptyString(metadata.class_id) ??
    nonEmptyString(metadata.candidate_type) ??
    (rawType && !GENERIC_FINDING_TYPES.has(rawType.toUpperCase()) ? rawType : undefined);

  const entrypoint =
    nonEmptyString(metadata.entrypoint) ??
    nonEmptyString(metadata.location) ??
    nonEmptyString(metadata.url) ??
    nonEmptyString(metadata.target);

  const parameter = nonEmptyString(metadata.parameter);

  const rawProofState = (
    nonEmptyString(finding.verification_state) ?? nonEmptyString(metadata.proof_state)
  )?.toUpperCase();
  const proofStateLabel = finding.is_dead_end
    ? "已判定死路"
    : rawProofState
      ? PROOF_STATE_LABELS[rawProofState]
      : undefined;

  const exploitContract =
    metadata.exploit_contract !== undefined
      ? metadata.exploit_contract
      : metadata.payload_contract;

  const hasTechnicalDetails = Boolean(
    technicalDetailsMd || exploitContract !== undefined || caseId !== undefined,
  );

  let title = nonEmptyString(metadata.title);
  let titleFromFirstLine = false;
  let restAfterFirstLine = "";
  if (!title) {
    if (!isContractTemplate) {
      const lines = bodyWithoutTech.split(/\r?\n/);
      const firstLineIdx = lines.findIndex((line) => Boolean(stripMarkdownLine(line)));
      if (firstLineIdx >= 0) {
        title = truncateText(stripMarkdownLine(lines[firstLineIdx]), 96);
        titleFromFirstLine = true;
        restAfterFirstLine = lines.slice(firstLineIdx + 1).join("\n").trim();
      }
    } else {
      const synthesized = [vulnType, entrypoint].filter(Boolean).join(" · ");
      const pointSentence = sections["漏洞产生点"] ? firstSentence(sections["漏洞产生点"]) : "";
      const detailSentence = sections["漏洞详细描述"] ? firstSentence(sections["漏洞详细描述"]) : "";
      const candidateTitle = synthesized || pointSentence || detailSentence;
      if (candidateTitle && candidateTitle !== "漏洞来源") {
        title = truncateText(candidateTitle, 96);
      }
    }
  }
  if (!title) {
    title = rawType || "安全发现";
  }

  let rawSummary = "";
  if (sections["漏洞详细描述"]) {
    rawSummary = extractDirectEffectFromDetail(sections["漏洞详细描述"]);
  }
  if (!rawSummary) {
    rawSummary =
      nonEmptyString(metadata.direct_effect) ??
      (sections["漏洞产生点"] ? stripMarkdown(sections["漏洞产生点"]) : "") ??
      "";
  }
  if (!rawSummary && bodyWithoutTech) {
    const sourceForSummary = titleFromFirstLine ? restAfterFirstLine : bodyWithoutTech;
    if (sourceForSummary) {
      rawSummary = stripMarkdown(sourceForSummary);
    }
  }

  let summary = rawSummary ? truncateText(rawSummary, 180) : "";
  if (summary && summary === title) {
    summary = "";
  }

  return {
    title,
    summary,
    bodyWithoutTech,
    technicalDetailsMd,
    hasTechnicalDetails,
    vulnType,
    entrypoint,
    parameter,
    proofStateLabel,
    caseId,
    exploitContract,
  };
}

function containsRawContractLeak(text: string): boolean {
  return (
    /exploit_contract|payload_contract|success_oracle/i.test(text) ||
    /##\s*(?:技术细节|漏洞来源|漏洞产生点|漏洞发现过程)/.test(text)
  );
}

/**
 * 安全提炼 ResultItem(case) 的精简影响摘要，严禁回退倾倒原始四节契约或技术细节字段。
 */
export function extractCaseItemSummary(
  item: ResultItem,
  matchedFinding?: WorkTimelineFinding,
): string {
  const readingLead = nonEmptyString(item.reading?.lead);
  if (readingLead && !containsRawContractLeak(readingLead)) {
    const clean = truncateText(stripMarkdown(readingLead), 180);
    if (clean && clean !== item.title) return clean;
  }

  if (matchedFinding) {
    const matchedSummary = extractFindingPresentation(matchedFinding).summary;
    if (matchedSummary && !containsRawContractLeak(matchedSummary) && matchedSummary !== item.title) {
      return matchedSummary;
    }
  }

  const rawSummary = nonEmptyString(item.summary);
  if (!rawSummary) return "";

  const { bodyWithoutTech } = splitTechnicalDetails(rawSummary);
  const { sections, isContractTemplate } = parseContractSections(bodyWithoutTech);

  if (sections["漏洞详细描述"]) {
    const detailSummary = extractDirectEffectFromDetail(sections["漏洞详细描述"]);
    if (detailSummary && !containsRawContractLeak(detailSummary)) {
      const clean = truncateText(detailSummary, 180);
      return clean === item.title ? "" : clean;
    }
    return "";
  }

  if (isContractTemplate || containsRawContractLeak(bodyWithoutTech)) {
    return "";
  }

  const clean = truncateText(stripMarkdown(bodyWithoutTech), 180);
  return clean && clean !== item.title ? clean : "";
}

function resolveProofStateLabel(
  rawState: unknown,
  fallback?: string,
): string | undefined {
  const key = nonEmptyString(rawState)?.toUpperCase();
  if (!key) return fallback;
  return PROOF_STATE_LABELS[key] ?? resultLabels[key] ?? fallback;
}

function dedupeFindingsForCaseFallback(
  findings: WorkTimelineFinding[],
): WorkTimelineFinding[] {
  const deduped: WorkTimelineFinding[] = [];
  const caseIndex = new Map<number, number>();
  for (const finding of findings) {
    const metadata =
      finding.metadata && typeof finding.metadata === "object"
        ? (finding.metadata as Record<string, unknown>)
        : {};
    const caseId =
      parsePositiveInt(finding.security_case_id) ?? parsePositiveInt(metadata.case_id);
    if (!caseId) {
      deduped.push(finding);
      continue;
    }
    const existingIdx = caseIndex.get(caseId);
    if (existingIdx === undefined) {
      caseIndex.set(caseId, deduped.length);
      deduped.push(finding);
      continue;
    }
    if (
      String(finding.type || "").toUpperCase() === "VULNERABILITY" &&
      String(deduped[existingIdx].type || "").toUpperCase() !== "VULNERABILITY"
    ) {
      deduped[existingIdx] = finding;
    }
  }
  return deduped;
}

/**
 * 汇总任务结束后展示在目标达成上方的漏洞卡片数据：
 * 优先使用已归档的 case 成果（并结合时间线 finding 补全漏洞类型、入口与精简摘要），
 * 若暂无 case 成果则安全回退到时间线内的漏洞类 finding。
 */
export function collectFinishedVulnerabilities(
  items: ResultItem[],
  findings: WorkTimelineFinding[],
  workId?: number,
): FinishedVulnerabilityCard[] {
  const findingByCaseId = new Map<number, WorkTimelineFinding>();
  for (const finding of findings) {
    if (finding.is_dead_end) continue;
    const metadata =
      finding.metadata && typeof finding.metadata === "object"
        ? (finding.metadata as Record<string, unknown>)
        : {};
    const caseId =
      parsePositiveInt(finding.security_case_id) ?? parsePositiveInt(metadata.case_id);
    if (!caseId) continue;
    const prev = findingByCaseId.get(caseId);
    if (
      !prev ||
      (String(finding.type || "").toUpperCase() === "VULNERABILITY" &&
        String(prev.type || "").toUpperCase() !== "VULNERABILITY")
    ) {
      findingByCaseId.set(caseId, finding);
    }
  }

  const caseItems = items.filter(
    (item) =>
      item.ref.kind === "case" &&
      !EXCLUDED_CASE_VERIFICATIONS.has(String(item.verification || "").toUpperCase()),
  );

  let cards: FinishedVulnerabilityCard[];
  if (caseItems.length > 0) {
    cards = caseItems.map((item) => {
      const caseId = parsePositiveInt(item.ref.id);
      const matched = caseId ? findingByCaseId.get(caseId) : undefined;
      const matchedPresentation = matched ? extractFindingPresentation(matched) : undefined;
      const severity = String(item.severity || matched?.severity || "INFO").toUpperCase();
      const identity = resultIdentity(item.ref);
      const proofStateLabel = resolveProofStateLabel(
        item.proof_state ?? item.verification,
        matchedPresentation?.proofStateLabel,
      );
      return {
        key: identity,
        severity,
        title: item.title,
        vulnType: matchedPresentation?.vulnType,
        proofStateLabel,
        summary: extractCaseItemSummary(item, matched),
        entrypoint: matchedPresentation?.entrypoint ?? nonEmptyString(item.target),
        parameter: matchedPresentation?.parameter,
        hasTechnicalDetails: matchedPresentation?.hasTechnicalDetails ?? true,
        selectionKey: `result:${identity}`,
        resultItem: item,
        finding: matched,
      };
    });
  } else {
    const eligible = findings.filter((f) => {
      if (f.is_dead_end) return false;
      const upperType = String(f.type || "").toUpperCase();
      return (
        upperType === "VULNERABILITY" ||
        upperType === "EXPLOIT_RESULT" ||
        f.security_case_id != null
      );
    });
    const deduped = dedupeFindingsForCaseFallback(eligible);
    cards = deduped.map((finding) => {
      const presentation = extractFindingPresentation(finding);
      return {
        key: `finding-${finding.id}`,
        severity: String(finding.severity || "INFO").toUpperCase(),
        title: presentation.title,
        vulnType: presentation.vulnType,
        proofStateLabel: presentation.proofStateLabel,
        summary: presentation.summary,
        entrypoint: presentation.entrypoint,
        parameter: presentation.parameter,
        hasTechnicalDetails: presentation.hasTechnicalDetails,
        selectionKey: workId != null ? `finding:${workId}:${finding.id}` : `finding:${finding.id}`,
        finding,
      };
    });
  }

  return cards
    .map((card, index) => ({ card, index }))
    .sort((a, b) => {
      const rankA = SEVERITY_ORDER[a.card.severity] ?? 99;
      const rankB = SEVERITY_ORDER[b.card.severity] ?? 99;
      return rankA !== rankB ? rankA - rankB : a.index - b.index;
    })
    .map(({ card }) => card);
}
