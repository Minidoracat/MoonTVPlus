import type { SearchResult } from '@/lib/types';

/** 篩選搜尋結果的條件；'all' 和 'none' 是沒有選 */
export interface SearchFilter {
  year: string;
  yearOrder: 'none' | 'desc' | 'asc';
  title: string;
  source: string;
}

export const NO_FILTER: SearchFilter = {
  year: 'all',
  yearOrder: 'none',
  title: 'all',
  source: 'all',
};

export interface FilterOption {
  value: string;
  label: string;
}

/** 自己存的檔案：OpenList 和 Emby */
export const isPrivateSource = (source: string) =>
  source === 'openlist' || source === 'emby' || source.startsWith('emby_');

const yearOf = (item: SearchResult) => item.year?.trim() || 'unknown';

/** 一張卡符不符合條件。合成一張的卡有好幾個來源，片名和年份看第一個 */
export const matchesFilter = (
  group: SearchResult[],
  filter: SearchFilter,
  except?: keyof SearchFilter
) =>
  (except === 'source' ||
    filter.source === 'all' ||
    group.some((item) => item.source === filter.source)) &&
  (except === 'title' ||
    filter.title === 'all' ||
    group[0].title === filter.title) &&
  (except === 'year' ||
    filter.year === 'all' ||
    yearOf(group[0]) === filter.year);

/** 每一組有哪些可以選：只列出和其他條件搭得起來的 */
export const filterOptions = (
  groups: SearchResult[][],
  filter: SearchFilter
) => {
  const left = (except: keyof SearchFilter) =>
    groups.filter((group) => matchesFilter(group, filter, except));
  const plain = (values: string[]) =>
    Array.from(new Set(values), (value) => ({ value, label: value }));

  const years = plain(left('year').map((group) => yearOf(group[0])));
  const titles = plain(left('title').map((group) => group[0].title));
  const sources = new Map(
    left('source').flatMap((group) =>
      group
        .filter((item) => item.source && item.source_name)
        .map((item): [string, string] => [item.source, item.source_name])
    )
  );

  return {
    year: years
      .sort((a, b) => (parseInt(b.value) || 0) - (parseInt(a.value) || 0))
      .map((option) =>
        option.value === 'unknown' ? { ...option, label: '沒寫年份' } : option
      ),
    title: titles
      .filter((option) => option.value?.trim())
      .sort((a, b) => a.label.localeCompare(b.label)),
    // 私人影庫排最前面
    source: Array.from(sources, ([value, label]) => ({ value, label })).sort(
      (a, b) =>
        Number(isPrivateSource(b.value)) - Number(isPrivateSource(a.value)) ||
        a.label.localeCompare(b.label)
    ),
  };
};

/** 片名只對到一部分：有相鄰的兩個字，或一個英文單字，和打的字（或別名）一樣 */
export const partlyMatches = (title: string, terms: string[]) => {
  const name = title.toLowerCase();
  return terms.some((term) => {
    const text = term.toLowerCase();
    const words = text.match(/[a-z\d]{3,}/g) ?? [];
    const pairs = Array.from(text, (char, index) => char + text[index + 1]);
    return (
      words.some((word) => name.includes(word)) ||
      pairs.some((pair) => /^[^\s\w]{2}$/.test(pair) && name.includes(pair))
    );
  });
};

/** 拿掉「第幾季」和後面的字；沒有季數就回傳空字串 */
export const withoutSeason = (query: string) => {
  const short = query
    .replace(/\s*第\s*[\d一二三四五六七八九十兩两]+\s*季.*$/, '')
    .replace(/\s+(s\d{1,2}|season\s*\d+)\b.*$/i, '')
    .trim();
  return short === query.trim() ? '' : short;
};
