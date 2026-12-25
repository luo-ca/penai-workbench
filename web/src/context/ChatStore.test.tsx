import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkState } from '../api/chat';
const mocks = vi.hoisted(() => ({ get: vi.fn(), watch: vi.fn() }));
vi.mock('../api/chat', () => ({ getState: mocks.get, watchConversation: mocks.watch }));
import { refreshConversation, useChatConversation } from './ChatStore';
const state = { conversation: { id: 12, title: 'private data' }, last_event_id: 7 } as WorkState;
beforeEach(() => { window.dispatchEvent(new Event('chat:reset')); window.dispatchEvent(new Event('chat:authenticated')); vi.clearAllMocks(); mocks.get.mockResolvedValue(state); mocks.watch.mockResolvedValue(undefined); });
afterEach(cleanup);
it('shares one stream and clears private data after access is revoked', async () => {
  const first = renderHook(() => useChatConversation(12));
  const second = renderHook(() => useChatConversation(12));
  await waitFor(() => expect(first.result.current.data).toEqual(state));
  expect(mocks.watch).toHaveBeenCalledTimes(1);
  mocks.get.mockRejectedValue({ response: { status: 403 } });
  await act(() => refreshConversation(12));
  expect(first.result.current.revoked).toBe(true);
  expect(second.result.current.data).toBeUndefined();
});
it('does not repopulate private data from a late request after logout', async () => {
  let finish: (value: WorkState) => void = () => {};
  mocks.get.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const hook = renderHook(() => useChatConversation(12));
  await act(async () => { window.dispatchEvent(new Event('chat:reset')); finish(state); });
  expect(hook.result.current.data).toBeUndefined();
  expect(hook.result.current.revoked).toBe(true);
});
it('streams one response in place without fetching a snapshot per chunk', async () => {
  mocks.get.mockResolvedValue({ ...state, messages: [] });
  const hook = renderHook(() => useChatConversation(12));
  await waitFor(() => expect(mocks.watch).toHaveBeenCalledOnce());
  const onEvent = mocks.watch.mock.calls[0][3];
  const message = { id: 9, role: 'assistant', content: '查询', created_at: '', metadata: { streaming: true } };
  act(() => onEvent({ id: 8, type: 'assistant.updated', data: { message } }));
  expect(hook.result.current.data?.messages).toEqual([message]);
  act(() => onEvent({ id: 9, type: 'assistant.updated', data: { message: { ...message, content: '查询完成' } } }));
  expect(hook.result.current.data?.messages).toHaveLength(1);
  expect(hook.result.current.data?.messages[0].content).toBe('查询完成');
  expect(mocks.get).toHaveBeenCalledOnce();
});
it('does not overwrite newer streamed text with a slow snapshot', async () => {
  mocks.get.mockResolvedValue({ ...state, messages: [] });
  const hook = renderHook(() => useChatConversation(12));
  await waitFor(() => expect(mocks.watch).toHaveBeenCalledOnce());
  let finish: (value: WorkState) => void = () => {};
  mocks.get.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  let refresh: Promise<void>;
  act(() => { refresh = refreshConversation(12); });
  const onEvent = mocks.watch.mock.calls[0][3];
  const message = { id: 9, role: 'assistant', content: '新正文', created_at: '', metadata: {} };
  act(() => onEvent({ id: 10, type: 'assistant.updated', data: { message } }));
  await act(async () => { finish({ ...state, messages: [] }); await refresh; });
  expect(hook.result.current.data?.messages[0].content).toBe('新正文');
  expect(hook.result.current.data?.last_event_id).toBe(10);
  act(() => window.dispatchEvent(new Event('chat:reset')));
  act(() => onEvent({ id: 11, type: 'assistant.updated', data: { message } }));
  expect(hook.result.current.data).toBeUndefined();
});

it('restores progress after reconnecting and refreshes when the page becomes visible', async () => {
  const pending = { ...state, messages: [], works: [], authorization_requests: [
    { id: 4, status: 'PENDING', admission_status: 'PENDING', created_at: '2026-12-04T06:30:00Z' },
  ] };
  mocks.get.mockResolvedValue(pending);
  const hook = renderHook(() => useChatConversation(12));
  await waitFor(() => expect(mocks.watch).toHaveBeenCalledOnce());
  const [,,, onEvent,, onReconnect] = mocks.watch.mock.calls[0];
  expect(hook.result.current.lastSyncedAt).toBeGreaterThan(0);
  mocks.get.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { onEvent(); });
  expect(hook.result.current.reconnecting).toBe(true);
  expect(hook.result.current.data?.authorization_requests?.[0].status).toBe('PENDING');
  mocks.get.mockResolvedValue({ ...pending, authorization_requests: [{ ...pending.authorization_requests[0], status: 'REJECTED' }] });
  await act(async () => { onReconnect(); });
  expect(hook.result.current.reconnecting).toBeFalsy();
  expect(hook.result.current.data?.authorization_requests?.[0].status).toBe('REJECTED');
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(mocks.get).toHaveBeenCalledTimes(4);
});

it('polls a pending authorization and stops polling once it is resolved', async () => {
  vi.useFakeTimers();
  try {
    const request = { id: 4, status: 'PENDING', admission_status: 'PENDING', created_at: '2026-12-04T06:30:00Z' };
    mocks.get.mockResolvedValueOnce({ ...state, messages: [], works: [], authorization_requests: [request] });
    mocks.get.mockResolvedValueOnce({ ...state, messages: [], works: [], authorization_requests: [{ ...request, status: 'REJECTED' }] });
    const hook = renderHook(() => useChatConversation(12));
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(hook.result.current.data?.authorization_requests?.[0].status).toBe('REJECTED');
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(mocks.get).toHaveBeenCalledTimes(2);
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
