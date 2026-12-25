import type { NextRequest } from 'next/server';

import * as shelf from './route';
import * as history from '../history/route';

type Store = Record<string, Record<string, unknown>>;
let mockShelf: Store;
let mockHistory: Store;

jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('../_utils', () => ({
  getAuthorizedBooksUsername: async () => 'me',
}));
// 鍵和 src/lib/db.ts 的 generateStorageKey 一樣，用加號接起來
jest.mock('@/lib/db', () => ({
  db: {
    storage: {},
    getAllBookShelf: async () => mockShelf,
    getBookShelf: async (_: string, source: string, id: string) =>
      mockShelf[`${source}+${id}`] ?? null,
    saveBookShelf: async (_: string, source: string, id: string, item: never) =>
      void (mockShelf[`${source}+${id}`] = item),
    deleteBookShelf: async (_: string, source: string, id: string) =>
      void delete mockShelf[`${source}+${id}`],
    getAllBookReadRecords: async () => mockHistory,
    getBookReadRecord: async (_: string, source: string, id: string) =>
      mockHistory[`${source}+${id}`] ?? null,
    saveBookReadRecord: async (
      _: string,
      source: string,
      id: string,
      record: never
    ) => void (mockHistory[`${source}+${id}`] = record),
    deleteBookReadRecord: async (_: string, source: string, id: string) =>
      void delete mockHistory[`${source}+${id}`],
  },
}));

const request = (key?: string, body?: unknown) =>
  ({
    url: `http://site/api${key ? `?key=${encodeURIComponent(key)}` : ''}`,
    json: async () => body,
  } as unknown as NextRequest);

// 第一本和第二本只差在第二個加號後面；第三個是書庫代號自己有加號
const KEYS = ['demo+a+b', 'demo+a+c', 'my+lib+x'];
const locator = { type: 'epub-cfi', value: 'here' };

const addShelf = (key: string) =>
  shelf.POST(request(undefined, { key, item: { title: key } }));
const addRecord = (key: string) =>
  history.POST(
    request(undefined, { key, record: { title: key, locator, saveTime: 5 } })
  );

beforeEach(async () => {
  mockShelf = {};
  mockHistory = {};
  for (const key of KEYS) {
    await addShelf(key);
    await addRecord(key);
  }
});

describe.each([
  ['書架', shelf, () => mockShelf],
  ['閱讀紀錄', history, () => mockHistory],
])('%s：書的編號裡有加號', (_, api, stored) => {
  it('每本各存各的，不會蓋掉只差後半段的另一本', () => {
    expect(Object.keys(stored())).toEqual(KEYS);
    expect(stored()['demo+a+b']).toMatchObject({
      sourceId: 'demo',
      bookId: 'a+b',
      title: 'demo+a+b',
    });
  });

  it('讀得到自己那本', async () => {
    const response = await api.GET(request('demo+a+c'));
    expect(await response.json()).toMatchObject({ title: 'demo+a+c' });
  });

  it('只刪那一本', async () => {
    await api.DELETE(request('demo+a+b'));
    expect(Object.keys(stored())).toEqual(KEYS.slice(1));
  });

  it('全部清空時一本都不留', async () => {
    await api.DELETE(request());
    expect(stored()).toEqual({});
  });

  it('沒有書編號的鍵不收', async () => {
    expect((await api.GET(request('demo'))).status).toBe(400);
    expect((await api.DELETE(request('demo+'))).status).toBe(400);
  });
});

it('存閱讀紀錄時，書架上同一本的進度跟著更新', () => {
  expect(mockShelf['demo+a+b']).toMatchObject({
    lastReadTime: 5,
    lastLocatorValue: 'here',
  });
});
