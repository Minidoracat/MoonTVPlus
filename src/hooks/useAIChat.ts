'use client';

import { useEffect, useRef, useState } from 'react';

import {
  type ChatEvent,
  type ChatMessage,
  eventReader,
  toolKey,
} from '@/lib/ai-chat';
import type { VideoContext } from '@/lib/ai-orchestrator';
import { viewerKey } from '@/lib/safe-mode.client';
import { useSearchSession } from '@/hooks/use-search-session';

// 沒開串流的站要整篇寫完才回，等久一點；串流的話兩分鐘沒有新東西就是斷了
const FIRST_WAIT = 300_000;
const NEXT_WAIT = 120_000;

/** 這部片（或整站）的對話存在哪；換片、換帳號、開關安全模式就是另一份，所以拿它當元件的 key */
export const chatKey = (context?: VideoContext) =>
  `ai-chat-${viewerKey()}-${
    context?.title
      ? `${context.title}-${context.year || ''}-${context.type || ''}`
      : 'general'
  }`;

const load = (key: string): ChatMessage[] | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!Array.isArray(saved) || !saved.length) return null;
    const last: ChatMessage = saved[saved.length - 1];
    // 答到一半關掉或重新整理
    if (last.role === 'assistant' && !last.content && !last.error) {
      saved[saved.length - 1] = {
        ...last,
        error: true,
        reason: 'left',
        retryMessage: saved[saved.length - 2]?.content,
      };
    }
    return saved;
  } catch {
    return null;
  }
};

const save = (key: string, messages: ChatMessage[]) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(messages));
  } catch {
    // 瀏覽器不給存，或存滿了：這次對話照樣能用，重新整理才會不見
  }
};

export interface AIChat {
  /** 第一則是開場白 */
  messages: ChatMessage[];
  streaming: boolean;
  ask: (question: string) => void;
  /** 停在這裡：寫好的留著，馬上可以問下一題 */
  stop: () => void;
  retry: () => void;
  clear: () => void;
}

/** AI 問片的對話：面板和整頁共用。呼叫的元件要用 chatKey 當 key */
export function useAIChat(
  welcome: string,
  context?: VideoContext,
  onStreamingChange?: (streaming: boolean) => void
): AIChat {
  const key = chatKey(context);
  const { getSessionId, resetSession } = useSearchSession(key);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: welcome },
  ]);
  const [streaming, setStreaming] = useState(false);
  /** 結束正在回答的那一題，要給原因 */
  const request = useRef<((reason: string) => void) | null>(null);

  useEffect(() => {
    const saved = load(key);
    if (saved) setMessages(saved);
    return () => request.current?.('left');
  }, [key]);

  useEffect(() => {
    onStreamingChange?.(streaming);
  }, [streaming, onStreamingChange]);

  const send = async (question: string, before: ChatMessage[]) => {
    const text = question.trim();
    if (!text || streaming) return;
    const abort = new AbortController();
    let ended = '';
    const end = (reason: string) => {
      ended = reason;
      abort.abort();
    };
    request.current = end;
    let timer = 0;
    const waitUpTo = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => end('timeout'), ms);
    };

    const asked: ChatMessage[] = [...before, { role: 'user', content: text }];
    let answer: ChatMessage = { role: 'assistant', content: '' };
    const show = (change: Partial<ChatMessage>) => {
      answer = { ...answer, ...change };
      if (request.current === end) setMessages([...asked, answer]);
    };
    const compressed = (summary: string) =>
      show({
        compressedSummaries: [
          ...(answer.compressedSummaries ?? []),
          `【较早对话已压缩】\n${summary}`,
        ],
      });

    let failure = '';
    const handle = (event: ChatEvent) => {
      if (event.type === 'tool' && event.name) {
        const { name, status, args, result, ok } = event;
        const calls = answer.toolCalls ?? [];
        if (status === 'start') {
          show({
            toolCalls: [...calls, { name, key: toolKey(name, args), args }],
          });
          return;
        }
        // 同一種資料可能同時查好幾次，回來一次只算一次
        const at = calls.findIndex(
          (call) => call.name === name && call.ok === undefined
        );
        show({
          toolCalls: calls.map((call, index) =>
            index === at
              ? { ...call, result, ok: status !== 'failed' && ok !== false }
              : call
          ),
        });
      } else if (event.type === 'context_compressed') {
        if (event.summary) compressed(event.summary);
      } else if (event.error) {
        failure = String(event.error);
      } else if (event.text) {
        show({ content: answer.content + event.text });
      }
    };

    setStreaming(true);
    show({});
    save(key, [...asked, answer]);
    waitUpTo(FIRST_WAIT);
    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          context,
          // 開場白不是 AI 說的；沒答出來的那一題也不用帶
          history: before
            .slice(1)
            .filter(
              (message, index, rest) =>
                !(message.error && !message.content) &&
                !(rest[index + 1]?.error && !rest[index + 1].content)
            ),
          searchSessionId: getSessionId(),
        }),
        signal: abort.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          data.error || data.details || `HTTP ${response.status}`
        );
      }
      if (
        response.headers.get('content-type')?.includes('text/event-stream') &&
        response.body
      ) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const read = eventReader();
        for (;;) {
          waitUpTo(NEXT_WAIT);
          const { done, value } = await reader.read();
          if (done) break;
          read(decoder.decode(value, { stream: true })).forEach(handle);
        }
        read().forEach(handle);
      } else {
        const data = await response.json();
        if (data.compressedSummary) compressed(data.compressedSummary);
        if (data.error) failure = String(data.error);
        else show({ content: data.content || '' });
      }
      if (failure) throw new Error(failure);
      if (!answer.content.trim()) throw new Error('');
    } catch (error) {
      let reason = (error as Error).message;
      // fetch 斷線一律丟 TypeError
      if (error instanceof TypeError) reason = 'network';
      if (ended) reason = ended;
      show({ error: true, reason, retryMessage: text });
    }
    window.clearTimeout(timer);
    // 對話被清掉了，這份回答不要再存回去
    if (request.current !== end) return;
    const calls = answer.toolCalls ?? [];
    if (calls.some((call) => call.ok === undefined)) {
      // 還沒回來的查詢當成沒查到；自己按停止的不是沒查到，拿掉就好
      show({
        toolCalls:
          ended === 'stopped'
            ? calls.filter((call) => call.ok !== undefined)
            : calls.map((call) => ({ ...call, ok: call.ok ?? false })),
      });
    }
    save(key, [...asked, answer]);
    request.current = null;
    setStreaming(false);
  };

  const clear = () => {
    request.current?.('left');
    request.current = null;
    setStreaming(false);
    try {
      sessionStorage.removeItem(key);
    } catch {
      // 不能存就沒有東西要清
    }
    resetSession();
    setMessages([{ role: 'assistant', content: welcome }]);
  };

  return {
    messages,
    streaming,
    ask: (question) => void send(question, messages),
    stop: () => request.current?.('stopped'),
    retry: () => {
      const { retryMessage } = messages[messages.length - 1];
      if (retryMessage) void send(retryMessage, messages.slice(0, -2));
    },
    clear,
  };
}
