import type { NextRequest } from 'next/server';

import { GET, POST } from './route';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

let mockViewer = { username: 'me', adult: 'shown' };
let mockStore: Record<string, string>;
let mockStoreDown = false;
const mockShelf: Record<string, Record<string, unknown>> = {
  me: {
    '774030471139699415+1': { mangaId: '1', saveTime: 0 },
    's+2': { mangaId: '2', saveTime: 0 },
    'x+3': { mangaId: '3', saveTime: 0 },
  },
  other: {
    's+2': { mangaId: '2', saveTime: 0 },
    'x+3': { mangaId: '3', saveTime: 0 },
  },
};

jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/db', () => ({
  mangaSearchedStoreKey: (user: string) => user,
  db: {
    getAllMangaShelf: async (user: string) => mockShelf[user],
    getMangaShelf: async (user: string, sourceId: string, mangaId: string) =>
      mockShelf[user][`${sourceId}+${mangaId}`] ?? null,
    getGlobalValue: async (key: string) => {
      if (mockStoreDown) throw new Error('down');
      return mockStore[key] ?? null;
    },
    setGlobalValue: async (key: string, value: string) => {
      mockStore[key] = value;
    },
  },
}));
jest.mock('@/lib/suwayomi.client', () => ({
  suwayomiClient: {
    // 1 與 2 從沒讀到過，3 剛讀到
    getChapterFetchTimes: async () => ({
      '774030471139699415+1': 0,
      's+2': 0,
      'x+3': Date.now(),
    }),
  },
}));
jest.mock('../../_utils', () => ({
  getMangaViewer: async () => mockViewer,
  // s 當成人源：安全模式開著時看不到
  hideAdultRecords: async (records: Record<string, unknown>, adult: string) =>
    Object.fromEntries(
      Object.entries(records).filter(
        ([key]) => adult === 'shown' || !key.startsWith('s+')
      )
    ),
  mangaErrorResponse: () => ({ status: 500 }),
}));

const KEY = '774030471139699415+1';
const mark = async (key: unknown, adult = mockViewer.adult) =>
  (
    await POST({
      json: async () => ({ key, adult }),
    } as unknown as NextRequest)
  ).status;
const read = async () => (await GET({} as NextRequest)).json();

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  mockViewer = { username: 'me', adult: 'shown' };
  mockStore = {};
  mockStoreDown = false;
});
afterEach(() => jest.useRealTimers());

it('記下後 7 天內都算找過；別的帳號、安全模式另外算', async () => {
  expect((await read()).searched).toEqual([]);
  expect(await mark(KEY)).toBe(200);
  expect(await mark('s+2')).toBe(200);
  expect((await read()).searched).toEqual([KEY, 's+2']);

  mockViewer = { username: 'other', adult: 'shown' };
  expect((await read()).searched).toEqual([]);
  mockViewer = { username: 'me', adult: 'hidden' };
  expect((await read()).searched).toEqual([]);

  mockViewer = { username: 'me', adult: 'shown' };
  jest.setSystemTime(NOW + 7 * DAY - 1);
  expect((await read()).searched).toEqual([KEY, 's+2']);
  jest.setSystemTime(NOW + 7 * DAY);
  expect((await read()).searched).toEqual([]);
});

it('不在書架、被安全模式藏起來、搜尋途中切換過安全模式的都不記', async () => {
  expect(await mark('s+9')).toBe(404);
  expect(await mark('亂打')).toBe(404);
  expect(await mark(undefined)).toBe(400);
  expect(await mark(KEY, 'hidden')).toBe(409);
  mockViewer.adult = 'hidden';
  expect(await mark('s+2')).toBe(404);
  expect(mockStore).toEqual({});
});

it('讀不到紀錄時失效標示照常，也不拿空的蓋掉原本的紀錄', async () => {
  await mark(KEY);
  const before = { ...mockStore };
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockStoreDown = true;
  expect(await read()).toEqual({
    stale: { [KEY]: 0, 's+2': 0 },
    searched: [],
  });
  expect(await mark('s+2')).toBe(500);
  expect(mockStore).toEqual(before);
});
