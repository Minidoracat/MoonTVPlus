import { fetchBookSource } from './book-fetch';
import type { BookSource } from '../book.types';

const HOME = 'http://192.168.1.5:8083';
const basic: BookSource = {
  id: 'nas',
  name: '家裡的書庫',
  type: 'opds',
  url: `${HOME}/opds`,
  authMode: 'basic',
  username: 'bob',
  password: 'pw',
};
const token: BookSource = {
  ...basic,
  authMode: 'header',
  headerName: 'X-Token',
  headerValue: 'secret',
};
const serial: BookSource = {
  id: 'legado_1',
  name: '連載',
  type: 'legado',
  url: 'https://novel.test',
};

const mockAddress: Record<string, string> = {
  'evil.test': '203.0.113.9',
  'novel.test': '203.0.113.10',
  'inner.test': '10.0.0.5',
};
jest.mock('dns', () => ({
  promises: {
    lookup: async (host: string) => ({ address: mockAddress[host] ?? host }),
  },
}));

type Sent = { url: string; method?: string; body?: unknown; headers: object };
let sent: Sent[];
/** 網址 → [狀態碼, 轉去哪] */
let routes: Record<string, [number, string]>;

global.fetch = (async (url: string, init: RequestInit) => {
  const { method, body, headers } = init;
  sent.push({ url, method, body, headers: headers as object });
  expect(init.redirect).toBe('manual');
  const [status, location] = routes[url] ?? [200, null];
  return { status, url, headers: { get: () => location } };
}) as unknown as typeof fetch;

beforeEach(() => {
  sent = [];
  routes = {};
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('替書庫連線時的帳密', () => {
  it('同一個網站才帶，內網的書庫也連得到', async () => {
    await fetchBookSource(basic, `${HOME}/one.epub`);
    await fetchBookSource(token, `${HOME}/one.epub`);
    expect(sent.map(({ headers }) => headers)).toEqual([
      { Authorization: `Basic ${Buffer.from('bob:pw').toString('base64')}` },
      { 'X-Token': 'secret' },
    ]);
  });

  it.each([
    ['別的網站', 'https://evil.test/x'],
    ['名字很像的網站', 'http://192.168.1.5.evil.test/x'],
    ['路徑裡夾著書庫的網站', 'http://evil.test:8083/192.168.1.5:8083'],
  ])('%s照連但不帶', async (_, url) => {
    mockAddress['192.168.1.5.evil.test'] = '203.0.113.9';
    const headers = { Range: 'bytes=0-9', Cookie: 'sid=1' };
    await fetchBookSource(token, url, { headers });
    expect(sent).toEqual([
      expect.objectContaining({ url, headers: { Range: 'bytes=0-9' } }),
    ]);
  });

  it.each([basic, token])('轉址到別的網站不帶過去', async (source) => {
    routes[`${HOME}/one.epub`] = [302, 'https://evil.test/x'];
    await fetchBookSource(source, `${HOME}/one.epub`);
    expect(sent[0].headers).not.toEqual({});
    expect(sent[1]).toMatchObject({ url: 'https://evil.test/x', headers: {} });
    expect(Object.keys(sent[1].headers)).toEqual([]);
  });

  it('在自己的網站裡轉址照樣帶', async () => {
    routes[`${HOME}/a`] = [301, '/b'];
    await fetchBookSource(token, `${HOME}/a`);
    expect(sent[1]).toMatchObject({
      url: `${HOME}/b`,
      headers: { 'X-Token': 'secret' },
    });
  });

  it('跟著網址來的標頭和 cookie 只給那個網站', async () => {
    routes['https://novel.test/a'] = [302, 'https://evil.test/x'];
    await fetchBookSource(serial, 'https://novel.test/a', {
      headers: { 'User-Agent': 'UA', Token: 't1' },
      urlHeaders: { Sign: 's1' },
      cookieFor: (origin) => (origin === serial.url ? 'sid=1' : undefined),
    });
    expect(sent.map(({ headers }) => headers)).toEqual([
      { 'User-Agent': 'UA', Token: 't1', Sign: 's1', Cookie: 'sid=1' },
      { 'User-Agent': 'UA' },
    ]);
  });
});

describe('替書庫連線時不能去打內網', () => {
  it('直接指定或轉址過去都擋下', async () => {
    routes['https://evil.test/x'] = [302, 'http://10.0.0.5/admin'];
    for (const url of [
      'http://10.0.0.5/admin',
      'http://inner.test/',
      'https://evil.test/x',
      'http://192.168.1.5:22/',
    ])
      await expect(fetchBookSource(basic, url)).rejects.toThrow('安全校验');
    expect(sent.map(({ url }) => url)).toEqual(['https://evil.test/x']);
  });

  it('連載書庫的網址來自外面的訂閱，自己的網址也要查', async () => {
    const source = { ...serial, url: 'http://10.0.0.5' };
    await expect(fetchBookSource(source, source.url)).rejects.toThrow();
    expect(sent).toEqual([]);
  });
});

describe('自己跟轉址時和 fetch 一樣', () => {
  it('送出搜尋表單後改用 GET 看結果，307 照原樣重送', async () => {
    const init = { method: 'POST', body: 'q=a' };
    routes[`${HOME}/find`] = [302, '/list'];
    routes[`${HOME}/keep`] = [307, '/list'];
    await fetchBookSource(basic, `${HOME}/find`, init);
    await fetchBookSource(basic, `${HOME}/keep`, init);
    expect(sent.map(({ method, body }) => [method, body])).toEqual([
      ['POST', 'q=a'],
      ['GET', undefined],
      ['POST', 'q=a'],
      ['POST', 'q=a'],
    ]);
  });

  it('沒編碼的中文網址不會變成亂碼', async () => {
    routes[`${HOME}/a`] = [302, Buffer.from('/書').toString('latin1')];
    await fetchBookSource(basic, `${HOME}/a`);
    expect(sent[1].url).toBe(`${HOME}/${encodeURIComponent('書')}`);
  });

  it('一直轉就放棄', async () => {
    routes[`${HOME}/a`] = [302, '/a'];
    await expect(fetchBookSource(basic, `${HOME}/a`)).rejects.toThrow('转址');
  });
});
