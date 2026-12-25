import type { SearchResult } from '@/lib/types';

import { findNextSource } from './next-source';

const film = (source: string, episodes: number, lines: string[] = []) =>
  ({
    source,
    id: '7',
    title: '片子',
    episodes: Array(episodes).fill('網址'),
    lines: lines.map((name) => ({
      name,
      episodes: Array(episodes).fill('網址'),
      episodes_titles: [],
    })),
  } as unknown as SearchResult);

const pick = (
  sources: SearchResult[],
  bad: { tests?: string[]; failed?: string[]; episodeIndex?: number } = {}
) => {
  const next = findNextSource({
    sources,
    source: 'one',
    id: '7',
    episodeIndex: bad.episodeIndex ?? 0,
    tests: new Map(bad.tests?.map((key) => [key, { hasError: true }])),
    failed: new Set(bad.failed),
  });
  return next && [next.item.source, next.line];
};

describe('換下一個來源', () => {
  it('換過去也不行的，下次往後找，不會一直試同一個', () => {
    const list = ['one', 'two', 'three'].map((name) => film(name, 3));
    expect(pick(list)).toEqual(['two', undefined]);
    expect(pick(list, { failed: ['two-7'] })).toEqual(['three', undefined]);
    expect(pick(list, { failed: ['two-7', 'three-7'] })).toBeUndefined();
  });

  it('TVBox 挑測得過的線路，全部測不過才跳過這個來源', () => {
    const list = [
      film('one', 3),
      film('tvbox:a', 3, ['甲', '乙']),
      film('b', 3),
    ];
    expect(pick(list)).toEqual(['tvbox:a', '甲']);
    expect(pick(list, { tests: ['tvbox:a-7#甲'] })).toEqual(['tvbox:a', '乙']);
    expect(pick(list, { tests: ['tvbox:a-7#甲', 'tvbox:a-7#乙'] })).toEqual([
      'b',
      undefined,
    ]);
  });

  it('有這一集的先挑', () => {
    const list = [film('one', 3), film('two', 1), film('three', 3)];
    expect(pick(list, { episodeIndex: 2 })).toEqual(['three', undefined]);
  });
});
