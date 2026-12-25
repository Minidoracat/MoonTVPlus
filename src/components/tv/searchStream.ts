import { letters } from '@/lib/film';
import type { SearchResult } from '@/lib/types';

import { partlyMatches } from '@/components/search/filter';

import {
  cacheTVSearchResults,
  fetchSearchResults,
  getCachedSearchResults,
} from './player/utils';

const FLUSH_MS = 200;

/**
 * 有些來源找不到時會亂給一堆，只留片名對得上的。
 * 一部都沒有時，loose 會放寬成只對到一部分的；還在找的時候先不要放寬，才不會一下多一下少。
 */
export const namedLike = (
  results: SearchResult[],
  query: string,
  simplify: (text: string) => string,
  loose = false
) => {
  if (localStorage.getItem('exactSearch') === 'false') return results;
  const wanted = letters(query);
  const names = results.map(({ title }) => simplify(title));
  const exact = results.filter((_, at) => letters(names[at]).includes(wanted));
  return exact.length || !loose
    ? exact
    : results.filter((_, at) => partlyMatches(names[at], [query]));
};

/** 站長或這台電視關掉「邊找邊出現」時，等全部找完才顯示 */
const wantsStream = () => {
  const saved = localStorage.getItem('fluidSearch');
  if (saved !== null) return saved !== 'false';
  const { RUNTIME_CONFIG: config = {} } = window as {
    RUNTIME_CONFIG?: { FLUID_SEARCH?: boolean };
  };
  return config.FLUID_SEARCH !== false;
};

/** 每個來源找完就先用 onMore 交出目前找到的，全部找完才 resolve */
export const searchTV = (
  query: string,
  onMore: (results: SearchResult[]) => void,
  signal: AbortSignal
): Promise<SearchResult[]> => {
  // 等的時候已經改找別的字
  if (signal.aborted) return Promise.reject(signal.reason);
  const cached = getCachedSearchResults(query);
  if (cached) return Promise.resolve(cached);
  if (!wantsStream() || !window.EventSource) return fetchSearchResults(query);

  return new Promise((resolve, reject) => {
    const found: SearchResult[] = [];
    let timer = 0;
    const stream = new EventSource(
      `/api/search/ws?q=${encodeURIComponent(query)}`
    );
    const stop = () => {
      window.clearTimeout(timer);
      stream.close();
    };
    signal.addEventListener('abort', () => {
      stop();
      reject(signal.reason);
    });
    stream.onmessage = ({ data }) => {
      const event = JSON.parse(data);
      if (event.type === 'source_result' && event.results?.length) {
        found.push(...event.results);
        // 很多來源常常一起回來，合起來畫一次，電視才不會卡
        timer ||= window.setTimeout(() => {
          timer = 0;
          onMore([...found]);
        }, FLUSH_MS);
      } else if (event.type === 'complete') {
        stop();
        cacheTVSearchResults(query, found);
        resolve(found);
      }
    };
    stream.onerror = () => {
      stop();
      // 中途斷線：找到的先用；一部都沒有就改用一般搜尋再試一次
      resolve(found.length ? found : fetchSearchResults(query));
    };
  });
};
