import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "../../ui";
import MobileChat from "./MobileChat";

const mocks = vi.hoisted(() => ({
  getBootstrap: vi.fn(),
  listConversations: vi.fn(),
  convState: { loading: false, data: undefined as unknown },
}));

vi.mock("../../api/chat", () => ({
  getBootstrap: mocks.getBootstrap,
  listConversations: mocks.listConversations,
  newConversation: vi.fn(),
  sendWorkMessage: vi.fn(),
  commandSharedWork: vi.fn(),
}));

vi.mock("../../context/ChatStore", () => ({
  useChatConversation: () => mocks.convState,
  refreshConversation: vi.fn(),
  loadOlderMessages: vi.fn(),
}));

describe("MobileChat", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders clickable project links in conversation summary and work cards", async () => {
    mocks.listConversations.mockResolvedValue({
      items: [{ id: 10, title: "移动测试对话", project_id: 3, project_name: "移动端测试项目" }],
      total: 1,
      page: 1,
      page_size: 30,
    });
    mocks.getBootstrap.mockResolvedValue({
      user: { id: 1, username: "tester", role: "user" },
      projects: [{ id: 3, name: "移动端测试项目", status: "ACTIVE", member_role: "operator" }],
      operations: [],
      model_access: true,
      usage: { today_tokens: 0, limits: {} },
      can_administer: false,
    });
    mocks.convState = {
      loading: false,
      data: {
        conversation: { id: 10, title: "移动测试对话", project_id: 3, project_name: "移动端测试项目" },
        messages: [],
        run: null,
        tasks: [],
        actions: [],
        attachments: [],
        works: [
          {
            id: 88,
            project_id: 3,
            project_name: "移动端测试项目",
            status: "RUNNING",
            stage: "EXECUTING",
            spec: { name: "移动巡检任务", kind: "PENTEST", stop_at_control: false, targets: [], goal: "", cadence: { mode: "ONCE", interval_seconds: null }, limits: {}, acceptance: [] },
            tasks: [],
            events: [],
            can_control: false,
            tokens: 0,
            last_event_id: 0,
          },
        ],
        decisions: [],
        last_event_id: 0,
      },
    };

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={["/mobile"]}>
        <QueryClientProvider client={client}>
          <ConfirmProvider>
            <MobileChat conversationId={10} onSelect={vi.fn()} />
          </ConfirmProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const links = await screen.findAllByRole("link", { name: "移动端测试项目" });
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "/projects/3");
    }
    client.clear();
  });
});
