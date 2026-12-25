import { afterEach, expect, it, vi } from 'vitest';
import { watchConversation } from './chat';
function stream(text: string) { return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(text)); c.close(); } })); }
afterEach(() => vi.restoreAllMocks());
it('deduplicates events and resumes from the last server cursor using cookies', async () => {
  const controller = new AbortController();
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(stream('id: 8\nevent: run.updated\ndata: {}\n\nid: 8\nevent: run.updated\ndata: {}\n\n'))
    .mockResolvedValueOnce(stream('event: access.revoked\ndata: {}\n\n'));
  let changes = 0;
  const revoked = vi.fn(() => controller.abort());
  await watchConversation(12, 7, controller.signal, () => changes++, revoked);
  expect(fetcher.mock.calls[1][0]).toContain('after_event_id=8');
  expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: 'same-origin' });
  expect(changes).toBe(2); // event + reconnect snapshot
  expect(revoked).toHaveBeenCalledOnce();
});
it('decodes streamed content across byte and CRLF boundaries', async () => {
  const controller = new AbortController();
  const message = { id: 3, role: 'assistant', content: '### 结论\n\n查询完成。', metadata: { streaming: true } };
  const wire = new TextEncoder().encode(`id: 8\r\nevent: assistant.updated\r\ndata: ${JSON.stringify({ data: { message } })}\r\n\r\n`);
  const response = new Response(new ReadableStream({ start(c) { for (const byte of wire) c.enqueue(new Uint8Array([byte])); c.close(); } }));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
  const change = vi.fn((event) => { if (event) controller.abort(); });
  await watchConversation(12, 7, controller.signal, change, vi.fn());
  expect(change).toHaveBeenCalledExactlyOnceWith({ id: 8, type: 'assistant.updated', data: { message } });
});
