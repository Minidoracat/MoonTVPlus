import { validateProxyUrlServerSide } from '@/lib/server/ssrf';

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DEFAULT_CONNECT_TIMEOUT_MS = 8000;
const VALID_HOST_PATTERN = /^(?:[a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\])(:\d+)?$/;

export type VodUpstreamResult =
  | { ok: true; response: Response; url: string }
  | { ok: false; reason: 'forbidden' | 'network'; error?: unknown };

export interface VodUpstreamOptions {
  cache?: RequestCache;
  redirect?: RequestRedirect;
  timeoutMs?: number;
}

/** 只對連線與收到回應標頭設時限，拿到回應後立刻清掉，避免中途砍斷影片串流 */
async function fetchWithConnectTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 代理模式抓上游 m3u8 / 分片 / 密鑰：先做 SSRF 檢查再發請求；
 * 若原網址是 https:// 且在連線或 TLS 握手階段直接失敗（例如部分 CDN 節點 443 埠重設連線），
 * 改試同主機的 http://（同樣必須再過 SSRF 檢查），原本正常的 HTTPS 來源不受影響。
 */
export async function fetchVodUpstream(
  decodedUrl: string,
  options: VodUpstreamOptions = {}
): Promise<VodUpstreamResult> {
  if (!(await validateProxyUrlServerSide(decodedUrl))) {
    return { ok: false, reason: 'forbidden' };
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  const buildInit = (targetUrl: string): RequestInit => ({
    ...(options.cache ? { cache: options.cache } : {}),
    ...(options.redirect ? { redirect: options.redirect } : {}),
    headers: {
      'User-Agent': DEFAULT_USER_AGENT,
      Referer: targetUrl,
    },
  });

  try {
    const response = await fetchWithConnectTimeout(
      decodedUrl,
      buildInit(decodedUrl),
      timeoutMs
    );
    return { ok: true, response, url: response.url || decodedUrl };
  } catch (httpsError) {
    if (!decodedUrl.startsWith('https://')) {
      return { ok: false, reason: 'network', error: httpsError };
    }
    const httpUrl = `http://${decodedUrl.slice('https://'.length)}`;
    if (!(await validateProxyUrlServerSide(httpUrl))) {
      return { ok: false, reason: 'forbidden' };
    }
    try {
      const response = await fetchWithConnectTimeout(
        httpUrl,
        buildInit(httpUrl),
        timeoutMs
      );
      return { ok: true, response, url: response.url || httpUrl };
    } catch (httpError) {
      return { ok: false, reason: 'network', error: httpError };
    }
  }
}

/** 組合改寫 m3u8 用的代理前綴：反代 HTTPS 下優先讀 x-forwarded-proto，避免沒帶 referer 變 http:// */
export function resolveVodProxyBase(req: Request): string {
  const forwardedProto = req.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  let protocol =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : '';

  if (!protocol) {
    const referer = req.headers.get('referer');
    if (referer) {
      try {
        const refProto = new URL(referer).protocol.replace(':', '');
        if (refProto === 'https' || refProto === 'http') {
          protocol = refProto;
        }
      } catch {
        // ignore invalid referer
      }
    }
  }

  if (!protocol) {
    try {
      const reqProto = new URL(req.url).protocol.replace(':', '');
      protocol = reqProto === 'https' ? 'https' : 'http';
    } catch {
      protocol = 'http';
    }
  }

  const rawHost =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host')?.trim() ||
    '';

  if (rawHost && VALID_HOST_PATTERN.test(rawHost)) {
    return `${protocol}://${rawHost}/api/proxy/vod`;
  }

  try {
    const reqHost = new URL(req.url).host;
    if (reqHost && VALID_HOST_PATTERN.test(reqHost)) {
      return `${protocol}://${reqHost}/api/proxy/vod`;
    }
  } catch {
    // ignore invalid request url
  }

  return '/api/proxy/vod';
}
