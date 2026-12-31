/**
 * @jest-environment <rootDir>/jest.node-fetch-env.js
 */
import { fetchPublic } from './public-fetch';
import { fetchVodUpstream } from './vod-proxy-fetch';

jest.mock('./ssrf', () => ({
  validateProxyUrlServerSide: async (url: string) =>
    !new URL(url).hostname.startsWith('192.168.'),
}));

/** 照表轉址，表上沒有的網址就是到了。和 Next 一樣，沒帶 signal 就給複製過的回應，cancel 會等不完 */
const serve = (jumps: Record<string, string>) => {
  const get = jest.fn(async (url: string, init?: RequestInit) => {
    const response = jumps[url]
      ? new Response('轉址中', {
          status: 302,
          headers: { Location: jumps[url] },
        })
      : new Response('到了');
    return init?.signal ? response : response.clone();
  });
  global.fetch = get as typeof fetch;
  return get;
};

it('中途轉進內網就停，內網那一站完全不連', async () => {
  const get = serve({
    'https://a.test/1': 'https://b.test/2',
    'https://b.test/2': 'http://192.168.1.1/',
  });
  expect(await fetchPublic('https://a.test/1')).toBeNull();
  expect(get.mock.calls.map(([url]) => url)).toEqual([
    'https://a.test/1',
    'https://b.test/2',
  ]);
});

it('正常轉址照跟，每一站都帶原本的標頭；沒編碼的中文網址不會變亂碼', async () => {
  const get = serve({
    'https://a.test/1': Buffer.from('/影片/2').toString('latin1'),
  });
  const headers = { Range: 'bytes=0-9' };
  const got = await fetchPublic('https://a.test/1', { headers });
  expect(await got?.response.text()).toBe('到了');
  expect(got?.url).toBe(new URL('https://a.test/影片/2').href);
  expect(get.mock.calls.map(([, init]) => init?.headers)).toEqual([
    headers,
    headers,
  ]);
});

it('站長自己填的內網網址可以連；同一台的其他埠、從那裡轉去別台都不行', async () => {
  const get = serve({
    'http://192.168.1.9:8080/away': 'http://192.168.1.1/',
  });
  const own = [undefined, '', '沒有網址', 'http://192.168.1.9:8080/tv.m3u'];
  const open = (url: string) => fetchPublic(url, {}, { own });
  expect((await open('http://192.168.1.9:8080/1.ts'))?.response.ok).toBe(true);
  expect(await open('http://192.168.1.9:8080/away')).toBeNull();
  expect(await open('http://192.168.1.9/admin')).toBeNull();
  expect(get.mock.calls.map(([url]) => url)).toEqual([
    'http://192.168.1.9:8080/1.ts',
    'http://192.168.1.9:8080/away',
  ]);
});

it('一直轉個不停的網址會放棄', async () => {
  const get = serve({ 'https://a.test/1': 'https://a.test/1' });
  expect(await fetchPublic('https://a.test/1')).toBeNull();
  expect(get).toHaveBeenCalledTimes(6);
});

it('看片用的轉接遇到轉進內網，回報不能連，不會改用 http 再試', async () => {
  const get = serve({ 'https://a.test/1': 'http://192.168.1.1/' });
  expect(await fetchVodUpstream('https://a.test/1')).toEqual({
    ok: false,
    reason: 'forbidden',
  });
  expect(get).toHaveBeenCalledTimes(1);
});
