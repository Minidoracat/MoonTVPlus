import {
  deleteMangaShelf,
  fetchMangaChapterSummaries,
  fetchMangaShelfItem,
  fetchMangaVersions,
  saveMangaShelf,
} from '@/lib/db.client';
import type { MangaSearchItem, MangaShelfItem } from '@/lib/manga.types';

import {
  applyMangaShelfSwap,
  findMangaAlternative,
  planMangaShelfSwap,
  searchMangaAlternative,
  undoMangaShelfSwap,
  wasMangaAlternativeSearched,
} from './manga-alternative';
import { findStaleShelf, selectShelfEntries } from './manga-shelf';

let mockUsername = 'me';
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromBrowserCookie: () => ({ username: mockUsername }),
}));
let mockAdult = 'shown';
jest.mock('@/lib/db.client', () => ({
  currentMangaAdultView: () => mockAdult,
  fetchMangaVersions: jest.fn(),
  fetchMangaChapterSummaries: jest.fn(),
  fetchMangaShelfItem: jest.fn(),
  saveMangaShelf: jest.fn(),
  deleteMangaShelf: jest.fn(),
}));

const versions = fetchMangaVersions as jest.Mock;
const summaries = fetchMangaChapterSummaries as jest.Mock;

const book = { sourceId: 's', mangaId: '1', title: '書' } as MangaShelfItem;
const version = (id: string, latestChapterCount?: number, sourceId = 'x') =>
  ({ id, sourceId, sourceName: id, latestChapterCount } as MangaSearchItem);

beforeEach(() => {
  versions.mockReset();
  summaries.mockReset().mockResolvedValue({});
});

it('推薦確認讀得到、話數最多的；最多當場問 3 個，不問也不推薦已失效的與同一個來源的', async () => {
  versions.mockResolvedValue({
    versions: [
      version('same-source', 99, 's'),
      version('dead'),
      version('a'),
      version('b'),
      version('c'),
      version('d'),
      version('fresh', 30),
    ],
    similar: false,
  });
  summaries.mockResolvedValue({ 'x+a': { count: 0 }, 'x+b': { count: 76 } });

  // 0＝從沒讀到過，一樣是失效
  const found = await findMangaAlternative(book, { 's+1': 5, 'x+dead': 0 });

  expect(versions).toHaveBeenCalledWith('書', 's+1');
  expect(summaries).toHaveBeenCalledWith(
    ['a', 'b', 'c'].map((mangaId) => ({ sourceId: 'x', mangaId }))
  );
  expect(found).toMatchObject({ version: { id: 'b' }, count: 76, similar: false });
});

it('當場確認失敗時，仍推薦 6 小時內讀到過的版本，並保留「可能」標記', async () => {
  versions.mockResolvedValue({
    versions: [version('a'), version('fresh', 5)],
    similar: true,
  });
  summaries.mockRejectedValue(new Error('403'));
  expect(await findMangaAlternative(book, {})).toMatchObject({
    version: { id: 'fresh' },
    count: 5,
    similar: true,
  });
});

it('沒有一個讀得到就不推薦；問不到的不能當成沒有', async () => {
  versions.mockResolvedValue({
    versions: [version('a'), version('b')],
    similar: false,
  });
  summaries.mockResolvedValue({ 'x+a': { count: 0 }, 'x+b': { count: 0 } });
  expect(await findMangaAlternative(book, {})).toBe('none');
  summaries.mockResolvedValue({ 'x+a': { count: 0 } });
  expect(await findMangaAlternative(book, {})).toBe('unconfirmed');

  // 第 4 個以後沒問過，也不能說沒有
  versions.mockResolvedValue({
    versions: ['a', 'b', 'c', 'd'].map((id) => version(id)),
    similar: false,
  });
  summaries.mockResolvedValue({
    'x+a': { count: 0 },
    'x+b': { count: 0 },
    'x+c': { count: 0 },
  });
  expect(await findMangaAlternative(book, {})).toBe('unconfirmed');
});

describe('去各來源找', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const noted = { ...book, title: '[作者] 甜點騎士 [DL版]' } as MangaShelfItem;
  const nothing = { versions: [], similar: false };
  const hit = { versions: [version('a', 5)], similar: false };
  const running = () => false;

  /** 每次搜尋的關鍵字與來源；failed 決定那一批有幾個來源失敗 */
  let searches: { q: string; ids: string[] }[];
  let failed: (ids: string[], q: string) => number;
  let plan: { sources: { id: string }[]; maxSources?: number };
  const realFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    jest.useFakeTimers().setSystemTime(100 * DAY);
    mockAdult = 'shown';
    searches = [];
    failed = () => 0;
    plan = {
      sources: ['s', '1', '2', '3', '4', '5', '6'].map((id) => ({ id })),
      maxSources: 50,
    };
    versions.mockResolvedValue(nothing);
    global.fetch = jest.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/manga/sources') {
        return { ok: true, json: async () => plan } as Response;
      }
      const ids = url.searchParams.get('sourceIds')?.split(',') ?? [];
      const q = url.searchParams.get('q') ?? '';
      searches.push({ q, ids });
      const count = failed(ids, q);
      if (count < 0) return { ok: false, status: 500 } as Response;
      return {
        ok: true,
        json: async () => ({
          results: [],
          attemptedSources: ids.length,
          failedSources: ids.slice(0, count),
        }),
      } as Response;
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  it('先搜拿掉註記的書名，找到就停；不查原本的來源，5 個一批', async () => {
    versions.mockResolvedValue(hit);
    expect(await searchMangaAlternative(noted, {}, running)).toMatchObject({
      version: { id: 'a' },
    });
    expect(searches).toEqual([
      { q: '甜點騎士', ids: ['1', '2', '3', '4', '5'] },
      { q: '甜點騎士', ids: ['6'] },
    ]);
  });

  it('找不到再用完整書名；7 天內不重找，安全模式另外算', async () => {
    // 整批失敗但別批有成功，仍算查完
    failed = (ids) => (ids.length === 1 ? 1 : 0);
    expect(wasMangaAlternativeSearched(noted)).toBe(false);
    expect(await searchMangaAlternative(noted, {}, running)).toBe('none');
    expect(Array.from(new Set(searches.map(({ q }) => q)))).toEqual([
      '甜點騎士',
      '[作者] 甜點騎士 [DL版]',
    ]);

    expect(wasMangaAlternativeSearched(noted)).toBe(true);
    mockAdult = 'hidden';
    expect(wasMangaAlternativeSearched(noted)).toBe(false);
    mockAdult = 'shown';
    jest.setSystemTime(107 * DAY - 1);
    expect(wasMangaAlternativeSearched(noted)).toBe(true);
    jest.setSystemTime(107 * DAY);
    expect(wasMangaAlternativeSearched(noted)).toBe(false);
  });

  it.each([
    ['第二輪全部來源失敗', () => (failed = (ids, q) => (q[0] === '[' ? ids.length : 0))],
    ['伺服器出錯', () => (failed = () => -1)],
    ['沒有別的來源', () => (plan.sources = [{ id: 's' }])],
    ['不知道上限', () => (plan.maxSources = undefined)],
  ])('%s就丟錯，不記成找過', async (_name, arrange) => {
    arrange();
    await expect(searchMangaAlternative(noted, {}, running)).rejects.toThrow();
    expect(wasMangaAlternativeSearched(noted)).toBe(false);
  });

  it.each([
    ['還有下一批', 6],
    ['正好是最後一批', 2],
  ])('離開書架或那本被移走就停，也不記成找過：%s', async (_name, count) => {
    plan.sources = plan.sources.slice(0, count + 1);
    await expect(
      searchMangaAlternative(noted, {}, () => searches.length > 0)
    ).rejects.toThrow();
    expect(searches).toHaveLength(1);
    expect(versions).not.toHaveBeenCalled();
    expect(wasMangaAlternativeSearched(noted)).toBe(false);
  });

  it('書名沒有註記時只搜一輪，照原文', async () => {
    const plain = { ...book, title: '甜點　騎士' } as MangaShelfItem;
    expect(await searchMangaAlternative(plain, {}, running)).toBe('none');
    expect(Array.from(new Set(searches.map(({ q }) => q)))).toEqual([
      '甜點　騎士',
    ]);
  });

  it('紀錄壞掉就當成沒找過', () => {
    for (const broken of ['null', '{', '{"shown:s+1":"x"}']) {
      localStorage.setItem('moontv_manga_alternative_searched', broken);
      expect(wasMangaAlternativeSearched(noted)).toBe(false);
    }
  });
});

describe('換掉失效的那本', () => {
  const DAY = 86_400_000;
  /** 伺服器上的書架；offline 列出的請求會失敗 */
  let server: Record<string, MangaShelfItem>;
  let offline: string[];
  const keyOf = (sourceId: string, mangaId: string) => `${sourceId}+${mangaId}`;
  const call = (kind: string) => {
    if (offline.includes(kind)) throw new Error(`${kind} failed`);
  };

  const dead = {
    sourceId: 's',
    mangaId: '1',
    sourceName: '旧来源',
    title: '書',
    saveTime: Date.now() - 90 * DAY,
    updateTime: Date.now() - 60 * DAY,
    lastChapterId: 'old-11',
    lastChapterName: '第11話 逃亡',
    favorite: true,
  } as MangaShelfItem;
  const fresh = {
    sourceId: 'x',
    mangaId: '9',
    sourceName: '新来源',
    title: '書',
    saveTime: Date.now(),
    lastChapterId: 'new-1',
    lastChapterName: '第 01 話',
    latestChapterId: 'new-76',
    latestChapterCount: 76,
    unreadChapterCount: 0,
  } as MangaShelfItem;
  const swap = async () =>
    applyMangaShelfSwap(await planMangaShelfSwap(dead, fresh));

  beforeEach(() => {
    server = { 's+1': dead };
    offline = [];
    mockUsername = 'me';
    (fetchMangaShelfItem as jest.Mock).mockImplementation(async (s, m) => {
      call('GET');
      return server[keyOf(s, m)] ?? null;
    });
    (saveMangaShelf as jest.Mock).mockReset().mockImplementation(async (s, m, item) => {
      call('POST');
      server[keyOf(s, m)] = item;
    });
    (deleteMangaShelf as jest.Mock).mockReset().mockImplementation(async (s, m) => {
      call('DELETE');
      delete server[keyOf(s, m)];
    });
  });

  it('最愛、已讀文字、書架位置都帶過去，不帶舊來源的章節 ID，也不會馬上又標失效', async () => {
    const newer = { ...dead, mangaId: '2', updateTime: Date.now() - 50 * DAY };
    const older = { ...dead, mangaId: '3', updateTime: Date.now() - 70 * DAY };
    server = { 's+3': older, 's+1': dead, 's+2': newer };
    await swap();

    expect(server['x+9']).toMatchObject({
      favorite: true,
      lastChapterName: '第11話 逃亡',
      latestChapterCount: 76,
    });
    expect(server['x+9'].lastChapterId).toBeUndefined();
    expect(selectShelfEntries(server, 'all').map(([key]) => key)).toEqual([
      's+2',
      'x+9',
      's+3',
    ]);
    const now = Date.now();
    expect(
      findStaleShelf(server, { 'x+9': now - 9 * DAY, 's+2': now }, now)
    ).not.toHaveProperty('x+9');
  });

  it('新的早就在書架上：進度不動，只補上最愛；復原時只還原最愛', async () => {
    // 話數比詳情頁讀到的少：不能跟著改，否則更新排程不會通知新的那幾話
    const mine = {
      ...fresh,
      lastChapterName: '第 40 話',
      latestChapterCount: 75,
      favorite: false,
    };
    server['x+9'] = mine;
    const plan = await planMangaShelfSwap(dead, fresh);
    await applyMangaShelfSwap(plan);
    expect(server).toEqual({ 'x+9': { ...mine, favorite: true } });

    server['x+9'] = { ...server['x+9'], lastChapterName: '第 41 話' };
    await undoMangaShelfSwap(plan);
    expect(server).toEqual({
      's+1': dead,
      'x+9': { ...mine, lastChapterName: '第 41 話' },
    });
  });

  it('存新的失敗就不移出舊的', async () => {
    offline = ['POST'];
    await expect(swap()).rejects.toThrow();
    expect(deleteMangaShelf).not.toHaveBeenCalled();
    expect(server).toEqual({ 's+1': dead });
  });

  it('移出舊的失敗後重試再復原，書架和一開始一樣', async () => {
    const plan = await planMangaShelfSwap(dead, fresh);
    offline = ['DELETE'];
    await expect(applyMangaShelfSwap(plan)).rejects.toThrow();
    expect(Object.keys(server).sort()).toEqual(['s+1', 'x+9']);

    offline = [];
    await applyMangaShelfSwap(plan);
    expect(Object.keys(server)).toEqual(['x+9']);
    await undoMangaShelfSwap(plan);
    expect(server).toEqual({ 's+1': dead });
  });

  it('以伺服器上最新的為準：帶走剛加的最愛；失效的已不在書架上就不換', async () => {
    const notYet = { ...dead, favorite: false };
    await applyMangaShelfSwap(await planMangaShelfSwap(notYet, fresh));
    expect(server['x+9'].favorite).toBe(true);
    await expect(planMangaShelfSwap(dead, fresh)).rejects.toThrow();
  });

  it('換了帳號就不復原，免得寫進別人的書架', async () => {
    const plan = await planMangaShelfSwap(dead, fresh);
    await applyMangaShelfSwap(plan);
    mockUsername = 'other';
    await expect(undoMangaShelfSwap(plan)).rejects.toThrow();
    expect(Object.keys(server)).toEqual(['x+9']);
  });
});
