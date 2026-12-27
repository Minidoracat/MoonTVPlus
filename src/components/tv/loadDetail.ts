import { isDubSet, isOtherDub, splitDub } from '@/lib/dub';
import { searchAgain } from '@/lib/search-again';
import {
  getTVSearchYear,
  inferTVSearchType,
  selectTVSearchSources,
  uniqueTVPlaySources,
} from '@/lib/tv-search';
import type { SearchResult } from '@/lib/types';

import { fetchSearchResults, fetchTVSourceDetail } from './player/utils';
import { searchTV } from './searchStream';

export interface TVAsked {
  source: string | null;
  id: string | null;
  title: string | null;
  fileName: string | null;
  line: string | null;
  year: string | null;
  stype: string | null;
  searchQuery: string | null;
}

/** 指定的來源這麼久沒回，就同時找別的 */
const SLOW_MS = 5000;

/** 同一部片的來源；網址指定的那個排第一 */
const matching = (
  list: SearchResult[],
  { source, id, title, year, stype }: TVAsked,
  direct?: SearchResult
) => {
  const selected =
    list.find((item) => item.source === source && item.id === id) ??
    direct ??
    selectTVSearchSources(list, { title: title ?? '', year, stype })[0];
  if (!selected) return [];
  return selectTVSearchSources(
    list,
    {
      title: selected.title,
      year: year || getTVSearchYear(selected),
      // 看過的紀錄有兩個檔就當影集；其實是兩種配音的話，要找的是電影
      stype: isDubSet(selected.episodes_titles)
        ? 'movie'
        : stype || inferTVSearchType(selected),
    },
    direct ?? selected
  );
};

/**
 * 找這部片有哪些來源。網址指定的那個先交出來就能播，其他的邊找邊補，
 * 不用等全部來源回話（慢的要十幾秒）。指定的那個很慢時，它晚點回來再補進清單。
 * 都找不到才 reject。
 */
export const loadTVDetail = async (
  asked: TVAsked,
  /** pending：網址指定的那個還沒回話，清單裡先只有別的 */
  onFound: (sources: SearchResult[], pending: boolean) => void,
  signal: AbortSignal
) => {
  const { source, id } = asked;
  let direct: SearchResult | undefined;
  let list: SearchResult[] = [];
  let pending = false;
  let problem = new Error('找不到這部片的來源，等一下再試，或用別的片名搜尋');
  /** 第一個會自動播。只找到其他配音版時先不交，全部問完真的沒有別的才用 */
  const show = (wanted = asked, anyDub = false) => {
    const sources = matching(list, wanted, direct);
    if (!sources.length) return false;
    if (!direct && !anyDub && isOtherDub(sources[0], wanted.title ?? ''))
      return false;
    if (!signal.aborted) onFound(sources, pending);
    return true;
  };

  let pointed = Promise.resolve();
  if (source && id) {
    pending = true;
    pointed = fetchTVSourceDetail({ ...asked, source, id }).then(
      (detail) => {
        direct = detail;
        pending = false;
        show();
      },
      (error: Error) => {
        problem = error;
        pending = false;
        show();
      }
    );
    // 沒有片名就沒辦法找別的，只能等它
    await (asked.title
      ? Promise.race([
          pointed,
          new Promise((done) => window.setTimeout(done, SLOW_MS)),
        ])
      : pointed);
  }
  if (signal.aborted) return;

  // 片名帶著「国语」去找，只找得到國語版
  const query = splitDub(
    asked.searchQuery || asked.title || direct?.title
  ).title;
  if (!query) {
    throw source && id
      ? problem
      : new Error('不知道要播哪一部，返回重新選一次');
  }
  try {
    list = await searchTV(
      query,
      (results) => {
        list = results;
        show();
      },
      signal
    );
  } catch (error) {
    await pointed;
    if (direct || signal.aborted) return;
    throw error;
  }
  if (show()) return;
  await pointed;
  if (direct || signal.aborted) return;
  /** 同一年的其他配音版；有的話年份就是對的，同名不同年的是別部 */
  const dubs = matching(list, asked);
  // 片單寫的年份常跟來源差一兩年，全部找完還是沒有就不管年份
  if (!dubs.length && show({ ...asked, year: null })) return;
  // 每個來源都沒有同名的，換別的譯名再找一次
  if (!source && asked.title) {
    const { same, more } = await searchAgain(
      {
        title: asked.title,
        year: asked.year,
        first: list,
        fits: (item) => {
          const type = inferTVSearchType(item);
          return !asked.stype || !type || type === asked.stype;
        },
      },
      fetchSearchResults
    );
    if (signal.aborted) return;
    if (same.length) {
      onFound(uniqueTVPlaySources([...same, ...dubs]), false);
      const all = await more;
      if (!signal.aborted)
        onFound(uniqueTVPlaySources([...all, ...dubs]), false);
      return;
    }
  }
  if (show(asked, true)) return;
  throw problem;
};
