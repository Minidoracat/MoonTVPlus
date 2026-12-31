/**
 * @jest-environment <rootDir>/jest.node-fetch-env.js
 */
import type { NextRequest } from 'next/server';

import { GET } from './route';

jest.mock('@/lib/permissions', () => ({
  requireFeaturePermission: async () => ({ username: 'alice' }),
}));
jest.mock('@/lib/server/ssrf', () => ({
  validateProxyUrlServerSide: async (url: string) =>
    !new URL(url).hostname.startsWith('192.168.'),
}));

const ask = (url: string) =>
  GET({
    url: `https://site.test/api/web-live/proxy/proxy.m3u8?url=${encodeURIComponent(url)}`,
  } as NextRequest);

// 嗶哩嗶哩的海外主機回小寫的 x-mpegurl，網址後面又帶參數。每一列只靠類型或只靠網址認得出來
it.each([
  ['application/x-mpegurl', 'live_1_2500'],
  ['application/x-mpegURL', 'live_1_2500'],
  ['application/octet-stream', 'live_1_2500.m3u8'],
])('%s、%s 的播放清單會把片段補成完整網址', async (type, file) => {
  global.fetch = jest.fn(
    async () =>
      new Response('#EXTM3U\n#EXTINF:2.986,\nlive_1_2500/1.ts?expires=1\n', {
        headers: { 'Content-Type': type },
      })
  );

  const res = await ask(`https://d1.bilivideo.com/live-bvc/1/${file}?expires=1`);

  expect(await res.text()).toContain(
    '\nhttps://d1.bilivideo.com/live-bvc/1/live_1_2500/1.ts?expires=1\n'
  );
});

it('不連內網，也不跟著轉址進內網', async () => {
  const get = jest.fn(async () => new Response('路由器設定頁'));
  global.fetch = get;
  expect((await ask('http://192.168.1.1/')).status).toBe(403);
  expect(get).not.toHaveBeenCalled();

  const jump = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(null, {
        status: 302,
        headers: { Location: 'http://192.168.1.1/' },
      })
  );
  global.fetch = jump as typeof fetch;
  expect((await ask('https://a.test/live.m3u8')).status).toBe(403);
  expect(jump).toHaveBeenCalledTimes(1);
  expect(jump.mock.calls[0][1]?.redirect).toBe('manual');
});

it.each([
  ['https://a.test/jump', 'https://b.test/x/live.m3u8'],
  ['https://a.test/live.m3u8', 'https://b.test/x/edge'],
])('%s 轉址到 %s，認得出播放清單，片段照最後的網址補', async (from, to) => {
  global.fetch = jest.fn(async (url: string) =>
    url === from
      ? new Response(null, { status: 302, headers: { Location: to } })
      : new Response('#EXTM3U\n1.ts\n')
  ) as typeof fetch;
  expect(await (await ask(from)).text()).toContain('\nhttps://b.test/x/1.ts\n');
});
