import type { WorkDecision, WorkMessage } from "../../api/chat";
import { formatConversationTime } from "../../utils/conversationProgress";

const authorizationNotices: Record<string, [string, string]> = {
  SUBMITTED: ["已提交授权申请", "等待管理员核定。可以在工作进展中查看当前申请状态。"],
  CREATED: ["授权申请已批准", "审批结果已登记，关联工作进展会在本对话中更新。"],
  NEEDS_INPUT: ["已批准，仍需补充信息", "当前工作需要补充条件。可展开原始通知查看具体说明。"],
  REJECTED: ["授权申请未通过", "可展开原始通知查看审批说明。"],
};

const workNotices: Record<string, [string, string]> = {
  COMPLETED: ["工作已完成", "本次工作已经收口。归档后的成果会显示在对话成果中。"],
  PAUSED: ["工作已暂停", "暂停状态已登记。展开实时进展可以查看关联执行记录。"],
  FAILED: ["工作执行异常", "工作已结束，可查看执行记录中的最终状态和时间。"],
  CANCELLED: ["工作已停止", "已记录停止时间。已归档成果仍可通过对话成果查看。"],
  BLOCKED: ["工作受阻", "当前进展已记录，请查看工作状态。"],
  REVOKED: ["工作授权已撤销", "当前进展已记录，请查看项目授权状态。"],
};

type Notice = { title: string; summary: string; references: string[]; status: string; requestId?: number };

export function conversationNotice(message: WorkMessage, parentDecision?: WorkDecision): Notice | undefined {
  if (message.role !== "assistant" || message.metadata.streaming) return undefined;
  const { authorization_notice, system_notice, work_status, work_id } = message.metadata;
  const pending = parentDecision?.resolution.status === "PENDING_AUTHORIZATION" ? parentDecision.resolution : undefined;
  const request = authorization_notice ?? (pending?.request_id ? { request_id: pending.request_id, outcome: "SUBMITTED" } : undefined);
  if (request && authorizationNotices[request.outcome]) {
    const [title, summary] = authorizationNotices[request.outcome];
    const references = [`申请 #${request.request_id}`];
    if (authorization_notice?.work_id) references.push(`工作 #${authorization_notice.work_id}`);
    return { title, summary, references, status: request.outcome, requestId: request.request_id };
  }
  if (system_notice && work_id && work_status && workNotices[work_status]) {
    const [title, summary] = workNotices[work_status];
    return { title, summary, references: [`工作 #${work_id}`], status: work_status };
  }
}

export default function ConversationNotice({ notice, message, onOpenRequest, canDecideRequests }: {
  notice: Notice;
  message: WorkMessage;
  onOpenRequest?: (id: number) => void;
  canDecideRequests: boolean;
}) {
  const requestId = notice.requestId;
  return (
    <article className="ws-timeline-item" data-status={notice.status} aria-label={notice.title}>
      <details>
        <summary>
          <strong>{notice.title}</strong>
          <small>{notice.references.join(" · ")}</small>
          <time dateTime={message.created_at}>{formatConversationTime(message.created_at, true)}</time>
        </summary>
        <div className="ws-timeline-body">
          <p>{notice.summary}</p>
          {notice.status === "SUBMITTED" && requestId && onOpenRequest && (
            <button type="button" onClick={() => onOpenRequest(requestId)}>{canDecideRequests ? "前往核定" : "查看申请"}</button>
          )}
          <details><summary>原始通知</summary><p className="ws-timeline-original">{message.content}</p></details>
        </div>
      </details>
    </article>
  );
}
