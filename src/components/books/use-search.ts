'use client';

import { useEffect, useState } from 'react';

import type { BookSearchResult } from '@/lib/book.types';

import { toast } from '@/components/ui';

import { mergeBooks } from './books';
import { getJson } from './use-books';

const LAST = 'book_search_state';
const EMPTY: BookSearchResult = { results: [], failedSources: [] };

export interface LastSearch {
  q: string;
  sourceId: string;
  result: BookSearchResult;
}

const cacheKey = (q: string, sourceId: string) =>
  `book_search_cache_${sourceId || 'all'}_${q}`;

const readStored = <T>(key: string): T | null => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};

const store = (q: string, sourceId: string, result: BookSearchResult) => {
  try {
    sessionStorage.setItem(cacheKey(q, sourceId), JSON.stringify(result));
    sessionStorage.setItem(LAST, JSON.stringify({ q, sourceId, result }));
  } catch {
    // 存不下就算了，下次重新找
  }
};

/** 上次找的字和結果；沒有就是 null */
export const lastSearch = () => {
  const last = readStored<LastSearch>(LAST);
  return last?.q && last.result?.results?.length ? last : null;
};

/** 使用者可以關掉「找到的先出來」，改成全部找完再一次顯示 */
const wantsStream = () => {
  try {
    const saved = localStorage.getItem('fluidSearch');
    if (saved !== null) return JSON.parse(saved) !== false;
  } catch {
    // 讀不到就用網站的設定
  }
  return (
    (window as Window & { RUNTIME_CONFIG?: { FLUID_SEARCH?: boolean } })
      .RUNTIME_CONFIG?.FLUID_SEARCH !== false
  );
};

const searchUrl = (path: string, q: string, sourceId: string) =>
  `/api/books/search${path}?${new URLSearchParams({
    q,
    ...(sourceId && { sourceId }),
  })}`;

interface State {
  result: BookSearchResult;
  busy: boolean;
  /** 找到一半斷掉，後面的書庫都沒有找 */
  broken: boolean;
  total: number;
  done: number;
}

const IDLE: State = {
  result: EMPTY,
  busy: false,
  broken: false,
  total: 0,
  done: 0,
};

/** 找書：q 和 sourceId 跟著網址走，每個書庫找完就先把結果交出來 */
export function useBookSearch(q: string, sourceId: string) {
  const key = cacheKey(q, sourceId);
  /** 記著是哪一次搜尋的結果，換字以後慢到的舊結果不會混進來 */
  const [state, setState] = useState<State & { key: string }>({
    ...IDLE,
    key: '',
  });
  const [round, setRound] = useState(0);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!q) return;
    const cached = readStored<BookSearchResult>(key);
    if (cached) {
      setState({ ...IDLE, result: cached, key });
      return;
    }

    let closed = false;
    let result = EMPTY;
    const show = (change: Partial<State>) => {
      if (!closed) setState((prev) => ({ ...prev, ...change, result }));
    };
    const finish = (broken: boolean) => {
      show({ busy: false, broken });
      if (!broken && !closed) store(q, sourceId, result);
    };
    setState({ ...IDLE, busy: true, key });

    if (!wantsStream()) {
      getJson<BookSearchResult>(searchUrl('', q, sourceId))
        .then((data) => {
          result = {
            results: mergeBooks([], data.results ?? []),
            failedSources: data.failedSources ?? [],
          };
          finish(false);
        })
        .catch(() => finish(true));
      return () => {
        closed = true;
      };
    }

    const stream = new EventSource(searchUrl('/ws', q, sourceId));
    const end = (broken: boolean) => {
      stream.close();
      finish(broken);
    };
    stream.onmessage = ({ data }) => {
      const event = JSON.parse(data);
      if (event.type === 'start') show({ total: event.totalSources });
      if (event.type === 'source_result') {
        result = {
          ...result,
          results: mergeBooks(result.results, event.results ?? []),
        };
        show({ done: event.completedSources });
      }
      if (event.type === 'source_error') {
        const { sourceId: id, sourceName, error } = event;
        result = {
          ...result,
          failedSources: [
            ...result.failedSources,
            { sourceId: id, sourceName, error },
          ],
        };
        show({ done: event.completedSources });
      }
      if (event.type === 'complete') end(false);
      if (event.type === 'error') end(true);
    };
    stream.onerror = () => end(true);
    return () => {
      closed = true;
      stream.close();
    };
  }, [q, sourceId, key, round]);

  // 網址剛換、上面那段還沒跑時，手上的還是上一次的結果
  const { result, busy, broken, total, done } =
    state.key === key ? state : { ...IDLE, busy: !!q };

  return {
    result,
    busy,
    broken,
    total,
    done,
    retrying,
    /** 不看存著的結果，重新找一次。word 是接著要換成的字 */
    again: (word = q) => {
      sessionStorage.removeItem(cacheKey(word, sourceId));
      if (word === q) setRound((value) => value + 1);
    },
    /** 只再找一次剛才沒回應的書庫，已經找到的留著 */
    retryFailed: async () => {
      setRetrying(true);
      const answers = await Promise.all(
        result.failedSources.map(
          (source): Promise<BookSearchResult> =>
            getJson<BookSearchResult>(searchUrl('', q, source.sourceId))
              .then((data) => ({
                results: data.results ?? [],
                failedSources: data.failedSources ?? [],
              }))
              .catch(() => ({ results: [], failedSources: [source] }))
        )
      );
      setRetrying(false);
      const next: BookSearchResult = {
        results: answers.reduce(
          (books, answer) => mergeBooks(books, answer.results),
          result.results
        ),
        failedSources: answers.flatMap((answer) => answer.failedSources),
      };
      store(q, sourceId, next);
      setState((prev) => (prev.key === key ? { ...prev, result: next } : prev));
      if (next.failedSources.length) toast('還是連不上', { bad: true });
    },
  };
}
