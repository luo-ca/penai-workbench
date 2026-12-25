import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusPill, resolveTaskStatusMeta, statusLabel } from "./StatusPill";
import { Status, resolveWorkStatusLabel } from "../components/chat/WorkPrimitives";

describe("StatusPill", () => {
  it("已知状态映射为中文文案", () => {
    render(<StatusPill status="RUNNING" />);
    expect(screen.getByText("运行中")).toBeInTheDocument();
  });

  it("未知状态原样展示", () => {
    render(<StatusPill status="SOME_NEW_STATE" />);
    expect(screen.getByText("SOME_NEW_STATE")).toBeInTheDocument();
  });

  it("statusLabel 返回映射文案,未知返回原值", () => {
    expect(statusLabel("DONE")).toBe("已结束");
    expect(statusLabel("GOAL_REACHED")).toBe("目标达成");
    expect(statusLabel("NOT_MAPPED")).toBe("NOT_MAPPED");
  });

  it("可显式覆盖 tone 与 label", () => {
    render(<StatusPill status="RUNNING" tone="fail" label="已中止" />);
    expect(screen.getByText("已中止")).toBeInTheDocument();
    expect(document.querySelector("span")?.className).toContain("text-danger");
  });

  it("EXHAUSTED 依据 stopReason 区分 ROI 止损、预算耗尽与线索穷尽", () => {
    expect(resolveTaskStatusMeta("EXHAUSTED", "TOKEN_ROI_STOP_LOSS")).toEqual({
      label: "ROI 止损终止",
      tone: "wait",
    });
    expect(resolveTaskStatusMeta("EXHAUSTED", "TOKEN_BUDGET")).toEqual({
      label: "预算耗尽",
      tone: "wait",
    });
    expect(resolveTaskStatusMeta("EXHAUSTED", null)).toEqual({
      label: "线索穷尽",
      tone: "idle",
    });
    expect(statusLabel("EXHAUSTED", "TOKEN_ROI_STOP_LOSS")).toBe("ROI 止损终止");
    expect(statusLabel("EXHAUSTED", "TOKEN_BUDGET")).toBe("预算耗尽");
    expect(statusLabel("EXHAUSTED", "OTHER")).toBe("线索穷尽");

    render(<StatusPill status="EXHAUSTED" stopReason="TOKEN_ROI_STOP_LOSS" />);
    expect(screen.getByText("ROI 止损终止")).toBeInTheDocument();
    expect(document.querySelector("span")?.className).toContain("text-warn");

    expect(resolveWorkStatusLabel("EXHAUSTED", "TOKEN_ROI_STOP_LOSS")).toBe("ROI 止损终止");
    expect(resolveWorkStatusLabel("EXHAUSTED", "TOKEN_BUDGET")).toBe("预算耗尽");
    expect(resolveWorkStatusLabel("EXHAUSTED", undefined)).toBe("线索已穷尽");
    render(<Status value="EXHAUSTED" stopReason="TOKEN_BUDGET" />);
    expect(screen.getByText("预算耗尽")).toBeInTheDocument();
  });
});
