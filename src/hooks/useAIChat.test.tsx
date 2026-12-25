import { act, renderHook, waitFor } from '@testing-library/react';
import { webcrypto } from 'crypto';
import { TextDecoder, TextEncoder } from 'util';

import { useAIChat } from './useAIChat';

const event = (data: object) =>
  new TextEncoder().encode(`data: ${JSON.stringify(data)}\n`);

/** 給完這些就一直等，直到被中止 */
const hangAfter = (...events: object[]) =>
  jest.fn(async (_url: string, { signal }: RequestInit) => ({
    ok: true,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: () => {
          const next = events.shift();
          return next
            ? Promise.resolve({ value: event(next) })
            : new Promise((_resolve, reject) => {
                const stop = () =>
                  reject(new DOMException('Aborted', 'AbortError'));
                if (signal?.aborted) stop();
                signal?.addEventListener('abort', stop);
              });
        },
      }),
    },
  }));

beforeAll(() => {
  Object.assign(globalThis, { TextDecoder });
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
});
beforeEach(() => sessionStorage.clear());

it('停止回答：寫好的和查到的留著，馬上問得了下一題，也帶得到前面寫的', async () => {
  globalThis.fetch = hangAfter(
    { type: 'tool', name: 'web_search', status: 'start' },
    { type: 'tool', name: 'web_search', status: 'done', ok: true },
    { text: '寫到一半' },
    { type: 'tool', name: 'fetch_page', status: 'start' }
  ) as never;
  const { result } = renderHook(() => useAIChat('開場白'));
  act(() => result.current.ask('第一題'));
  await waitFor(() =>
    expect(result.current.messages[2].toolCalls).toHaveLength(2)
  );

  await act(async () => result.current.stop());
  expect(result.current.streaming).toBe(false);
  expect(result.current.messages[2]).toMatchObject({
    content: '寫到一半',
    reason: 'stopped',
    toolCalls: [{ name: 'web_search', ok: true }],
  });

  const next = hangAfter({ text: '第二題的' });
  globalThis.fetch = next as never;
  act(() => result.current.ask('第二題'));
  await waitFor(() =>
    expect(result.current.messages[4]?.content).toBe('第二題的')
  );
  expect(result.current.messages[2].content).toBe('寫到一半');
  const { history } = JSON.parse(String(next.mock.calls[0][1].body));
  expect(history).toMatchObject([
    { content: '第一題' },
    { content: '寫到一半' },
  ]);
});

it('還沒寫出東西就停止，下一題不帶那一題', async () => {
  globalThis.fetch = hangAfter() as never;
  const { result } = renderHook(() => useAIChat('開場白'));
  act(() => result.current.ask('第一題'));
  await act(async () => result.current.stop());
  expect(result.current.messages[2]).toMatchObject({
    content: '',
    reason: 'stopped',
    retryMessage: '第一題',
  });

  const next = hangAfter();
  globalThis.fetch = next as never;
  act(() => result.current.ask('第二題'));
  expect(JSON.parse(String(next.mock.calls[0][1].body)).history).toEqual([]);
});
