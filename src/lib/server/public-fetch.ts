import { validateProxyUrlServerSide } from '@/lib/server/ssrf';

const MAX_REDIRECTS = 5;

const parse = (url = '') => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

/**
 * 每次轉址都重新檢查，不讓人借這裡連進內網。不能連就回 null，url 是最後真正抓的網址。
 * 標頭會原樣帶到每一站，別放帳密；要帳密的走 fetchBookSource
 */
export async function fetchPublic(
  url: string,
  init: Omit<RequestInit, 'redirect'> = {},
  {
    own = [],
    via = fetch,
  }: {
    /** 站長自己在後台填的網址可以在內網，同一個網站（含埠號）就不檢查 */
    own?: (string | undefined)[];
    /** 要走代理或 node-fetch 的自己帶進來 */
    via?: (url: string, init: RequestInit) => Promise<Response>;
  } = {}
): Promise<{ response: Response; url: string } | null> {
  const trusted = own
    .map((mine) => parse(mine)?.origin)
    .filter((origin) => origin?.startsWith('http'));
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const target = parse(url);
    if (!target) return null;
    // 檢查和連線都用解析過的寫法；原字串交給 node-fetch，它可能認成別的主機
    url = target.href;
    if (
      !trusted.includes(target.origin) &&
      !(await validateProxyUrlServerSide(url))
    )
      return null;
    const response = await via(url, {
      // 有帶 signal，Next 才不會把回應複製一份；複製的話下面的 cancel 永遠等不完，影片也會多占一份記憶體
      signal: new AbortController().signal,
      ...init,
      redirect: 'manual',
    });
    const location =
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location');
    if (!location) return { response, url };
    // node-fetch 給的是 Node 的串流，沒有 cancel
    const body = response.body as
      | (ReadableStream & { destroy?: () => void })
      | null;
    if (body?.destroy) body.destroy();
    else await body?.cancel().catch(() => undefined);
    // 和 fetch 自己轉址時一樣：網址沒編碼的中文是 UTF-8
    url = new URL(Buffer.from(location, 'latin1').toString('utf8'), url).href;
  }
  return null;
}
