import type { SearchResult } from '@/lib/types';

import { loadTVDetail } from './loadDetail';
import { fetchSearchResults, fetchTVSourceDetail } from './player/utils';
import { searchTV } from './searchStream';

jest.mock('./player/utils', () => ({
  fetchSearchResults: jest.fn(),
  fetchTVSourceDetail: jest.fn(),
}));
jest.mock('./searchStream', () => ({ searchTV: jest.fn() }));

const film = (source: string) =>
  ({
    source,
    id: '1',
    title: '繁花',
    year: '2023',
    episodes: ['a', 'b'],
  } as SearchResult);

/** 指定的來源先不回話，由測試決定它什麼時候回；別的來源馬上找得到 */
const load = (others: SearchResult[]) => {
  let answer: (detail: SearchResult) => void = jest.fn();
  let fail: (error: Error) => void = jest.fn();
  jest.mocked(fetchTVSourceDetail).mockReturnValue(
    new Promise((resolve, reject) => {
      answer = resolve;
      fail = reject;
    })
  );
  jest.mocked(searchTV).mockResolvedValue(others);
  const seen: string[] = [];
  const done = loadTVDetail(
    {
      source: 'slow',
      id: '1',
      title: '繁花',
      fileName: null,
      line: null,
      year: null,
      stype: null,
      searchQuery: null,
    },
    (list, pending) =>
      seen.push(list.map((item) => item.source) + (pending ? ' 還在等' : '')),
    new AbortController().signal
  );
  return { seen, done, answer, fail };
};

/** 讓已經回話的 Promise 接著往下跑 */
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(searchTV).mockReset();
});
afterEach(() => jest.useRealTimers());

it('指定的來源五秒沒回就先找別的，它晚點回來還是排第一', async () => {
  const { seen, done, answer } = load([film('other')]);
  jest.advanceTimersByTime(4900);
  await settle();
  expect(searchTV).not.toHaveBeenCalled();

  jest.advanceTimersByTime(100);
  await done;
  expect(seen).toEqual(['other 還在等']);

  answer(film('slow'));
  await settle();
  expect(seen[1]).toBe('slow,other');
});

it('等了很久還是壞的，會說不用再等了', async () => {
  const { seen, done, fail } = load([film('other')]);
  jest.advanceTimersByTime(5000);
  await done;
  fail(new Error('連不上'));
  await settle();
  expect(seen).toEqual(['other 還在等', 'other']);
});

it('每個來源都沒有同名的，用別的譯名找到就播；片型不同的不算', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ names: ['上海往事'] }),
  });
  jest.mocked(searchTV).mockResolvedValue([]);
  const renamed = { ...film('other'), title: '上海往事' };
  jest
    .mocked(fetchSearchResults)
    .mockResolvedValue([
      { ...renamed, source: 'movie', class: '电影' },
      renamed,
    ]);
  const onFound = jest.fn();
  await loadTVDetail(
    {
      source: null,
      id: null,
      title: '繁花',
      fileName: null,
      line: null,
      year: '2023',
      stype: 'tv',
      searchQuery: null,
    },
    onFound,
    new AbortController().signal
  );
  expect(onFound).toHaveBeenLastCalledWith([renamed], false);
});

it('先找到國語版時先不交，免得自動播國語；真的只有國語版才用', async () => {
  const plain = { ...film('b'), title: '爱宠大机密', year: '2016' };
  const mandarin = { ...plain, source: 'a', title: '爱宠大机密国语' };
  const ask = async (all: SearchResult[]) => {
    jest.mocked(searchTV).mockImplementation(async (_query, onResults) => {
      onResults([mandarin]);
      return all;
    });
    jest.mocked(fetchSearchResults).mockResolvedValue([]);
    global.fetch = jest.fn().mockResolvedValue({ ok: false });
    const seen: string[] = [];
    await loadTVDetail(
      {
        source: null,
        id: null,
        title: '爱宠大机密',
        fileName: null,
        line: null,
        year: '2016',
        stype: null,
        searchQuery: null,
      },
      (list) => seen.push(list.map((item) => item.source).join()),
      new AbortController().signal
    );
    return seen;
  };
  expect(await ask([mandarin, plain])).toEqual(['b,a']);
  expect(await ask([mandarin])).toEqual(['a']);
  // 同名不同年的是別部，不能搶在同一年的國語版前面
  expect(await ask([mandarin, { ...plain, year: '2019' }])).toEqual(['a']);
});

it('別的來源也沒有時，等到原本的來源回話才算找不到', async () => {
  const { done, fail } = load([]);
  jest.advanceTimersByTime(5000);
  await settle();
  fail(new Error('連不上'));
  await expect(done).rejects.toThrow('連不上');
});
