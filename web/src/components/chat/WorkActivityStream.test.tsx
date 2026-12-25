import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkActivityStream, {
  buildAgentShiftBrief,
  extractSummaryParagraph,
  isAgentSettled,
  isAgentShiftHandedOff,
  resolveAgentShiftSummary,
} from "./WorkActivityStream";
import { AgentDetailView } from "./InspectorDetailViews";
import type { ReaderObject } from "./conversationTranscript";
import type {
  WorkSnapshot,
  WorkTimeline,
  WorkTimelineAgent,
} from "../../api/chat";

afterEach(cleanup);

const AT = "2026-12-12T04:00:00Z";

function makeWork(): WorkSnapshot {
  return {
    id: 10,
    project_id: 1,
    initiator_id: 2,
    revision: 1,
    status: "RUNNING",
    desired_state: "RUNNING",
    stage: "EXECUTING",
    reason: null,
    created_at: AT,
    updated_at: AT,
    started_at: AT,
    completed_at: null,
    spec: {
      name: "内网目标渗透",
      kind: "PENTEST",
      stop_at_control: false,
      targets: ["http://172.30.20.10:5678/"],
      goal: "检查目标安全问题",
      cadence: { mode: "ONCE", interval_seconds: null },
      limits: { daily_tokens: null, max_concurrent_runs: null, max_runtime_seconds: null },
      acceptance: [],
      attachment_ids: [],
    },
    can_control: true,
    tokens: 1000,
    tasks: [],
    events: [],
    last_event_id: 1,
  };
}

function makeAgent(overrides: Partial<WorkTimelineAgent> & { id: number }): WorkTimelineAgent {
  return {
    task_id: 100,
    agent_type: "PentestReActAgent",
    status: "RUNNING",
    intent_direction: `班次 ${overrides.id} 任务`,
    started_at: AT,
    completed_at: null,
    tool_call_count: 1,
    finding_count: 0,
    ...overrides,
  };
}

function makeTimeline(
  agents: WorkTimelineAgent[],
  extra?: Partial<WorkTimeline>,
): WorkTimeline {
  return {
    work_id: 10,
    summary: {
      status: "RUNNING",
      stage: "EXECUTING",
      elapsed_seconds: 30,
      tokens: 1000,
      task_count: 1,
      completed_task_count: 0,
      agent_count: agents.length,
      active_agent_count: agents.filter((a) => !isAgentSettled(a)).length,
      tool_call_count: agents.length,
      thinking_count: agents.length,
      finding_count: 0,
      high_finding_count: 0,
      objective_total: 0,
      objective_achieved: 0,
    },
    tasks: [
      {
        id: 100,
        name: "主任务",
        target: "http://172.30.20.10:5678/",
        status: "RUNNING",
        phase: "EXPLORE",
        started_at: AT,
      },
    ],
    objectives: [],
    agents,
    thinking: agents.map((agent) => ({
      id: `thinking-${agent.id}`,
      task_id: 100,
      agent_id: agent.id,
      react_iteration: 1,
      content: `角色 ${agent.id} 思考输出`,
      created_at: AT,
    })),
    tool_calls: agents.map((agent) => ({
      id: `call-${agent.id}`,
      task_id: 100,
      agent_id: agent.id,
      tool: "http_request",
      status: "DONE",
      is_error: false,
      arguments_preview: `path=/agent-${agent.id}`,
      started_at: AT,
      completed_at: AT,
      duration_ms: 120,
    })),
    findings: [],
    milestones: [],
    ...extra,
  };
}

function renderStream(
  timeline: WorkTimeline,
  options?: { finished?: boolean; read?: (object: ReaderObject) => void },
) {
  const work = makeWork();
  const read = options?.read ?? vi.fn<(object: ReaderObject) => void>();
  const finished = options?.finished ?? false;
  return {
    read,
    ...render(
      <WorkActivityStream
        work={work}
        timeline={timeline}
        notices={[]}
        finished={finished}
        read={read}
        taskLinkRenderer={(t) => <span>{t.name}</span>}
      />,
    ),
  };
}

describe("isAgentShiftHandedOff", () => {
  it("supports explicit handoff pointer and generic sequential handoff", () => {
    const waitingExplicit = makeAgent({
      id: 1,
      status: "WAITING",
      handed_off_to_agent_id: 2,
    });
    const nextRunning = makeAgent({ id: 2, status: "RUNNING" });
    expect(isAgentShiftHandedOff([waitingExplicit, nextRunning], 0)).toBe(true);
    expect(isAgentShiftHandedOff([waitingExplicit, nextRunning], 1)).toBe(false);

    const settledFirst = makeAgent({ id: 1, status: "DONE", completed_at: AT });
    const runningSecond = makeAgent({ id: 2, status: "RUNNING" });
    const runningThird = makeAgent({ id: 3, status: "RUNNING" });
    expect(isAgentShiftHandedOff([settledFirst, runningSecond, runningThird], 0)).toBe(true);
    expect(isAgentShiftHandedOff([settledFirst, runningSecond, runningThird], 1)).toBe(false);
    expect(isAgentShiftHandedOff([settledFirst, runningSecond, runningThird], 2)).toBe(false);
  });
});

describe("WorkActivityStream agent handoff collapse", () => {
  it("automatically collapses previous PentestReActAgent when handed off to the next PentestReActAgent", () => {
    const work = makeWork();
    const read = vi.fn();

    const firstOnly = makeTimeline([
      makeAgent({ id: 1, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);

    const { container, rerender } = render(
      <WorkActivityStream
        work={work}
        timeline={firstOnly}
        notices={[]}
        finished={false}
        read={read}
        taskLinkRenderer={(t) => <span>{t.name}</span>}
      />,
    );

    const shift1Before = container.querySelector('[data-agent-id="1"]') as HTMLElement;
    expect(shift1Before.dataset.collapsed).toBe("false");
    expect(screen.getByText("角色 1 思考输出")).toBeVisible();
    expect(screen.getByText("path=/agent-1")).toBeVisible();

    // 第 1 个 PentestReActAgent 交接给第 2 个 PentestReActAgent
    const twoAgents = makeTimeline([
      makeAgent({ id: 1, agent_type: "PentestReActAgent", status: "DONE", completed_at: AT }),
      makeAgent({ id: 2, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);
    rerender(
      <WorkActivityStream
        work={work}
        timeline={twoAgents}
        notices={[]}
        finished={false}
        read={read}
        taskLinkRenderer={(t) => <span>{t.name}</span>}
      />,
    );

    const shift1After = container.querySelector('[data-agent-id="1"]') as HTMLElement;
    const shift2After = container.querySelector('[data-agent-id="2"]') as HTMLElement;
    expect(shift1After.dataset.collapsed).toBe("true");
    expect(within(shift1After).getByText("已交接")).toBeVisible();
    expect(screen.queryByText("角色 1 思考输出")).toBeNull();
    expect(screen.queryByText("path=/agent-1")).toBeNull();

    expect(shift2After.dataset.collapsed).toBe("false");
    expect(within(shift2After).queryByText("已交接")).toBeNull();
    expect(screen.getByText("角色 2 思考输出")).toBeVisible();
    expect(screen.getByText("path=/agent-2")).toBeVisible();

    // 第 2 个 PentestReActAgent 交接给第 3 个 PentestReActAgent
    const threeAgents = makeTimeline([
      makeAgent({ id: 1, agent_type: "PentestReActAgent", status: "DONE", completed_at: AT }),
      makeAgent({ id: 2, agent_type: "PentestReActAgent", status: "COMPLETED", completed_at: AT }),
      makeAgent({ id: 3, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);
    rerender(
      <WorkActivityStream
        work={work}
        timeline={threeAgents}
        notices={[]}
        finished={false}
        read={read}
        taskLinkRenderer={(t) => <span>{t.name}</span>}
      />,
    );

    expect((container.querySelector('[data-agent-id="1"]') as HTMLElement).dataset.collapsed).toBe("true");
    expect((container.querySelector('[data-agent-id="2"]') as HTMLElement).dataset.collapsed).toBe("true");
    expect((container.querySelector('[data-agent-id="3"]') as HTMLElement).dataset.collapsed).toBe("false");
    expect(screen.queryByText("角色 2 思考输出")).toBeNull();
    expect(screen.getByText("角色 3 思考输出")).toBeVisible();
  });

  it("collapses across different agent types (e.g., ReconAgent -> PentestReActAgent)", () => {
    const timeline = makeTimeline([
      makeAgent({ id: 11, agent_type: "ReconAgent", status: "DONE", completed_at: AT }),
      makeAgent({ id: 12, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);
    const { container } = renderStream(timeline);

    const reconShift = container.querySelector('[data-agent-id="11"]') as HTMLElement;
    const pentestShift = container.querySelector('[data-agent-id="12"]') as HTMLElement;
    expect(reconShift.dataset.collapsed).toBe("true");
    expect(within(reconShift).getByText("已交接")).toBeVisible();
    expect(screen.queryByText("角色 11 思考输出")).toBeNull();

    expect(pentestShift.dataset.collapsed).toBe("false");
    expect(screen.getByText("角色 12 思考输出")).toBeVisible();
  });

  it("does not collapse concurrent active shifts", () => {
    const timeline = makeTimeline([
      makeAgent({ id: 1, agent_type: "ReconAgent", status: "DONE", completed_at: AT }),
      makeAgent({ id: 2, agent_type: "PentestReActAgent", status: "RUNNING" }),
      makeAgent({ id: 3, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);
    const { container } = renderStream(timeline);

    expect((container.querySelector('[data-agent-id="1"]') as HTMLElement).dataset.collapsed).toBe("true");
    expect((container.querySelector('[data-agent-id="2"]') as HTMLElement).dataset.collapsed).toBe("false");
    expect((container.querySelector('[data-agent-id="3"]') as HTMLElement).dataset.collapsed).toBe("false");
    expect(screen.getByText("角色 2 思考输出")).toBeVisible();
    expect(screen.getByText("角色 3 思考输出")).toBeVisible();
  });

  it("collapses immediately when explicit handed_off_to_agent_id is present even if status is WAITING", () => {
    const timeline = makeTimeline([
      makeAgent({
        id: 21,
        agent_type: "PentestReActAgent",
        status: "WAITING",
        handed_off_to_agent_id: 22,
      }),
      makeAgent({ id: 22, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);
    const { container } = renderStream(timeline);

    const shift21 = container.querySelector('[data-agent-id="21"]') as HTMLElement;
    const shift22 = container.querySelector('[data-agent-id="22"]') as HTMLElement;
    expect(shift21.dataset.collapsed).toBe("true");
    expect(within(shift21).getByText("已交接")).toBeVisible();
    expect(shift22.dataset.collapsed).toBe("false");
  });

  it("preserves manual expand/collapse across timeline updates and keeps inspector click working", () => {
    const work = makeWork();
    const read = vi.fn();
    const initial = makeTimeline([
      makeAgent({ id: 1, agent_type: "PentestReActAgent", status: "DONE", completed_at: AT }),
      makeAgent({ id: 2, agent_type: "PentestReActAgent", status: "RUNNING" }),
    ]);

    const { container, rerender } = render(
      <WorkActivityStream
        work={work}
        timeline={initial}
        notices={[]}
        finished={false}
        read={read}
        taskLinkRenderer={(t) => <span>{t.name}</span>}
      />,
    );

    const shift1 = container.querySelector('[data-agent-id="1"]') as HTMLElement;
    const shift2 = container.querySelector('[data-agent-id="2"]') as HTMLElement;

    // 手动展开已折叠的 #1
    fireEvent.click(within(shift1).getByRole("button", { name: "展开角色输出内容" }));
    expect(shift1.dataset.collapsed).toBe("false");
    expect(screen.getByText("角色 1 思考输出")).toBeVisible();

    // 手动折叠运行中的 #2
    fireEvent.click(within(shift2).getByRole("button", { name: "折叠角色输出内容" }));
    expect(shift2.dataset.collapsed).toBe("true");
    expect(screen.queryByText("角色 2 思考输出")).toBeNull();

    // 模拟 #2 新增工具调用导致 timeline 刷新，用户手动状态不应被重置
    const updated = makeTimeline(
      [
        makeAgent({ id: 1, agent_type: "PentestReActAgent", status: "DONE", completed_at: AT }),
        makeAgent({ id: 2, agent_type: "PentestReActAgent", status: "RUNNING" }),
      ],
      {
        tool_calls: [
          ...initial.tool_calls,
          {
            id: "call-2-extra",
            task_id: 100,
            agent_id: 2,
            tool: "execute_bash",
            status: "DONE",
            is_error: false,
            arguments_preview: "command=id",
            started_at: AT,
            completed_at: AT,
            duration_ms: 50,
          },
        ],
      },
    );
    rerender(
      <WorkActivityStream
        work={work}
        timeline={updated}
        notices={[]}
        finished={false}
        read={read}
        taskLinkRenderer={(t) => <span>{t.name}</span>}
      />,
    );

    expect((container.querySelector('[data-agent-id="1"]') as HTMLElement).dataset.collapsed).toBe("false");
    expect((container.querySelector('[data-agent-id="2"]') as HTMLElement).dataset.collapsed).toBe("true");

    // 点击 #1 头部主体仍触发 read 打开右侧详情
    fireEvent.click(within(shift1).getByRole("button", { name: /PentestReActAgent/ }));
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "agent",
        workId: 10,
        agent: expect.objectContaining({ id: 1 }),
      }),
    );
  });

  it("keeps single shift expanded even when finished", () => {
    const timeline = makeTimeline([
      makeAgent({ id: 31, agent_type: "PentestReActAgent", status: "DONE", completed_at: AT }),
    ]);
    const { container } = renderStream(timeline, { finished: true });

    const shift = container.querySelector('[data-agent-id="31"]') as HTMLElement;
    expect(shift.dataset.collapsed).toBe("false");
    expect(within(shift).queryByText("已交接")).toBeNull();
    fireEvent.click(container.querySelector(".ws-activity-disclosure summary")!);
    expect(screen.getByText("角色 31 思考输出")).toBeVisible();
  });

  it("shows concrete actions, findings, and confirmed facts in collapsed shift brief instead of boilerplate alone", () => {
    const longPrompt = [
      "[内网渗透·主目标] 验证 `http://172.30.20.10:5678/` 登录与接口认证路径。",
      "",
      "[框架恢复：进展协议重试] 上一实例未按要求提交 Checkpoint，以下为恢复回执：",
      "- action_ledger_id=35774(read_file): <!DOCTYPE html> ...",
    ].join("\n");

    const reconAgent = makeAgent({
      id: 41,
      agent_type: "ReconAgent",
      status: "DONE",
      completed_at: AT,
      intent_direction: longPrompt,
      result_summary: "主目标初始请求已完成，按动作证据结束最小基线并交回调度器。",
      tool_call_count: 2,
    });
    const pentestAgent = makeAgent({
      id: 42,
      agent_type: "PentestReActAgent",
      status: "DONE",
      completed_at: AT,
      intent_direction: longPrompt,
      result_summary: "匿名凭据只读前沿已完成有界单班勘察，自动收敛交回调度器推进主进攻路径",
      handed_off_to_agent_id: 43,
      handoff: {
        to_agent_id: 43,
        to_agent_type: "PentestReActAgent",
        status: "CONSUMED",
        next_action: "对 POST /rest/dynamic-node-parameters/options 进行 SSRF 验证",
        confirmed_facts: ["n8n v1.65.0 /rest/settings 匿名暴露", "/api/v1/openapi.yml 匿名可读"],
        excluded_paths: ["无默认账号口令"],
        blockers: [],
      },
      tool_call_count: 5,
      finding_count: 1,
    });
    const activeShift = makeAgent({
      id: 43,
      agent_type: "PentestReActAgent",
      status: "RUNNING",
      intent_direction: longPrompt,
      result_summary: null,
      tool_call_count: 1,
    });

    expect(extractSummaryParagraph(longPrompt)).toBe(
      "[内网渗透·主目标] 验证 `http://172.30.20.10:5678/` 登录与接口认证路径。",
    );
    expect(resolveAgentShiftSummary(reconAgent, true).preview).toBe(
      "主目标初始请求已完成，按动作证据结束最小基线并交回调度器。",
    );
    expect(resolveAgentShiftSummary(activeShift, false).preview).toBe(
      "[内网渗透·主目标] 验证 `http://172.30.20.10:5678/` 登录与接口认证路径。",
    );

    const timeline = makeTimeline([reconAgent, pentestAgent, activeShift], {
      tool_calls: [
        {
          id: "recon-1",
          task_id: 100,
          agent_id: 41,
          tool: "http_request",
          status: "SUCCEEDED",
          is_error: false,
          arguments_preview: "method=GET · path=/",
          outcome: "200 OK",
          started_at: AT,
          completed_at: AT,
        },
        {
          id: "recon-2",
          task_id: 100,
          agent_id: 41,
          tool: "finish_task",
          status: "SUCCEEDED",
          is_error: false,
          outcome: "COMPLETED",
          started_at: AT,
          completed_at: AT,
        },
        {
          id: "pentest-1",
          task_id: 100,
          agent_id: 42,
          tool: "http_request",
          status: "SUCCEEDED",
          is_error: false,
          started_at: AT,
          completed_at: AT,
        },
        {
          id: "pentest-2",
          task_id: 100,
          agent_id: 42,
          tool: "http_request",
          status: "FAILED",
          is_error: true,
          started_at: AT,
          completed_at: AT,
        },
        {
          id: "pentest-3",
          task_id: 100,
          agent_id: 42,
          tool: "http_request",
          status: "SUCCEEDED",
          is_error: false,
          started_at: AT,
          completed_at: AT,
        },
        {
          id: "pentest-4",
          task_id: 100,
          agent_id: 42,
          tool: "execute_bash",
          status: "SUCCEEDED",
          is_error: false,
          started_at: AT,
          completed_at: AT,
        },
        {
          id: "active-1",
          task_id: 100,
          agent_id: 43,
          tool: "http_request",
          status: "RUNNING",
          is_error: false,
          arguments_preview: "path=/rest/dynamic-node-parameters/options",
          started_at: AT,
        },
      ],
      findings: [
        {
          id: 645,
          task_id: 100,
          agent_id: 42,
          type: "EXPOSURE",
          content: "### /rest/settings 未授权敏感配置泄露\n暴露版本与运行模式",
          severity: "MEDIUM",
          status: "NEW",
          is_dead_end: false,
          created_at: AT,
        },
      ],
    });

    const { container } = renderStream(timeline);
    const shift41 = container.querySelector('[data-agent-id="41"]') as HTMLElement;
    const shift42 = container.querySelector('[data-agent-id="42"]') as HTMLElement;
    const shift43 = container.querySelector('[data-agent-id="43"]') as HTMLElement;

    // ReconAgent 折叠态：展示具体执行动作 + 收口结论
    expect(shift41.dataset.collapsed).toBe("true");
    expect(within(shift41).getByText("已交接")).toHaveAttribute(
      "title",
      "已交接至 PentestReActAgent #42",
    );
    expect(within(shift41).getByText("执行")).toBeVisible();
    expect(within(shift41).getByText(/http_request\(method=GET · path=\/\) → 200 OK/)).toBeVisible();
    expect(within(shift41).getByText("结论")).toBeVisible();
    expect(within(shift41).getByText(/主目标初始请求已完成/)).toBeVisible();

    // PentestReActAgent 折叠态：展示发现 + 确认事实 + 工具频次聚合（含失败计数），不再只显示调度样板句
    expect(shift42.dataset.collapsed).toBe("true");
    expect(within(shift42).getByText("已交接")).toHaveAttribute(
      "title",
      "已交接至 PentestReActAgent #43",
    );
    expect(within(shift42).getByText("发现")).toBeVisible();
    expect(within(shift42).getByText("/rest/settings 未授权敏感配置泄露")).toBeVisible();
    expect(within(shift42).getByText("确认")).toBeVisible();
    expect(within(shift42).getByText(/n8n v1\.65\.0 \/rest\/settings 匿名暴露/)).toBeVisible();
    expect(within(shift42).getByText("执行")).toBeVisible();
    expect(within(shift42).getByText("http_request ×3 · execute_bash（含 1 次失败）")).toBeVisible();
    expect(within(shift42).queryByText(/自动收敛交回调度器/)).toBeNull();

    // 展开态保持简洁头部，保留行内 Markdown 且不重复堆叠简报
    expect(shift43.dataset.collapsed).toBe("false");
    expect(shift43.querySelector(".ws-agent-shift-brief")).toBeNull();
    expect(within(shift43).getByText("http://172.30.20.10:5678/").tagName).toBe("CODE");
    expect(within(shift43).queryByText(/框架恢复/)).toBeNull();

    // 手动展开 #42 后，头部切换到简洁意图而不与展开明细重复
    fireEvent.click(within(shift42).getByRole("button", { name: "展开角色输出内容" }));
    expect(shift42.dataset.collapsed).toBe("false");
    expect(shift42.querySelector(".ws-agent-shift-brief")).toBeNull();

    // buildAgentShiftBrief 纯函数验证异常与交接兜底
    const errBrief = buildAgentShiftBrief({
      agent: makeAgent({
        id: 99,
        status: "FAILED",
        error_message: "目标连接超时\n\n堆栈细节",
        result_summary: null,
      }),
      findings: [],
      calls: [],
      thinkings: [],
      handedOff: true,
    });
    expect(errBrief).toEqual([
      { kind: "error", label: "异常", text: "目标连接超时", title: "目标连接超时\n\n堆栈细节" },
    ]);
  });

  it("renders structured handoff section with excluded_paths and collapses long intent direction in AgentDetailView", () => {
    const longIntent = "第一段详细任务说明".repeat(35);
    const agent = makeAgent({
      id: 51,
      agent_type: "PentestReActAgent",
      status: "DONE",
      completed_at: AT,
      intent_direction: longIntent,
      result_summary: "已完成第一阶段侦察与交接",
      handed_off_to_agent_id: 52,
      handoff: {
        to_agent_id: 52,
        to_agent_type: "PentestReActAgent",
        status: "CONSUMED",
        next_action: "检查 /api/v1/workflows 接口鉴权",
        confirmed_facts: ["服务版本为 n8n 1.65.0", "开放端口 5678"],
        excluded_paths: ["GET /rest/owner/setup 返回 404"],
        blockers: ["缺少管理员口令"],
      },
    });

    const { container } = render(
      <AgentDetailView
        workId={10}
        agent={agent}
        toolCalls={[]}
        findings={[]}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByText("PentestReActAgent #52")).toBeVisible();
    expect(screen.getByRole("heading", { name: "交接摘要" })).toBeVisible();
    expect(screen.getByText("检查 /api/v1/workflows 接口鉴权")).toBeVisible();
    expect(screen.getByText("服务版本为 n8n 1.65.0")).toBeVisible();
    expect(screen.getByText("GET /rest/owner/setup 返回 404")).toBeVisible();
    expect(screen.getByText("缺少管理员口令")).toBeVisible();
    expect(screen.getByRole("heading", { name: "执行总结" })).toBeVisible();
    expect(screen.getByText("已完成第一阶段侦察与交接")).toBeVisible();

    const disclosure = container.querySelector("details.ws-inspector-disclosure") as HTMLDetailsElement;
    expect(disclosure).not.toBeNull();
    expect(disclosure.open).toBe(false);
    expect(within(disclosure).getByText("完整任务意图")).toBeVisible();
  });

  it("shows accurate terminal badges instead of '已交接' for CANCELLED/FAILED/BLOCKED shifts", () => {
    const timeline = makeTimeline([
      makeAgent({
        id: 101,
        agent_type: "ReconAgent",
        status: "DONE",
        completed_at: AT,
      }),
      makeAgent({
        id: 102,
        agent_type: "PentestReActAgent",
        status: "FAILED",
        completed_at: AT,
        error_message: "TypeError boom",
      }),
      makeAgent({
        id: 103,
        agent_type: "PentestReActAgent",
        status: "BLOCKED",
        completed_at: AT,
      }),
      makeAgent({
        id: 104,
        agent_type: "PentestReActAgent",
        status: "CANCELLED",
        completed_at: AT,
      }),
      makeAgent({
        id: 105,
        agent_type: "PentestReActAgent",
        status: "RUNNING",
      }),
    ]);

    const { container } = renderStream(timeline);
    const shift101 = container.querySelector('[data-agent-id="101"]') as HTMLElement;
    const shift102 = container.querySelector('[data-agent-id="102"]') as HTMLElement;
    const shift103 = container.querySelector('[data-agent-id="103"]') as HTMLElement;
    const shift104 = container.querySelector('[data-agent-id="104"]') as HTMLElement;

    expect(within(shift101).getByText("已交接")).toBeVisible();
    expect(within(shift102).queryByText("已交接")).toBeNull();
    expect(within(shift102).getByText("失败")).toBeVisible();
    expect(within(shift103).queryByText("已交接")).toBeNull();
    expect(within(shift103).getByText("受阻待接管")).toBeVisible();
    expect(within(shift104).queryByText("已交接")).toBeNull();
    expect(within(shift104).getByText("已取消")).toBeVisible();
  });
});
