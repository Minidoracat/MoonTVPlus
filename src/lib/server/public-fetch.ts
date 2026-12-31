import { validateProxyUrlServerSide } from '@/lib/server/ssrf';

const MAX_REDIRECTS = 5;

/**
 * 每次轉址都重新檢查，不讓人借這裡連進內網。不能連就回 null，url 是最後真正抓的網址。
 * 標頭會原樣帶到每一站，別放帳密；要帳密的走 fetchBookSource
 */
export async function fetchPublic(
  url: string,
  init: Omit<RequestInit, 'redirect'> = {}
): Promise<{ response: Response; url: string } | null> {
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!(await validateProxyUrlServerSide(url))) return null;
    const response = await fetch(url, {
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
    await response.body?.cancel().catch(() => undefined);
    // 和 fetch 自己轉址時一樣：網址沒編碼的中文是 UTF-8
    url = new URL(Buffer.from(location, 'latin1').toString('utf8'), url).href;
  }
  return null;
}
