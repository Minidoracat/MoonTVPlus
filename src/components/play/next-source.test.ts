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

  it('配音不一樣的不推薦；同一筆有兩種配音的挑對的那個檔', () => {
    const mandarin = { ...film('b', 1), title: '片子国语' };
    const both = {
      ...film('c', 2),
      episodes_titles: ['HD中字', 'HD国语'],
    };
    const next = (sources: SearchResult[], dub?: string) =>
      findNextSource({
        sources: [film('one', 1), ...sources],
        source: 'one',
        id: '7',
        episodeIndex: 0,
        dub,
        tests: new Map(),
        failed: new Set(),
      });
    expect(next([mandarin])).toBeUndefined();
    expect(next([mandarin], 'zh')?.item.source).toBe('b');
    expect(next([mandarin, both])).toMatchObject({
      item: { source: 'c' },
      file: 0,
    });
    expect(next([both], 'zh')?.file).toBe(1);
  });

  it('有這一集的先挑', () => {
    const list = [film('one', 3), film('two', 1), film('three', 3)];
    expect(pick(list, { episodeIndex: 2 })).toEqual(['three', undefined]);
  });
});
