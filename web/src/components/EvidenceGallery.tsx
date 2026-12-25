import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import api from "../api/client";
import { apiFileErrorMessage } from "../api/errors";
import type { ReportScreenshot } from "../api/types";
import { Button, Modal, Skeleton, StatusPill } from "../ui";
import { fmtTime } from "../ui/format";
import { EvidenceAccessContext } from "./EvidenceAccessContext";
import EvidenceAddress from "./EvidenceAddress";
import ReportEvidenceImage from "./ReportEvidenceImage";

interface EvidenceGroup {
  key: string;
  screenshots: ReportScreenshot[];
}

function groupResponsePages(screenshots: ReportScreenshot[]): EvidenceGroup[] {
  const groups: EvidenceGroup[] = [];
  const paged = new Map<string, EvidenceGroup>();

  screenshots.forEach((screenshot, index) => {
    const isPagedResponse =
      ["HTTP_RESPONSE_RENDER", "TERMINAL_OUTPUT_RENDER", "ACTION_RECEIPT_RENDER"].includes(
        screenshot.capture_type,
      ) &&
      (screenshot.page_count || 0) > 1 &&
      screenshot.page_index != null &&
      screenshot.source_action_id != null;
    if (!isPagedResponse) {
      groups.push({ key: `screenshot:${screenshot.id}:${index}`, screenshots: [screenshot] });
      return;
    }

    const key = [
      screenshot.source_action_id,
      screenshot.capture_type,
      screenshot.page_count,
      screenshot.page_url || "",
      screenshot.page_set_sha256 || "",
      screenshot.scope || "",
    ].join(":");
    const existing = paged.get(key);
    if (existing) {
      existing.screenshots.push(screenshot);
    } else {
      const group = { key: `response:${key}`, screenshots: [screenshot] };
      paged.set(key, group);
      groups.push(group);
    }
  });

  for (const group of groups) {
    group.screenshots.sort((left, right) => (left.page_index || 1) - (right.page_index || 1));
  }
  return groups;
}

const CAPTURE_LABELS: Record<string, string> = {
  LIVE_BROWSER_SCREENSHOT: "浏览器现场",
  LIVE_TERMINAL_SCREENSHOT: "终端现场",
  URL_SCREENSHOT: "页面结果",
  HTTP_RESPONSE_RENDER: "响应离线渲染",
  IMAGE_ARTIFACT: "图片附件",
  ACTION_RECEIPT_RENDER: "执行回执渲染（非现场截图）",
  TERMINAL_OUTPUT_RENDER: "终端/协议回执渲染（非现场截图）",
};
const RECEIPT_TYPES = new Set(["ACTION_RECEIPT_RENDER", "TERMINAL_OUTPUT_RENDER"]);

function LightboxSlideImage({
  taskId,
  screenshot,
  cachedSrc,
  mediaUrl,
  originalSize,
}: {
  taskId: number;
  screenshot: ReportScreenshot;
  cachedSrc?: string;
  mediaUrl?: string;
  originalSize: boolean;
}) {
  const access = useContext(EvidenceAccessContext);
  const [src, setSrc] = useState(cachedSrc || "");
  const [failed, setFailed] = useState("");
  const [forceFetch, setForceFetch] = useState(false);

  useEffect(() => {
    setForceFetch(false);
  }, [screenshot.id, cachedSrc]);

  useEffect(() => {
    if (cachedSrc && !forceFetch) {
      setSrc(cachedSrc);
      setFailed("");
      return;
    }
    let active = true;
    let objectUrl = "";
    setSrc("");
    setFailed("");
    api
      .get(
        mediaUrl ||
          screenshot.media_url ||
          access?.reportMediaUrl(taskId, screenshot.id) ||
          `/api/tasks/${taskId}/report/media/${screenshot.id}`,
        { responseType: "blob" },
      )
      .then(({ data }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(data);
        setSrc(objectUrl);
      })
      .catch(async (cause) => {
        const reason = await apiFileErrorMessage(cause, "截图文件不可用");
        if (active) setFailed(reason);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [cachedSrc, forceFetch, mediaUrl, screenshot.media_url, screenshot.id, taskId, access]);

  if (failed) {
    return (
      <div className="evidence-gap" role="alert">
        <span>{failed}</span>
      </div>
    );
  }
  if (!src) return <Skeleton className="h-[360px] w-full" />;
  return (
    <img
      src={src}
      alt={screenshot.caption}
      onError={() => {
        if (cachedSrc && !forceFetch) {
          setForceFetch(true);
        } else {
          setFailed("截图加载失败");
        }
      }}
      className={originalSize ? "max-w-none" : "mx-auto max-h-[68vh] max-w-full object-contain"}
    />
  );
}

export default function EvidenceGallery({
  taskId,
  screenshots,
  mediaUrlFor,
  anchorIds = false,
  showSourceActions = true,
}: {
  taskId: number;
  screenshots: ReportScreenshot[];
  mediaUrlFor?: (screenshot: ReportScreenshot) => string | undefined;
  anchorIds?: boolean;
  showSourceActions?: boolean;
}) {
  const groups = useMemo(() => groupResponsePages(screenshots), [screenshots]);
  const [pageByGroup, setPageByGroup] = useState<Record<string, number>>({});
  const [showReceipts, setShowReceipts] = useState(false);
  const [showCaseEvidence, setShowCaseEvidence] = useState(false);
  const [blobSrcMap, setBlobSrcMap] = useState<Record<string, string>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [originalSize, setOriginalSize] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setPageByGroup({});
    setLightboxIndex(null);
    setOriginalSize(false);
    setBlobSrcMap({});
  }, [taskId, screenshots]);

  const receiptGroups = groups.filter((group) =>
    RECEIPT_TYPES.has(group.screenshots[0].capture_type),
  );
  const caseGroups = groups.filter((group) => group.screenshots[0].scope === "case");
  const hasOnlyCaseEvidence =
    caseGroups.length > 0 && groups.every((group) => group.screenshots[0].scope === "case");
  const visibleGroups = useMemo(
    () =>
      groups.filter(
        ({ screenshots: [shot] }) =>
          (showCaseEvidence || hasOnlyCaseEvidence || anchorIds || shot.scope !== "case") &&
          (showReceipts || !RECEIPT_TYPES.has(shot.capture_type)),
      ),
    [groups, showCaseEvidence, hasOnlyCaseEvidence, anchorIds, showReceipts],
  );

  const lightboxItems = useMemo(
    () => visibleGroups.flatMap((group) => group.screenshots),
    [visibleGroups],
  );

  const handleBlobReady = useCallback((screenshotId: string, src: string) => {
    setBlobSrcMap((prev) => {
      if (src === "" && !(screenshotId in prev)) return prev;
      if (prev[screenshotId] === src) return prev;
      return { ...prev, [screenshotId]: src };
    });
  }, []);

  const handleOpenLightbox = useCallback(
    (payload: { src: string; screenshot: ReportScreenshot }, opener: HTMLButtonElement | null) => {
      openerRef.current = opener;
      handleBlobReady(payload.screenshot.id, payload.src);
      const index = lightboxItems.findIndex((item) => item.id === payload.screenshot.id);
      setOriginalSize(false);
      setLightboxIndex(index >= 0 ? index : 0);
    },
    [handleBlobReady, lightboxItems],
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        setLightboxIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      } else if (event.key === "ArrowRight") {
        setLightboxIndex((prev) =>
          prev !== null && prev < lightboxItems.length - 1 ? prev + 1 : prev,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, lightboxItems.length]);

  if (!screenshots.length) {
    return (
      <div className="evidence-empty">
        <Camera className="mr-1.5 inline size-4" /> 暂无可展示的图片证据。请求、响应和终端输出保留在对应原始取证记录中。
      </div>
    );
  }

  const activeLightboxShot =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < lightboxItems.length
      ? lightboxItems[lightboxIndex]
      : null;

  return (
    <>
      <div className="evidence-gallery">
        {caseGroups.length > 0 && !anchorIds && !hasOnlyCaseEvidence && (
          <div className="reading-note col-span-full">
            <button
              type="button"
              className="cursor-pointer text-accent"
              aria-expanded={showCaseEvidence}
              onClick={() => setShowCaseEvidence(!showCaseEvidence)}
            >
              {showCaseEvidence ? "收起" : "查看"}同案例关联图像（{caseGroups.length} 组）
            </button>
          </div>
        )}
        {receiptGroups.length > 0 && (
          <div className="reading-note col-span-full">
            <p>回执排版图由归档文本生成。核验时可查看原始回执。</p>
            <button
              type="button"
              className="cursor-pointer text-accent"
              aria-expanded={showReceipts}
              onClick={() => setShowReceipts(!showReceipts)}
            >
              {showReceipts ? "收起" : "查看"}回执排版图（{receiptGroups.length} 组，可选）
            </button>
          </div>
        )}
        {visibleGroups.map((group) => {
          const pageIndex = Math.min(pageByGroup[group.key] || 0, group.screenshots.length - 1);
          const shot = group.screenshots[pageIndex];
          const pageCount = group.screenshots.length;
          const isPaged = pageCount > 1 || (shot.page_count ?? 0) > 1;
          const missingPages = (shot.page_count ?? pageCount) > pageCount;
          const sourceActionIds = shot.source_action_ids?.length
            ? shot.source_action_ids
            : shot.source_action_id != null
              ? [shot.source_action_id]
              : [];
          const caption =
            !showSourceActions &&
            ["HTTP_RESPONSE_RENDER", "TERMINAL_OUTPUT_RENDER", "ACTION_RECEIPT_RENDER"].includes(
              shot.capture_type,
            )
              ? CAPTURE_LABELS[shot.capture_type]
              : shot.caption;
          return (
            <figure
              className={`evidence-figure${shot.capture_type === "HTTP_RESPONSE_RENDER" ? " evidence-figure--response" : ""}${isPaged ? " evidence-figure--paged" : ""}`}
              id={anchorIds ? `report-evidence-${group.screenshots[0].id}` : undefined}
              key={group.key}
            >
              {anchorIds &&
                group.screenshots.slice(1).map((page) => (
                  <span
                    className="evidence-page-anchor"
                    id={`report-evidence-${page.id}`}
                    key={page.id}
                    aria-hidden="true"
                  />
                ))}
              {isPaged && (
                <div className="evidence-page-controls" role="group" aria-label="证据图分页">
                  <span>
                    第 {shot.page_index || pageIndex + 1}/{shot.page_count || pageCount} 页
                    {missingPages && ` · 已归档 ${pageCount} 页`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="跳转到证据页"
                      className="rounded border border-line bg-canvas px-2 py-0.5 text-[11px] text-ink-2"
                      value={pageIndex}
                      onChange={(event) => {
                        const nextIndex = Number(event.target.value);
                        setPageByGroup((current) => ({ ...current, [group.key]: nextIndex }));
                      }}
                    >
                      {group.screenshots.map((page, index) => (
                        <option key={page.id} value={index}>
                          第 {page.page_index || index + 1} 页
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="cursor-pointer rounded-sm border border-line px-2 py-0.5 text-[11px] text-ink-2 transition-colors hover:border-line-strong disabled:opacity-40"
                      aria-label="上一页截图"
                      disabled={pageIndex === 0}
                      onClick={() =>
                        setPageByGroup((current) => ({ ...current, [group.key]: pageIndex - 1 }))
                      }
                    >
                      ‹ 上一页
                    </button>
                    <button
                      type="button"
                      className="cursor-pointer rounded-sm border border-line px-2 py-0.5 text-[11px] text-ink-2 transition-colors hover:border-line-strong disabled:opacity-40"
                      aria-label="下一页截图"
                      disabled={pageIndex >= pageCount - 1}
                      onClick={() =>
                        setPageByGroup((current) => ({ ...current, [group.key]: pageIndex + 1 }))
                      }
                    >
                      下一页 ›
                    </button>
                  </div>
                </div>
              )}
              <div className="evidence-image-frame">
                <ReportEvidenceImage
                  key={shot.id}
                  taskId={taskId}
                  screenshot={showSourceActions ? shot : { ...shot, caption }}
                  mediaUrl={mediaUrlFor?.(shot)}
                  onOpenLightbox={handleOpenLightbox}
                  onBlobReady={handleBlobReady}
                />
              </div>
              <figcaption>
                {(() => {
                  const figureTitle =
                    shot.presentation?.title ||
                    shot.page_title ||
                    CAPTURE_LABELS[shot.capture_type] ||
                    "图片证据";
                  const figureDesc =
                    shot.presentation?.summary?.trim() ||
                    (caption && caption !== figureTitle ? caption : "");
                  return (
                    <>
                      <strong className="line-clamp-2 break-all">{figureTitle}</strong>
                      {figureDesc && (
                        <span className="line-clamp-2 whitespace-pre-wrap break-all">
                          {figureDesc}
                        </span>
                      )}
                    </>
                  );
                })()}
              </figcaption>
              <div className="evidence-tags">
                <StatusPill
                  tone="idle"
                  label={CAPTURE_LABELS[shot.capture_type] || shot.capture_type}
                  pulse={false}
                />
                {shot.full_page && <StatusPill tone="idle" label="全页" pulse={false} />}
              </div>
              <dl className="evidence-metadata">
                {shot.identity_context && (
                  <div>
                    <dt>身份上下文</dt>
                    <dd>{shot.identity_context}</dd>
                  </div>
                )}
                {showSourceActions && (sourceActionIds.length > 0 || shot.evidence_capture_ids?.length) && (
                  <div>
                    <dt>来源动作</dt>
                    <dd>
                      {sourceActionIds.length
                        ? sourceActionIds.map((id) => `#${id}`).join(" · ")
                        : `Capture ${shot.evidence_capture_ids!.map((id) => `#${id}`).join(" · ")}`}
                    </dd>
                  </div>
                )}
                {shot.width && shot.height ? (
                  <div>
                    <dt>图像尺寸</dt>
                    <dd>
                      {shot.width} × {shot.height}
                    </dd>
                  </div>
                ) : null}
                {shot.created_at && (
                  <div>
                    <dt>捕获时间</dt>
                    <dd>{fmtTime(shot.created_at)}</dd>
                  </div>
                )}
                {shot.page_url && (
                  <div className="evidence-metadata-wide">
                    <dt>页面地址</dt>
                    <dd>
                      <EvidenceAddress value={shot.page_url} />
                    </dd>
                  </div>
                )}
              </dl>
            </figure>
          );
        })}
      </div>

      {activeLightboxShot && lightboxIndex !== null && (
        <Modal
          open={true}
          onOpenChange={(open) => {
            if (!open) {
              setLightboxIndex(null);
              requestAnimationFrame(() => openerRef.current?.focus());
            }
          }}
          title={
            activeLightboxShot.presentation?.title ||
            CAPTURE_LABELS[activeLightboxShot.capture_type] ||
            "图像证据"
          }
          description={`${lightboxIndex + 1} / ${lightboxItems.length}${activeLightboxShot.caption ? ` · ${activeLightboxShot.caption}` : ""}`}
          size="full"
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="上一张图像"
                  disabled={lightboxIndex <= 0}
                  onClick={() => setLightboxIndex(lightboxIndex - 1)}
                >
                  <ChevronLeft className="size-4" />
                  上一张
                </Button>
                <span className="font-mono text-xs text-ink-2">
                  {lightboxIndex + 1} / {lightboxItems.length}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="下一张图像"
                  disabled={lightboxIndex >= lightboxItems.length - 1}
                  onClick={() => setLightboxIndex(lightboxIndex + 1)}
                >
                  下一张
                  <ChevronRight className="size-4" />
                </Button>
              </div>
              <Button size="sm" onClick={() => setOriginalSize(!originalSize)}>
                {originalSize ? (
                  <>
                    <Minimize2 className="size-3.5" />
                    适应宽度
                  </>
                ) : (
                  <>
                    <Maximize2 className="size-3.5" />
                    原始尺寸
                  </>
                )}
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="overflow-auto rounded-lg border border-line bg-canvas p-3">
              <LightboxSlideImage
                taskId={taskId}
                screenshot={activeLightboxShot}
                cachedSrc={blobSrcMap[activeLightboxShot.id]}
                mediaUrl={mediaUrlFor?.(activeLightboxShot)}
                originalSize={originalSize}
              />
            </div>
            <dl className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-ink-3">图像类型</dt>
                <dd className="mt-1 font-medium text-ink">
                  {CAPTURE_LABELS[activeLightboxShot.capture_type] || activeLightboxShot.capture_type}
                </dd>
              </div>
              {showSourceActions && (
                <div>
                  <dt className="text-ink-3">来源动作</dt>
                  <dd className="mt-1 font-mono text-ink">
                    {activeLightboxShot.source_action_id != null
                      ? `#${activeLightboxShot.source_action_id}`
                      : "未关联"}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-ink-3">页面地址</dt>
                <dd className="mt-1 break-all text-ink-2">
                  {activeLightboxShot.page_url ? (
                    <EvidenceAddress value={activeLightboxShot.page_url} />
                  ) : (
                    "未记录"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">SHA-256</dt>
                <dd className="mt-1 break-all font-mono text-[11px] text-ink-3">
                  {activeLightboxShot.sha256}
                </dd>
              </div>
            </dl>
          </div>
        </Modal>
      )}
    </>
  );
}
