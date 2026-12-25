import { waitFor } from '@testing-library/react';
import type { NextRequest } from 'next/server';

import type * as Client from '@/lib/db.client';
import type { SavedFavorite, SavedRecord } from '@/hooks/useMine';

import { POST } from '@/app/api/favorites/route';

import type * as Data from './mine-data';

/** 伺服器上的收藏和紀錄；mockBroken 裡的寫不進去 */
const mockServer: Record<string, { is_invalid?: boolean }> = {};
let mockBroken: string[] = [];
const mockToast = jest.fn();

jest.mock('@/components/ui', () => ({
  toast: (text: string, options?: object) => mockToast(text, options),
}));
jest.mock('next/server', () => ({
  NextResponse: { json: (_: unknown, init: { status: number }) => init },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'me' }),
  getAuthInfoFromBrowserCookie: () => ({ username: 'me' }),
}));
jest.mock('@/lib/db', () => ({
  db: {
    getUserInfoV2: async () => ({}),
    saveFavorite: async (_: string, source: string, id: string, item: object) =>
      void (mockServer[`${source}+${id}`] = item),
  },
}));

const respond = (status: number) => ({ ok: status < 400, status });
const lastToast = () => mockToast.mock.calls[mockToast.mock.calls.length - 1];
/** 按提示上的按鈕，等它說出結果 */
const press = async (result: string) => {
  lastToast()[1].onAct();
  await waitFor(() => expect(lastToast()[0]).toBe(result));
};
const keys = ['1', '2', '3', '4', '5', '6', '7'].map((id) => `a+${id}`);

// 資料層一載入就看是哪種儲存方式，要先設好
let data: typeof Data;
let client: typeof Client;
beforeAll(async () => {
  window.RUNTIME_CONFIG = { STORAGE_TYPE: 'redis' };
  client = await import('@/lib/db.client');
  data = await import('./mine-data');
});

beforeEach(() => {
  mockBroken = [];
  keys.forEach((key) => delete mockServer[key]);
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return respond(200);
    const body = JSON.parse(String(init.body));
    if (mockBroken.includes(body.key)) return respond(500);
    if (url === '/api/favorites') {
      return respond(
        (await POST({ json: async () => body } as NextRequest)).status
      );
    }
    mockServer[body.key] = body.record;
    return respond(200);
  }) as unknown as typeof fetch;
});

it('紀錄沒寫回去的會說還有幾個，再試一次只補那幾個', async () => {
  mockBroken = ['a+2', 'a+6'];
  await data.removeRecords(keys.map((key) => ({ key } as SavedRecord)));
  await press('還有 2 筆沒有復原');
  expect(Object.keys(mockServer)).toHaveLength(5);

  mockBroken = [];
  await press('已復原 7 筆');
  expect(Object.keys(mockServer).sort()).toEqual(keys);
});

it('還沒寫完時不能再移除，關掉頁面會先問', async () => {
  const items = [{ key: 'a+1' } as SavedRecord];
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  await data.removeRecords(items);
  const done = press('已復原 1 筆');
  await data.removeRecords(items);
  expect(mockToast).toHaveBeenLastCalledWith('正在復原，好了再移除', undefined);
  expect(leave()).toBe(true);
  await done;
  expect(leave()).toBe(false);
});

it('復原收藏時「來源沒了」的標記還在，重新收藏才清掉', async () => {
  const favorite = {
    title: '片',
    source_name: '甲',
    is_invalid: true,
  } as SavedFavorite;
  await data.removeFavorites([{ ...favorite, key: 'a+1' }]);
  await press('已復原 1 部');
  expect(mockServer['a+1'].is_invalid).toBe(true);

  await client.saveFavorite('a', '1', favorite);
  expect(mockServer['a+1'].is_invalid).toBe(false);
});
