/**
 * @jest-environment node
 */
import type { NextRequest } from 'next/server';

import { canSeeAdultVideo } from '@/lib/permissions';

import { GET } from './route';

jest.mock('next/server', () => ({
  NextResponse: { json: (body: object, init: object) => ({ body, ...init }) },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'bob' }),
}));
jest.mock('@/lib/config', () => ({ API_CONFIG: { search: { headers: {} } } }));
jest.mock('@/lib/duanju', () => ({
  getDuanjuSources: async () => [
    { key: 'a', name: '甲', api: 'https://a.test' },
  ],
}));
jest.mock('@/lib/permissions', () => ({ canSeeAdultVideo: jest.fn() }));

/** 網址帶的是成人分類的編號，不是短劇 */
const ask = async () => {
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () =>
      JSON.stringify({
        list: [
          { vod_id: 1, vod_name: '短劇', type_name: '短剧' },
          { vod_id: 2, vod_name: '成人片', type_name: '伦理片' },
        ],
      }),
  });
  const answer = (await GET({
    url: 'https://site.test/api/duanju/videos?source=a&categoryId=34',
  } as NextRequest)) as unknown as {
    body: { data: { title: string }[] };
    headers: object;
  };
  return {
    titles: answer.body.data.map(({ title }) => title),
    headers: answer.headers,
  };
};

it('看不到成人內容的人，自己填成人分類的編號也拿不到', async () => {
  AbortSignal.timeout ??= () => new AbortController().signal;
  jest.mocked(canSeeAdultVideo).mockResolvedValue(false);
  expect(await ask()).toEqual({
    titles: ['短劇'],
    // 每個帳號看到的不一樣，不能放共用快取
    headers: { 'Cache-Control': 'private, no-store' },
  });
  jest.mocked(canSeeAdultVideo).mockResolvedValue(true);
  expect((await ask()).titles).toEqual(['短劇', '成人片']);
});
