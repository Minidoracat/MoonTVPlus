import { Readable } from 'node:stream';

import { isCloudflareEnvironment } from '@/lib/bangumi.server';
import { safeFetch } from '@/lib/safe-http';
import { fetchPublic } from '@/lib/server/public-fetch';
import type { LiveSource } from '@/lib/tvbox-live.server';

/** 站長自己加的直播源可以在內網；TVBox 訂閱裡的是別人寫的，不算 */
export const ownLiveUrls = (
  source?: Pick<LiveSource, 'url' | 'epg' | 'tvbox'>
) => (source && !source.tvbox ? [source.url, source.epg] : []);

/**
 * 直播源（频道列表 / EPG / m3u8 / TS 分片）统一请求入口。
 *
 * 部分直播源部署在 Cloudflare WAF 之后，会按 TLS 指纹、User-Agent 和连接
 * 是否复用来综合判定：
 * - Node 原生 fetch（undici）即使带上 okhttp 等播放器 UA 也会被 challenge；
 * - node-fetch（底层 node:https）配合播放器 UA 可以正常通过；
 * - 建连后复用的 keep-alive 连接可能已被打上 challenge 标记，后续请求会持续 403，
 *   因此这里强制每次新建连接。
 * Cloudflare Workers 运行时没有 node:https，仍使用原生 fetch。
 * 頻道網址是直播源或瀏覽器給的，連進內網會丟錯。
 */
export async function fetchLive(
  url: string,
  source: LiveSource,
  init?: RequestInit
): Promise<Response> {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, key) => {
    headers[key] = value;
  });
  headers['User-Agent'] = source.ua || 'AptvPlayer/1.4.10';

  const upstream = await fetchPublic(
    url,
    { ...init, headers },
    {
      own: ownLiveUrls(source),
      via: isCloudflareEnvironment()
        ? undefined
        : (target, options) =>
            safeFetch(target, options, undefined, { forceNonKeepAlive: true }),
    }
  );
  if (!upstream) throw new Error('不能连接内网地址');
  return upstream.response;
}

/**
 * 把响应体统一转成 Web ReadableStream。
 * node-fetch 返回的是 Node.js Readable，不能直接交给 Response 或 getReader()。
 */
export function toWebStream(
  body: unknown
): ReadableStream<Uint8Array> | null {
  if (!body) {
    return null;
  }
  if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') {
    return body as ReadableStream<Uint8Array>;
  }
  return Readable.toWeb(body as Readable) as ReadableStream<Uint8Array>;
}
