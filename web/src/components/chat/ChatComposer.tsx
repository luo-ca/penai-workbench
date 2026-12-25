import { useEffect, useRef } from "react";
import { ArrowUp, Clock, Paperclip, Play, Square, X } from "lucide-react";
import { SimpleSelect, Spinner, toast } from "../../ui";
import { apiErrorMessage } from "../../api/errors";
import {
  deleteAttachment,
  type MessageExecutionMode,
  type QueuedWorkMessage,
  type WorkBootstrap,
} from "../../api/chat";
import { resultLabels } from "../../api/results";
import type { ChatDraft } from "../../context/ChatDrafts";
import ProjectLink from "./ProjectLink";

export type FixedComposerProject = string | { id?: number; name: string };

export default function ChatComposer({
  draft,
  bootstrap,
  fixedProject,
  locked,
  disabled,
  active,
  executing = false,
  cancelling = false,
  stopping = false,
  canStop = false,
  postingMode,
  queuedMessages = [],
  queuedBusyId = null,
  contextCount,
  onChange,
  onSubmit,
  onStop,
  onExecuteQueued,
  onCancelQueued,
  onUpload,
  inputRef,
}: {
  draft: ChatDraft;
  bootstrap: WorkBootstrap;
  fixedProject?: FixedComposerProject;
  locked: boolean;
  disabled: boolean;
  active: boolean;
  executing?: boolean;
  cancelling?: boolean;
  stopping?: boolean;
  canStop?: boolean;
  postingMode?: MessageExecutionMode;
  queuedMessages?: QueuedWorkMessage[];
  queuedBusyId?: number | null;
  contextCount: number;
  onChange: (next: Partial<ChatDraft>) => void;
  onSubmit: (mode?: MessageExecutionMode) => void;
  onStop?: () => void;
  onExecuteQueued?: (queuedId: number) => void;
  onCancelQueued?: (queuedId: number) => void;
  onUpload: (files: FileList | null) => void;
  inputRef: React.RefObject<HTMLTextAreaElement>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const hasFailedAttachment = draft.attachments.some((file) => file.parse_status === "FAILED");
  const hasInput = !!draft.input.trim();
  const cannotSend =
    disabled ||
    draft.posting ||
    draft.uploading ||
    hasFailedAttachment ||
    !hasInput ||
    !bootstrap.model_access;
  const stopDisabled = disabled || stopping || cancelling || !canStop;
  const resolvedFixed =
    typeof fixedProject === "string"
      ? { name: fixedProject }
      : fixedProject;
  useEffect(() => {
    const input = inputRef.current;
    if (input) {
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 200)}px`;
    }
  }, [draft.input, inputRef]);
  return (
    <div className="wb-composer-wrap">
      <div className="ws-composer-context">
        <span>{resolvedFixed ? "当前项目" : "项目"}</span>
        {resolvedFixed ? (
          resolvedFixed.id != null ? (
            <ProjectLink
              variant="inline"
              className="ws-composer-project"
              projectId={resolvedFixed.id}
              projectName={resolvedFixed.name}
            />
          ) : (
            <strong className="ws-composer-project" title={resolvedFixed.name}>
              {resolvedFixed.name}
            </strong>
          )
        ) : (
          <SimpleSelect
            ariaLabel="选择工作项目"
            disabled={locked || disabled || draft.uploading || draft.posting}
            value={draft.projectId ? String(draft.projectId) : "none"}
            onValueChange={(value) =>
              onChange({
                projectId: value === "none" ? undefined : Number(value),
              })
            }
            options={[
              { value: "none", label: "通用咨询与申请" },
              ...bootstrap.projects.map((p) => ({
                value: String(p.id),
                label: p.name,
              })),
            ]}
            placeholder="选择项目"
          />
        )}
        {locked && !fixedProject && (
          <span className="ws-context-fixed">已固定 · 切换项目请新建对话</span>
        )}
      </div>
      {!bootstrap.model_access && (
        <p className="wb-notice">
          尚未分配公司模型，请联系管理员。项目与申请功能仍可使用。
        </p>
      )}
      {queuedMessages.length > 0 && (
        <div className="wb-queue-dock" role="region" aria-label="待执行队列">
          <div className="wb-queue-dock-head">
            <Clock size={13} />
            <span>待执行队列 · {queuedMessages.length}</span>
            <small>
              {queuedMessages.some((item) => item.status === "QUEUED")
                ? executing
                  ? "当前任务完成后自动执行"
                  : "即将自动发送"
                : "已暂停自动执行"}
            </small>
          </div>
          <ul className="wb-queue-list">
            {queuedMessages.map((item) => {
              const busy = queuedBusyId === item.id;
              return (
                <li key={item.id} className="wb-queue-item">
                  <span className="wb-queue-text" title={item.content}>
                    {item.content}
                  </span>
                  {item.attachment_ids.length > 0 && (
                    <span className="wb-queue-meta">
                      <Paperclip size={11} />
                      {item.attachment_ids.length}
                    </span>
                  )}
                  {item.status === "PAUSED" && (
                    <span className="wb-queue-badge">已暂停</span>
                  )}
                  <div className="wb-queue-item-actions">
                    <button
                      type="button"
                      className="wb-queue-item-btn is-run"
                      aria-label={`立即执行排队消息 ${item.id}`}
                      title="立即执行"
                      disabled={disabled || busy || !bootstrap.model_access}
                      onClick={() => onExecuteQueued?.(item.id)}
                    >
                      {busy ? <Spinner className="size-3" /> : <Play size={12} />}
                      <span>立即执行</span>
                    </button>
                    <button
                      type="button"
                      className="wb-queue-item-btn"
                      aria-label={`移除排队消息 ${item.id}`}
                      title="移除"
                      disabled={disabled || busy}
                      onClick={() => onCancelQueued?.(item.id)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div
        className="wb-composer"
        onDragOver={(event) => {
          if (!disabled) event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled) onUpload(event.dataTransfer.files);
        }}
      >
        {draft.attachments.length > 0 && (
          <div className="wb-attachment-list">
            {draft.attachments.map((file) => (
              <span key={file.id}>
                <Paperclip size={14} />
                <span>{file.filename}</span>
                {file.parse_status === "FAILED" && <small>解析失败</small>}
                <button
                  className="ws-icon"
                  disabled={disabled || draft.posting || draft.uploading}
                  aria-label={`移除 ${file.filename}`}
                  onClick={() => {
                    onChange({
                      attachments: draft.attachments.filter(
                        (item) => item.id !== file.id,
                      ),
                    });
                    void deleteAttachment(file.id).catch((err) => {
                      toast.error(apiErrorMessage(err, "移除服务端附件失败"));
                    });
                  }}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        {draft.resultContext && (
          <div className="wb-context-ref">
            已引用成果：{draft.resultTitle || resultLabels[draft.resultContext.kind]} #
            {draft.resultContext.id}
            <button
              className="ws-icon"
              disabled={disabled || draft.posting}
              aria-label="移除成果引用"
              onClick={() => onChange({ resultContext: undefined, resultTitle: undefined, resultTurn: undefined })}
            >
              <X size={14} />
            </button>
          </div>
        )}
        {contextCount > 0 && (
          <div className="wb-context-ref">
            已引用当前业务对象 · {contextCount} 项
          </div>
        )}
        <textarea
          ref={inputRef}
          rows={1}
          aria-label="描述工作或补充指令"
          placeholder={
            executing
              ? "任务执行中，可输入补充指令（排队或立即执行）…"
              : active
                ? "补充信息、查询进展，或调整当前工作…"
                : "向 PenAI 提问，或描述你的工作目标…"
          }
          value={draft.input}
          disabled={disabled || draft.posting}
          onChange={(event) => onChange({ input: event.target.value })}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              event.preventDefault();
              if (hasFailedAttachment) {
                toast.warning("请先移除解析失败的附件后再发送");
                return;
              }
              if (!executing) {
                onSubmit();
                return;
              }
              if (event.ctrlKey || event.metaKey) {
                onSubmit("IMMEDIATE");
              } else {
                onSubmit("QUEUE");
              }
            }
          }}
        />
        <div className="wb-composer-actions">
          <input
            ref={fileRef}
            aria-label="上传工作附件"
            type="file"
            multiple
            hidden
            onChange={(event) => {
              onUpload(event.target.files);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            className="ws-icon"
            aria-label="添加附件"
            disabled={disabled || draft.uploading || draft.posting}
            onClick={() => fileRef.current?.click()}
          >
            {draft.uploading ? (
              <Spinner className="size-4" />
            ) : (
              <Paperclip size={19} />
            )}
          </button>
          <span className="wb-muted">
            {hasFailedAttachment ? (
              <span className="text-danger">存在解析失败的附件，请先移除后再发送</span>
            ) : executing ? (
              hasInput ? (
                "Enter 排队 · Ctrl/⌘+Enter 立即执行 · Shift+Enter 换行"
              ) : cancelling ? (
                "正在终止当前任务…"
              ) : (
                "任务执行中 · 输入消息可选择排队或立即执行"
              )
            ) : (
              "Enter 发送 · Shift+Enter 换行"
            )}
          </span>
          {executing ? (
            <div className="wb-composer-controls">
              {hasInput ? (
                <>
                  <button
                    type="button"
                    className="wb-queue-btn"
                    aria-label="排队执行"
                    title="等待当前任务完成后自动执行 (Enter)"
                    disabled={cannotSend}
                    onClick={() => onSubmit("QUEUE")}
                  >
                    {draft.posting && postingMode === "QUEUE" ? (
                      <Spinner className="size-3.5" />
                    ) : (
                      <Clock size={14} />
                    )}
                    <span>排队</span>
                  </button>
                  <button
                    type="button"
                    className="wb-immediate-btn"
                    aria-label="立即执行"
                    title="不等待当前任务完成，立即发送处理 (Ctrl/⌘+Enter)"
                    disabled={cannotSend}
                    onClick={() => onSubmit("IMMEDIATE")}
                  >
                    {draft.posting && postingMode === "IMMEDIATE" ? (
                      <Spinner className="size-3.5" />
                    ) : (
                      <ArrowUp size={15} />
                    )}
                    <span>立即执行</span>
                  </button>
                  <button
                    type="button"
                    className="wb-stop-btn is-compact"
                    aria-label="终止任务"
                    title={cancelling ? "正在终止当前任务" : "终止当前任务"}
                    disabled={stopDisabled}
                    onClick={() => onStop?.()}
                  >
                    {stopping || cancelling ? (
                      <Spinner className="size-3.5" />
                    ) : (
                      <Square size={12} fill="currentColor" />
                    )}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="wb-stop-btn"
                  aria-label="终止任务"
                  title={cancelling ? "正在终止当前任务" : "终止当前正在执行的任务"}
                  disabled={stopDisabled}
                  onClick={() => onStop?.()}
                >
                  {stopping || cancelling ? (
                    <Spinner className="size-3.5" />
                  ) : (
                    <Square size={12} fill="currentColor" />
                  )}
                  <span>{cancelling || stopping ? "终止中" : "终止"}</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="wb-send"
              aria-label="发送消息"
              disabled={cannotSend}
              onClick={() => onSubmit()}
            >
              {draft.posting ? (
                <Spinner className="size-4" />
              ) : (
                <ArrowUp size={19} />
              )}
            </button>
          )}
        </div>
      </div>
      <p className="wb-composer-note">
        仅在项目授权范围内操作 · 重要变更将在执行前确认
      </p>
    </div>
  );
}
