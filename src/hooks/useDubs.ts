import { useEffect, useMemo, useState } from 'react';

import { playsOf } from '@/lib/dub';
import type { SearchResult } from '@/lib/types';

/** 網址 → 語言代碼；null 是聽不出來。換頁、關掉清單都還在 */
const known = new Map<string, string | null>();

/** 和 playsOf 一樣，已經聽出來的也算 */
export const knownPlays: typeof playsOf = (...args) =>
  playsOf(...args).map((play) => ({
    ...play,
    dub: play.dub ?? known.get(play.listen ?? '') ?? undefined,
  }));

/** 正在播的是哪種配音 */
export const dubPlaying = (
  item: Parameters<typeof playsOf>[0],
  at: number
): string | undefined => {
  const plays = knownPlays(item, at);
  return (plays.find(({ file }) => file === at) ?? plays[0]).dub;
};

/** undefined 是現在聽不到（片源斷線、排隊滿了），下次打開再問 */
const ask = async (
  source: string,
  url: string,
  signal: AbortSignal
): Promise<string | null | undefined> => {
  const response = await fetch('/api/dub', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, url }),
    signal,
  });
  return response.ok ? (await response.json()).lang : undefined;
};

/**
 * 請伺服器聽這些影片在說哪種語言，一次兩個。
 * on：清單真的打開、測速也做完了才聽，不跟測速搶頻寬。
 */
export const useDubs = (
  wanted: { item: SearchResult; listen?: string }[],
  on: boolean
) => {
  const [heard, setHeard] = useState(() => new Map(known));
  const active =
    on &&
    typeof window !== 'undefined' &&
    window.RUNTIME_CONFIG?.DUB_LISTENER === true;
  const list = useMemo(
    () => wanted.filter(({ listen }) => listen && !heard.has(listen)),
    [wanted, heard]
  );
  const key = active ? list.map(({ listen }) => listen).join('\n') : '';

  useEffect(() => {
    const [next] = list;
    if (!key || !next) return undefined;
    const quit = new AbortController();
    // 每聽好一批就會重畫，再接著聽後面的
    Promise.all(
      list.slice(0, 2).map(async ({ item, listen = '' }) => {
        const lang = await ask(item.source, listen, quit.signal).catch(
          () => undefined
        );
        if (lang !== undefined) known.set(listen, lang);
        return [listen, lang ?? null] as const;
      })
    ).then((done) => {
      if (!quit.signal.aborted)
        setHeard((now) => new Map([...Array.from(now), ...done]));
    });
    return () => quit.abort();
    // key 就是 list 的內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { heard, listening: Boolean(key) };
};
