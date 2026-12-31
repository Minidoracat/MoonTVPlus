import { validateProxyUrlServerSide } from './ssrf';
import type { BookSource } from '../book.types';

const MAX_REDIRECTS = 10;

type HeaderMap = Record<string, string>;

/** 可以帶去別的網站的標頭；其他的（Cookie、token…）都可能是帳密 */
const OPEN_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'origin',
  'range',
  'referer',
  'user-agent',
  'x-requested-with',
];

const openOnly = (headers: HeaderMap): HeaderMap =>
  Object.fromEntries(
    Object.entries(headers).filter(([name]) =>
      OPEN_HEADERS.includes(name.toLowerCase())
    )
  );

// 連載書庫的「網址」有時其實是名稱，認不出來就當成別的網站
const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

const authHeaders = (source: BookSource): HeaderMap => {
  if (source.authMode === 'basic' && source.username) {
    const pair = `${source.username}:${source.password || ''}`;
    return { Authorization: `Basic ${Buffer.from(pair).toString('base64')}` };
  }
  if (source.authMode === 'header' && source.headerName && source.headerValue)
    return { [source.headerName]: source.headerValue };
  return {};
};

export const mimeOf = (response: Response) =>
  (response.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

// 要整段吻合：「image/png, text/html」瀏覽器會當成網頁
export const isImage = (mime: string) => /^image\/[\w.+-]+$/.test(mime);

/** 書庫的檔案轉交給瀏覽器時的標頭。SVG 裡能放程式，sandbox 讓人直接打開網址時也跑不起來 */
export const proxyHeaders = (mime: string): HeaderMap => ({
  'Content-Type': mime,
  'X-Content-Type-Options': 'nosniff',
  ...(isImage(mime) && {
    'Content-Security-Policy':
      "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
  }),
});

/**
 * 伺服器替書庫連線一律走這裡。href 是瀏覽器給的，所以帳密只送給和書庫設定同一個網站，轉址到別站也不帶。
 * 取捨：封面或檔案放在別的網域、又要登入的書庫會讀不到。
 */
export async function fetchBookSource(
  source: BookSource,
  url: string,
  init: Omit<RequestInit, 'headers' | 'redirect'> & {
    /** 書庫設定的標頭：完整的只給書庫自己的網站 */
    headers?: HeaderMap;
    /** 每一站自己發的 cookie */
    cookieFor?: (origin: string) => string | undefined;
    /** 跟著這個網址來的標頭：完整的只給這個網址的網站 */
    urlHeaders?: HeaderMap;
  } = {}
): Promise<Response> {
  const { headers = {}, urlHeaders = {}, cookieFor, ...options } = init;
  const home = originOf(source.url);
  const first = originOf(url);
  let target = url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const origin = originOf(target);
    const isHome = !!origin && origin === home;
    // 站長自己填的書庫可以在內網；連載書庫的網址來自外面的訂閱，每一跳都要查
    const trusted = isHome && source.type !== 'legado';
    if (!trusted && !(await validateProxyUrlServerSide(target)))
      throw new Error('目标地址未通过安全校验');

    const sent = {
      ...(isHome ? { ...headers, ...authHeaders(source) } : openOnly(headers)),
      ...(origin === first ? urlHeaders : openOnly(urlHeaders)),
    };
    delete sent.Host;
    delete sent.host;
    const cookie = cookieFor?.(origin);
    if (cookie) sent.Cookie = cookie;
    const response = await fetch(target, {
      // 沒帶 signal 時 Next 會把回應複製一份，下面的 cancel 就永遠等不完
      signal: new AbortController().signal,
      ...options,
      headers: sent,
      cache: 'no-store',
      redirect: 'manual',
    }).catch(() => {
      // 網址帶帳密或標頭寫錯時，原訊息會附上整串內容，而這些訊息會回到瀏覽器
      throw new Error('连不上书源，或书源的网址、认证设置有误');
    });

    const { status } = response;
    const location =
      status >= 300 && status < 400 && response.headers.get('location');
    if (!location) return response;
    await response.body?.cancel().catch(() => undefined);
    // 和 fetch 自己轉址時一樣：網址沒編碼的中文是 UTF-8；送表單後轉址改用 GET 去看結果
    target = new URL(
      Buffer.from(location, 'latin1').toString('utf8'),
      target
    ).toString();
    if (
      status === 303 ||
      ((status === 301 || status === 302) &&
        options.method?.toUpperCase() === 'POST')
    ) {
      options.method = 'GET';
      delete options.body;
    }
  }
  throw new Error('书源转址太多次');
}
