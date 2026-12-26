/**
 * @jest-environment node
 */
import type { NextRequest } from 'next/server';

import { listAdultShelf } from '@/lib/adult-shelf';
import { canSeeAdultVideo } from '@/lib/permissions';

import { GET } from './route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: object, init?: object) => ({ status: 200, body, ...init }),
  },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'bob' }),
}));
jest.mock('@/lib/config', () => ({ getAvailableApiSites: async () => [] }));
jest.mock('@/lib/permissions', () => ({ canSeeAdultVideo: jest.fn() }));
jest.mock('@/lib/adult-shelf', () => ({ listAdultShelf: jest.fn() }));

const ask = (page = '1') =>
  GET({
    url: `https://site.test/api/anime/adult?page=${page}`,
  } as NextRequest) as unknown as Promise<{ status: number; body: object }>;

it('看不到成人內容的帳號，自己打網址也拿不到', async () => {
  jest.mocked(canSeeAdultVideo).mockResolvedValue(false);
  expect((await ask()).status).toBe(403);
  expect(listAdultShelf).not.toHaveBeenCalled();
});

it('看得到的給清單；頁碼亂填的擋掉，來源沒回應的說失敗', async () => {
  jest.mocked(canSeeAdultVideo).mockResolvedValue(true);
  const films = [{ title: '某部片' }];
  jest.mocked(listAdultShelf).mockResolvedValueOnce(films as never);
  // 每個帳號看到的不一樣，不能放共用快取
  expect(await ask()).toEqual({
    status: 200,
    body: { results: films },
    headers: { 'Cache-Control': 'private, no-store' },
  });
  expect((await ask('abc')).status).toBe(400);
  expect((await ask('0')).status).toBe(400);

  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.mocked(listAdultShelf).mockRejectedValueOnce(new Error('沒有回應'));
  expect((await ask()).status).toBe(502);
});
