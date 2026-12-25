'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { getMusic, readCache, writeCache } from './browse';

interface State<T> {
  path?: string | null;
  data?: T;
  error?: boolean;
  busy?: boolean;
}

/**
 * 讀一份音樂資料。path 給 null 就先不讀。
 * pick 要寫在元件外面；它丟錯就當成讀不到，也不會存起來。
 */
export function useMusicData<T, Raw>(
  path: string | null,
  pick: (data: Raw) => T,
  options: {
    /** localStorage 的鍵：一小時內看過的直接顯示 */
    cache?: string;
    /** 有存的先顯示，還是去讀新的 */
    always?: boolean;
  } = {}
) {
  const { cache, always } = options;
  const [state, setState] = useState<State<T>>({});
  const turn = useRef(0);

  /** 重新讀，讀到了回 true */
  const load = useCallback(
    async (force: boolean) => {
      // 同一份也可能連讀兩次，只收最後一次的，先問的晚到就不要了
      const mine = (turn.current += 1);
      if (!path) return false;
      const kept = cache && !force ? readCache<T>(cache) : null;
      const done = !!kept?.fresh && !always;
      setState((old) => ({
        path,
        data: kept?.data ?? (old.path === path ? old.data : undefined),
        busy: !done,
      }));
      if (done) return true;
      try {
        const data = pick(await getMusic<Raw>(path));
        if (cache) writeCache(cache, data);
        if (turn.current === mine) setState({ path, data });
        return true;
      } catch {
        if (turn.current === mine) {
          setState((old) => ({ path, data: old.data, error: true }));
        }
        return false;
      }
    },
    [path, pick, cache, always]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const reload = useCallback(() => load(true), [load]);

  const now: State<T> = state.path === path ? state : {};
  return {
    data: now.data,
    /** 讀不到，手上也沒有可以先顯示的 */
    error: !!now.error && now.data === undefined,
    busy: !!now.busy,
    reload,
  };
}
