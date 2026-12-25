import type { SearchResult } from '@/lib/types';

import {
  filterOptions,
  matchesFilter,
  NO_FILTER,
  partlyMatches,
  withoutSeason,
} from './filter';

const item = (source: string, title: string, year: string) =>
  ({ source, source_name: `${source} 站`, title, year } as SearchResult);

const groups = [
  [item('a', '星海列車', '2024'), item('emby_1', '星海列車', '')],
  [item('b', '星海列車 劇場版', '2025')],
  [item('b', '星海列車 花絮', '')],
];

describe('篩選搜尋結果', () => {
  it('合成一張的卡，任何一個來源對得上就留下', () => {
    const left = groups.filter((group) =>
      matchesFilter(group, { ...NO_FILTER, source: 'emby_1' })
    );
    expect(left).toEqual([groups[0]]);
  });

  it('沒寫年份的可以單獨選，排在最後', () => {
    const { year } = filterOptions(groups, NO_FILTER);
    expect(year.map((option) => option.value)).toEqual([
      '2025',
      '2024',
      'unknown',
    ]);
    expect(
      groups.filter((group) =>
        matchesFilter(group, { ...NO_FILTER, year: 'unknown' })
      )
    ).toEqual([groups[2]]);
  });

  it('私人影庫排最前面，只列出和其他條件搭得起來的', () => {
    const all = filterOptions(groups, NO_FILTER);
    expect(all.source.map((option) => option.value)).toEqual([
      'emby_1',
      'a',
      'b',
    ]);
    const picked = filterOptions(groups, { ...NO_FILTER, source: 'b' });
    expect(picked.year.map((option) => option.value)).toEqual([
      '2025',
      'unknown',
    ]);
    // 選了的那一組自己還是列得出其他選項，才換得掉
    expect(picked.source).toHaveLength(3);
  });
});

describe('片名只對到一部分', () => {
  it.each([
    ['星海怎知我心意', ['星海列車 第三季'], true],
    ['Star Wars', ['星海列車', 'Star Train'], true],
    // 只有一個字一樣、英文只對到兩個字母都不算
    ['海邊的鋼琴', ['星海列車'], false],
    ['Stay', ['Star Train'], false],
  ])('%s', (title, terms, expected) => {
    expect(partlyMatches(title, terms)).toBe(expected);
  });
});

describe('拿掉第幾季', () => {
  it.each([
    ['星海列車 第三季', '星海列車'],
    ['星海列車第 2 季 國語', '星海列車'],
    ['Dark Season 2', 'Dark'],
    // 季和集連在一起寫，不硬拆
    ['Dark S02E03', ''],
    ['星海列車', ''],
    ['第一季', ''],
  ])('%s', (query, expected) => {
    expect(withoutSeason(query)).toBe(expected);
  });
});
