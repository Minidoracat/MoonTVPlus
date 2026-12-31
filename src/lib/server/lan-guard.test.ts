/**
 * 會替人抓網址的路由都不能連進內網。上游沒有這些檢查，合併後漏掉哪一支這裡會紅。
 * @jest-environment <rootDir>/jest.node-fetch-env.js
 */
import { NextRequest } from 'next/server';
import { createECDH, randomBytes } from 'node:crypto';
import dgram from 'node:dgram';
import dns from 'node:dns';
import { createServer } from 'node:http';
import { type AddressInfo, isIP } from 'node:net';

import { getConfig } from '@/lib/config';
import { setCachedMetaInfo } from '@/lib/openlist-cache';
import type { IStorage } from '@/lib/types';
import {
  createPushSubscriptionRecord,
  dispatchWebPushNotificationWithResult,
} from '@/lib/web-push';

import { POST as magnetHealth } from '@/app/api/acg/health/route';
import { POST as oidcDiscover } from '@/app/api/admin/oidc-discover/route';
import { GET as cmsProxy } from '@/app/api/cms-proxy/route';
import { GET as imageProxy } from '@/app/api/image-proxy/route';
import { GET as epgDownload } from '@/app/api/live/epg/download/route';
import { GET as livePrecheck } from '@/app/api/live/precheck/route';
import { GET as musicProxy } from '@/app/api/music/proxy/route';
import { POST as openListCheck } from '@/app/api/openlist/check/route';
import { GET as liveKey } from '@/app/api/proxy/key/route';
import { GET as liveLogo } from '@/app/api/proxy/logo/route';
import { GET as liveM3u8 } from '@/app/api/proxy/m3u8/route';
import { GET as liveSegment } from '@/app/api/proxy/segment/route';
import { GET as bridgeImage } from '@/app/api/tvbox-bridge/image/route';

jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));
jest.mock('@/lib/db', () => ({
  db: { getUserInfoV2: async () => ({ role: 'user' }) },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'u' }),
}));
jest.mock('@/lib/permissions', () => ({
  ...jest.requireActual('@/lib/permissions'),
  hasFeaturePermission: async () => true,
  requireFeaturePermission: async () => ({ username: 'u' }),
}));

const PLAYLIST = '#EXTM3U\n#EXTINF:2,\n1.ts\n';

/** 這台就是「內網的機器」，記下誰連了進來 */
const hits: string[] = [];
const inner = createServer((req, res) => {
  hits.push(req.url ?? '');
  if (req.url === '/moved.m3u8') {
    res.writeHead(302, { Location: '/sub/tv.m3u8' }).end('轉址中');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
  res.end(PLAYLIST);
});
let lan = '';

const nativeFetch = global.fetch;
beforeAll(async () => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'kvrocks';
  await new Promise<void>((done) => {
    inner.listen(0, 'localhost', done);
  });
  // Next 會把網址參數裡的 127.x 改寫成 localhost，一開始就用 localhost 才比得起來
  lan = `http://localhost:${(inner.address() as AddressInfo).port}`;
});
afterAll(() => {
  inner.close();
});
beforeEach(() => {
  hits.length = 0;
  jest.spyOn(console, 'warn').mockImplementation();
  jest.spyOn(console, 'error').mockImplementation();
  jest.spyOn(console, 'log').mockImplementation();
  // 測試不碰外面的網路：只認得這個音樂網站，連過去會被轉回內網
  jest.spyOn(dns.promises, 'lookup').mockImplementation((async (
    host: string
  ) => {
    if (isIP(host)) return [{ address: host, family: 4 }];
    if (host === 'localhost') return [{ address: '127.0.0.1', family: 4 }];
    if (host === 'music.163.com') return [{ address: '1.1.1.1', family: 4 }];
    throw new Error('ENOTFOUND');
  }) as unknown as typeof dns.promises.lookup);
  global.fetch = jest.fn(async (url: string, init?: RequestInit) =>
    url.startsWith(lan)
      ? nativeFetch(url, init)
      : new Response(null, { status: 302, headers: { Location: `${lan}/x` } })
  ) as typeof fetch;
  setLive({ url: 'https://tv.test/list.m3u' });
});
afterEach(() => {
  global.fetch = nativeFetch;
  jest.restoreAllMocks();
});

const setLive = (source: Record<string, unknown>) =>
  (getConfig as jest.Mock).mockResolvedValue({
    SiteConfig: {},
    SourceConfig: [{ key: 's', api: 'https://cms.test/api' }],
    LiveConfig: [{ key: 'tv', name: '電視', from: 'custom', ...source }],
  });

type Route = (request: NextRequest) => Promise<Response>;
const get = (route: Route, params: Record<string, string>) =>
  route(new NextRequest(`http://site/api?${new URLSearchParams(params)}`));
const post = (route: Route, body: Record<string, unknown>) =>
  route(
    new NextRequest('http://site/api', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  );
const probe = (url: string) => post(magnetHealth, { url, skipCache: true });

it.each<[string, (url: string) => Promise<Response>]>([
  ['圖片', (url) => get(imageProxy, { url })],
  ['番組圖片', (url) => get(imageProxy, { url, source: 'bangumi' })],
  ['節目表下載', (url) => get(epgDownload, { url })],
  ['直播試連', (url) => get(livePrecheck, { url, 'moontv-source': 'tv' })],
  ['直播清單', (url) => get(liveM3u8, { url, 'moontv-source': 'tv' })],
  ['直播片段', (url) => get(liveSegment, { url, 'moontv-source': 'tv' })],
  ['直播密鑰', (url) => get(liveKey, { url, 'moontv-source': 'tv' })],
  ['台標', (url) => get(liveLogo, { url, 'moontv-source': 'tv' })],
  ['電視盒片源', (url) => get(cmsProxy, { api: url })],
  ['種子', probe],
])('%s：不會連進內網', async (_name, open) => {
  const response = await open(`${lan}/tv.m3u8`);
  expect(response.ok).toBe(false);
  expect(hits).toEqual([]);
});

it('音樂：白名單的網站轉址到內網也不跟', async () => {
  const url = 'https://music.163.com/song/media/outer/url?id=1';
  expect((await get(musicProxy, { url })).status).toBe(403);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(hits).toEqual([]);
});

it('磁力連結裡寫內網的 tracker，UDP 和 HTTP 都不連', async () => {
  const send = jest.spyOn(dgram.Socket.prototype, 'send');
  const { host } = new URL(lan);
  const trackers = `&tr=udp://${host}/announce&tr=${lan}/announce`;
  const response = await probe(
    `magnet:?xt=urn:btih:${'a'.repeat(40)}${trackers}`
  );
  expect((await response.json()).trackersOk).toBe(0);
  expect(send).not.toHaveBeenCalled();
  expect(hits).toEqual([]);
});

it('後台的連線測試只准站長和管理員用', async () => {
  const account = { username: 'a', password: 'b' };
  const blocked = [
    await post(oidcDiscover, { issuerUrl: lan }),
    await post(openListCheck, { url: lan, ...account }),
  ];
  expect(blocked.map((response) => response.status)).toEqual([401, 401]);
  expect(hits).toEqual([]);
});

it('電視盒片源的 OpenList 不照請求的 Host 連線', async () => {
  (getConfig as jest.Mock).mockResolvedValue({
    OpenListConfig: { URL: 'https://a.test', Username: 'a', Password: 'b' },
  });
  setCachedMetaInfo({
    folders: { k: { folderName: 'f' } },
  } as unknown as Parameters<typeof setCachedMetaInfo>[0]);
  await cmsProxy(
    new NextRequest('http://site/api?api=openlist&ids=k', {
      headers: { host: new URL(lan).host },
    })
  );
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(hits).toEqual([]);
});

it('橋接不替人抓內網的圖片', async () => {
  (getConfig as jest.Mock).mockResolvedValue({
    TVBoxBridgeConfig: {
      Enabled: true,
      BaseUrl: lan,
      ConfigUrl: 'https://sub.test',
    },
  });
  const u = Buffer.from(`${lan}/a.jpg`).toString('base64url');
  expect((await get(bridgeImage, { u })).status).toBe(403);
  const tab = Buffer.from('http://1.1.1.1\t/a.jpg').toString('base64url');
  expect((await get(bridgeImage, { u: tab })).status).toBe(403);
  expect(hits).toEqual([]);
});

it('推播的寄送位址填內網就不送', async () => {
  const browser = createECDH('prime256v1');
  const subscription = createPushSubscriptionRecord({
    username: 'u',
    endpoint: `${lan}/push`,
    p256dh: browser.generateKeys('base64url'),
    auth: randomBytes(16).toString('base64url'),
  });
  const storage = {
    getGlobalValue: async () => null,
    setGlobalValue: async () => undefined,
    getEnabledPushSubscriptions: async () => [subscription],
  } as unknown as IStorage;
  const send = () =>
    dispatchWebPushNotificationWithResult(storage, 'u', {
      id: '1',
      type: 'system',
      title: '',
      message: '',
      timestamp: 0,
      read: false,
    });
  expect((await send()).deliveries[0].ok).toBe(false);

  // 站長的轉發服務在內網也一樣：查的是最後要送去的地方
  process.env.WEB_PUSH_BASEURL = `${lan}/relay?to={endpoint}`;
  expect((await send()).deliveries[0].ok).toBe(false);
  expect(hits).toEqual([]);

  subscription.endpoint = 'https://music.163.com/push';
  expect((await send()).deliveries[0].ok).toBe(true);
  expect(hits).toEqual([
    '/relay?to=https%3A%2F%2Fmusic.163.com%2Fpush',
  ]);
  delete process.env.WEB_PUSH_BASEURL;
});

it('站長自己加的內網直播源照常播，轉址後的片段網址也對', async () => {
  setLive({ url: `${lan}/list.m3u` });
  const response = await get(liveM3u8, {
    url: `${lan}/moved.m3u8`,
    'moontv-source': 'tv',
  });
  expect(await response.text()).toContain(
    encodeURIComponent(`${lan}/sub/1.ts`)
  );
  expect(hits).toEqual(['/moved.m3u8', '/sub/tv.m3u8']);
});

it('TVBox 訂閱帶來的內網直播源不算站長自己加的', async () => {
  setLive({ url: `${lan}/list.m3u`, tvbox: { index: 0 } });
  const url = `${lan}/tv.m3u8`;
  await get(liveM3u8, { url, 'moontv-source': 'tv' });
  await get(liveLogo, { url, 'moontv-source': 'tv' });
  expect(hits).toEqual([]);
});
