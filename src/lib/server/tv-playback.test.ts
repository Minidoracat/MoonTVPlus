/** @jest-environment node */
import { runInThisContext } from 'vm';

import {
  invalidateDeviceAccessToken,
  invalidateUserAccessTokens,
} from '@/lib/access-token-invalidation';

import { limitDevice } from './device-limit';
import { issuePlaybackToken, verifyPlaybackToken } from './playback-token';
import { filterAdsFromM3U8Default, resolveM3u8Links } from './proxy-m3u8';

jest.mock('server-only', () => ({}), { virtual: true });
jest.mock('@/lib/config', () => ({ getConfig: async () => ({}) }));
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init: ResponseInit) =>
      new Response(JSON.stringify(body), init),
  },
}));

const token = (username: string, tokenId: string) =>
  issuePlaybackToken(60, { username, tokenId })?.token ?? '';

const from = (pt: string, signal = new AbortController().signal) =>
  ({
    nextUrl: new URL(`https://tv.example/x?pt=${encodeURIComponent(pt)}`),
    signal,
  } as never);

beforeAll(() => {
  // jest 27 的測試環境沒有這幾個，跟外面的 Node 拿
  Object.assign(
    globalThis,
    runInThisContext('({ Response, Blob, TransformStream })')
  );
  process.env.PLAYBACK_PROXY_SECRET = 'test';
});

test('登出那台、停用帳號，電視的通行碼就失效；Safari 用的不受影響', () => {
  const tv = token('a', 'tv1');
  const other = token('a', 'tv2');
  const safari = issuePlaybackToken()?.token;
  expect(verifyPlaybackToken(tv)?.sub?.tokenId).toBe('tv1');
  invalidateDeviceAccessToken('a', 'tv1');
  expect(verifyPlaybackToken(tv)).toBeNull();
  expect(verifyPlaybackToken(other)).not.toBeNull();
  invalidateUserAccessTokens('a');
  expect(verifyPlaybackToken(other)).toBeNull();
  expect(verifyPlaybackToken(safari)).not.toBeNull();
  expect(verifyPlaybackToken(`${safari}x`)).toBeNull();
  expect(verifyPlaybackToken(issuePlaybackToken(0)?.token)).toBeNull();
});

test('一台電視最多同時 6 條，傳完、中斷、出錯都還回去', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const pt = token('b', 'tv1');
  const open = (signal?: AbortSignal) =>
    limitDevice(
      from(pt, signal),
      async () => new Response(new Blob(['abc']).stream())
    );
  const held = await Promise.all(Array.from({ length: 6 }, () => open()));
  expect(held.map((response) => response.status)).toEqual(Array(6).fill(200));
  expect((await open()).status).toBe(429);

  expect(await held[0].text()).toBe('abc');
  await held[1].body?.cancel();
  await expect(
    limitDevice(from(pt), async () => {
      throw new Error('x');
    })
  ).rejects.toThrow('x');
  const more = [await open(), await open(), await open()];
  expect(more.map((response) => response.status)).toEqual([200, 200, 429]);
  await more[0].text();
  await more[1].text();
  // 電視還沒等到回應就不要了：回應的內容沒有人讀，也沒有人取消
  for (let i = 0; i < 8; i++) {
    const gone = new AbortController();
    const response = limitDevice(from(pt, gone.signal), async () => {
      gone.abort();
      return new Response('x');
    });
    expect((await response).status).toBe(200);
    const early = new AbortController();
    early.abort();
    expect((await open(early.signal)).status).toBe(200);
  }
  expect((await open()).status).toBe(200);
  // 不綁裝置的不限
  const free = issuePlaybackToken()?.token ?? '';
  for (let i = 0; i < 10; i++) {
    const response = await limitDevice(
      from(free),
      async () => new Response('a')
    );
    expect(response.status).toBe(200);
  }
});

test('一台電視一分鐘最多 600 次', async () => {
  const pt = token('c', 'tv3');
  const statuses = [];
  for (let i = 0; i < 601; i++) {
    statuses.push(
      (await limitDevice(from(pt), async () => new Response(null))).status
    );
  }
  expect(statuses.filter((status) => status === 200)).toHaveLength(600);
  expect(statuses[600]).toBe(429);
});

test('清單裡的各種網址都從最後那個網址算', () => {
  const list = ['a.ts', '/b.ts', '//cdn.example/c.ts', 'https://x.example/d.ts'];
  const base = 'https://origin.example/v/1/index.m3u8?path=/k/2';
  const lines = resolveM3u8Links(list.join('\n'), base, '', '', '', true, false, 'p');
  expect(
    lines.split('\n').map((line) => new URL(line, base).searchParams.get('url'))
  ).toEqual([
    'https://origin.example/v/1/a.ts',
    'https://origin.example/b.ts',
    'https://cdn.example/c.ts',
    'https://x.example/d.ts',
  ]);
});

test('去廣告時，電視要留著時間重算的記號', () => {
  const list = [
    '#EXTM3U',
    '#EXTINF:4,',
    'a.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXTINF:4,',
    '/ads/x.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXTINF:4,',
    'b.ts',
  ].join('\n');
  expect(filterAdsFromM3U8Default('', list)).not.toContain('DISCONTINUITY');
  const tv = filterAdsFromM3U8Default('', list, true);
  expect(tv.match(/#EXT-X-DISCONTINUITY/g)).toHaveLength(2);
  expect(tv).not.toContain('/ads/');
});
