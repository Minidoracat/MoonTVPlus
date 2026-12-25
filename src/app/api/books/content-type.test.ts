import type { NextRequest } from 'next/server';

import { GET as file, POST as postFile } from './file/route';
import { GET as image } from './image/route';

const mockSource = {
  id: 's',
  name: '書庫',
  type: 'opds',
  url: 'https://books.test',
};
jest.mock('dns', () => ({
  promises: { lookup: async () => ({ address: '203.0.113.9' }) },
}));
jest.mock('next/server', () => {
  class NextResponse {
    status: number;
    headers: Record<string, string>;
    constructor(
      public body: unknown,
      init: { status?: number; headers?: Record<string, string> } = {}
    ) {
      this.status = init.status ?? 200;
      this.headers = init.headers ?? {};
    }
    static json(body: unknown, init?: { status: number }) {
      const headers = { 'Content-Type': 'application/json' };
      return new NextResponse(body, { ...init, headers });
    }
  }
  return { NextResponse };
});
jest.mock('@/lib/db', () => ({ db: {} }));
jest.mock('@/lib/book-provider', () => ({
  bookProvider: { getSourceById: async () => mockSource },
}));
jest.mock('@/lib/legado.client', () => ({
  legadoClient: { getSourceById: async () => mockSource },
}));
jest.mock('./_utils', () => ({
  getAuthorizedBooksUsername: async () => 'me',
}));

let upstream: Record<string, string>;
global.fetch = (async () => ({
  ok: true,
  status: 200,
  body: { cancel: async () => undefined },
  headers: { get: (name: string) => upstream[name.toLowerCase()] ?? null },
  arrayBuffer: async () => new ArrayBuffer(1),
})) as unknown as typeof fetch;

type Answer = { status: number; headers: Record<string, string> };
type Handler = (request: NextRequest) => Promise<unknown>;
let count = 0;
/** 對方說檔案是 type 類型時，我們回給瀏覽器什麼 */
const open = async (
  handler: Handler,
  type?: string,
  { url = `https://books.test/${(count += 1)}`, ...more } = {} as Record<
    string,
    string
  >
) => {
  upstream = { ...(type !== undefined && { 'content-type': type }), ...more };
  return (await handler({
    url: `http://site/api?sourceId=s&url=${url}&href=${url}`,
    headers: new Map(),
    json: async () => ({ sourceId: 's', href: url }),
  } as unknown as NextRequest)) as Answer;
};

const PAGES = [
  'text/html',
  'TEXT/HTML; charset=utf-8',
  'application/xhtml+xml',
  'text/xml',
  'application/javascript',
  'image/png, text/html',
  'application/pdf, text/html',
  'image/',
];

describe('書庫傳來網頁時不會在本站的權限下打開', () => {
  it.each(PAGES)('檔案說是 %s：只能下載', async (type) => {
    for (const handler of [file, postFile]) {
      const { status, headers } = await open(handler, type);
      expect(status).toBe(200);
      expect(headers['Content-Type']).toBe('application/octet-stream');
      expect(headers['X-Content-Type-Options']).toBe('nosniff');
    }
  });

  it.each(PAGES)('圖片說是 %s：不給', async (type) => {
    const { status, headers } = await open(image, type);
    expect(status).toBe(415);
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('SVG 照樣能當封面，直接打開時關在 sandbox 裡', async () => {
    const url = 'https://books.test/cover.svg';
    const type = 'image/svg+xml; charset=utf-8';
    const answers = [
      await open(file, type),
      await open(image, type, { url }),
      // 第二次是從快取拿的
      await open(image, type, { url }),
    ];
    for (const { status, headers } of answers) {
      expect(status).toBe(200);
      expect(headers['Content-Type']).toBe('image/svg+xml');
      expect(headers['X-Content-Type-Options']).toBe('nosniff');
      expect(headers['Content-Security-Policy']).toMatch(
        /^sandbox; default-src 'none';/
      );
    }
  });
});

describe('正常的檔案照舊', () => {
  it('圖床把圖片標成 octet-stream，照樣放行', async () => {
    const { status, headers } = await open(image, 'application/octet-stream');
    expect(status).toBe(200);
    expect(headers).toMatchObject({
      'Content-Type': 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
  });
  it.each([
    ['application/epub+zip', 'application/epub+zip'],
    ['application/pdf;charset=binary', 'application/pdf'],
  ])('%s 保留類型、大小和檔名', async (type, expected) => {
    const { headers } = await open(file, type, {
      'content-length': '9',
      'content-disposition': 'attachment; filename="a"',
    });
    expect(headers).toMatchObject({
      'Content-Type': expected,
      'Content-Length': '9',
      'Content-Disposition': 'attachment; filename="a"',
    });
    // 瀏覽器內建的 PDF 閱讀器在 sandbox 裡打不開
    expect(headers).not.toHaveProperty('Content-Security-Policy');
  });

  it('對方沒說類型時看副檔名', async () => {
    const typeOf = async (url: string) =>
      (await open(file, undefined, { url })).headers['Content-Type'];
    expect(await typeOf('https://books.test/a.EPUB')).toBe(
      'application/epub+zip'
    );
    expect(await typeOf('https://books.test/a.pdf')).toBe('application/pdf');
    expect(await typeOf('https://books.test/a.html')).toBe(
      'application/octet-stream'
    );
  });
});
