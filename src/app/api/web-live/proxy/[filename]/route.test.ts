/**
 * @jest-environment <rootDir>/jest.node-fetch-env.js
 */
import type { NextRequest } from 'next/server';

import { GET } from './route';

jest.mock('@/lib/permissions', () => ({
  requireFeaturePermission: async () => ({ username: 'alice' }),
}));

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
  const stream = `https://d1.bilivideo.com/live-bvc/1/${file}?expires=1`;

  const res = await GET({
    url: `https://site.test/api/web-live/proxy/proxy.m3u8?url=${encodeURIComponent(stream)}`,
  } as NextRequest);

  expect(await res.text()).toContain(
    '\nhttps://d1.bilivideo.com/live-bvc/1/live_1_2500/1.ts?expires=1\n'
  );
});
