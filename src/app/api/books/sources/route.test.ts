import type { NextRequest } from 'next/server';

import { GET } from './route';
import { GET as catalog } from '../catalog/route';
import { POST as detail } from '../detail/route';
import { GET as file } from '../file/route';
import { GET as image } from '../image/route';
import { GET as chapter } from '../read/chapter/route';
import { GET as search } from '../search/route';

const SECRETS = /reader-bob|pass-1234|token-5678|api-key-90|books\.example/;

const FEED = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>書庫</title>
  <link rel="search" type="application/atom+xml" href="/find?q={searchTerms}"/>
  <entry>
    <id>one</id><title>山城雨夜</title>
    <link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="/one.epub"/>
  </entry>
</feed>`;

const secret = {
  username: 'reader-bob',
  password: 'pass-1234',
  headerName: 'X-Token',
  headerValue: 'token-5678',
};
const mockSources = [
  {
    ...secret,
    id: 'ok',
    name: '自己的書庫',
    type: 'opds',
    authMode: 'basic',
    url: 'https://books.example/opds?key=api-key-90',
    searchTemplate: 'https://books.example/find?key=api-key-90&q={searchTerms}',
  },
  {
    ...secret,
    id: 'down',
    name: '帳密寫在網址的書庫',
    type: 'opds',
    authMode: 'header',
    url: 'https://reader-bob:pass-1234@books.example/opds',
  },
];
const mockLegado = [
  {
    id: 'legado_1',
    name: '連載',
    type: 'legado',
    url: 'https://books.example',
    legado: {
      searchUrl: '/s?q={key}',
      header: '{"Cookie":"token-5678"}',
      ruleContent: { content: 'body@text' },
    },
  },
];

jest.mock('dns', () => ({
  promises: { lookup: async () => ({ address: '203.0.113.9' }) },
}));
jest.mock('next/server', () => ({
  NextResponse: class {
    status = 200;
    json = async () => null;
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/config', () => ({
  getConfig: async () => ({
    OPDSConfig: { Enabled: true, Sources: mockSources },
  }),
}));
jest.mock('@/lib/legado/subscription-store', () => ({
  legadoSubscriptionStore: {
    getSourcesForSubscriptions: async () => mockLegado,
  },
}));
jest.mock('@/lib/db', () => ({
  db: { getBookShelf: async () => null, getBookReadRecord: async () => null },
}));
jest.mock('../_utils', () => ({
  getAuthorizedBooksUsername: async () => 'me',
}));

// 和 Node 的 fetch 一樣：網址裡有帳密就丟錯，訊息附上整串網址
const mockFetch = jest.fn(async (url: string, init: RequestInit) => {
  if (new URL(url).username)
    throw new TypeError(
      `Request cannot be constructed from a URL that includes credentials: ${url} ${JSON.stringify(
        init.headers
      )}`
    );
  return {
    ok: true,
    status: 200,
    url,
    headers: new Map(),
    text: async () => FEED,
    arrayBuffer: async () => new TextEncoder().encode(FEED).buffer,
  };
});
global.fetch = mockFetch as unknown as typeof fetch;

const call = async (
  handler: (request: NextRequest) => Promise<Response>,
  query = '',
  body?: unknown
) => {
  const response = await handler({
    url: `http://site/api/books${query}`,
    headers: new Map(),
    json: async () => body,
  } as unknown as NextRequest);
  return { status: response.status, body: await response.json() };
};

describe('電子書 API 不把書庫的帳密送到瀏覽器', () => {
  it('書庫清單只有畫面要用的欄位', async () => {
    const { body } = await call(GET);
    expect(body.sources).toEqual([
      {
        id: 'ok',
        name: '自己的書庫',
        type: 'opds',
        capabilities: { searchSupported: true, catalogSupported: true },
      },
      {
        id: 'down',
        name: '帳密寫在網址的書庫',
        type: 'opds',
        capabilities: {
          searchSupported: false,
          catalogSupported: false,
          lastError: expect.any(String),
        },
      },
      {
        id: 'legado_1',
        name: '連載',
        type: 'legado',
        capabilities: { searchSupported: true, catalogSupported: false },
      },
    ]);
    expect(JSON.stringify(body)).not.toMatch(SECRETS);
  });

  it('伺服器自己去書庫拿資料時照樣帶著帳密', async () => {
    mockFetch.mockClear();
    await call(catalog, '?sourceId=ok&href=/new');
    // 只比網址和標頭：比整包時裡面的 AbortSignal 會讓 jest 印差異印到當掉
    const [url, { headers }] = mockFetch.mock.calls[0];
    const basic = Buffer.from('reader-bob:pass-1234').toString('base64');
    expect({ url, headers }).toEqual({
      url: 'https://books.example/new',
      headers: { Authorization: `Basic ${basic}` },
    });
  });

  it.each([
    ['目錄', (url: string) => call(catalog, `?sourceId=ok&href=${url}`)],
    ['檔案', (url: string) => call(file, `?sourceId=ok&href=${url}`)],
    [
      '介紹',
      (href: string) => call(detail, '', { sourceId: 'ok', bookId: 'x', href }),
    ],
    ['圖片', (url: string) => call(image, `?sourceId=legado_1&url=${url}`)],
    ['章節', (url: string) => call(chapter, `?sourceId=legado_1&href=${url}`)],
  ])('%s：網址換成別的網站就不帶帳密', async (name, open) => {
    // 每一筆用自己的網址，才不會吃到前一筆的快取而沒有真的連線
    const path = encodeURIComponent(name);
    const sentTo = async (url: string) => {
      mockFetch.mockClear();
      await open(encodeURI(url));
      const call = mockFetch.mock.calls.find(
        ([target]) => new URL(target).origin === new URL(url).origin
      );
      return JSON.stringify(call?.[1].headers);
    };
    const secret = /Authorization|token-5678/;
    expect(await sentTo(`https://books.example/${path}`)).toMatch(secret);
    const evil = await sentTo(`https://evil.test/${path}`);
    expect(evil).toBeDefined();
    expect(evil).not.toMatch(secret);
  });

  it('目錄首頁不回書庫設定裡的網址', async () => {
    const { status, body } = await call(catalog, '?sourceId=ok');
    expect(status).toBe(200);
    expect(body.entries).toHaveLength(1);
    expect(JSON.stringify(body)).not.toMatch(/api-key-90|pass-1234/);
  });

  it('連不上時的錯誤訊息也沒有帳密', async () => {
    const answers = await Promise.all([
      call(catalog, '?sourceId=down'),
      call(search, '?q=a&sourceId=down'),
      call(
        file,
        `?sourceId=down&href=${encodeURIComponent(mockSources[1].url)}`
      ),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([500, 200, 400]);
    expect(answers[1].body.failedSources).toHaveLength(1);
    expect(JSON.stringify(answers)).not.toMatch(SECRETS);
  });
});
