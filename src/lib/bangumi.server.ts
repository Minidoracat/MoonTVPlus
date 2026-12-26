/* eslint-disable @typescript-eslint/no-explicit-any */

import { HttpsProxyAgent } from 'https-proxy-agent';

export type AnimeDataSource =
  | 'direct'
  | 'server-proxy'
  | 'custom-baseurl'
  | 'sakura';

export const DEFAULT_BANGUMI_BASE_URL = 'https://api.bgm.tv';
/** 镜像站 API */
export const BANGUMI_SAKURA_API_BASE_URL = 'https://api.bgm.lat';

export function isCloudflareEnvironment(): boolean {
  return (
    process.env.CF_PAGES === '1' || process.env.BUILD_TARGET === 'cloudflare'
  );
}

export function normalizeBangumiBaseUrl(baseUrl?: string): string {
  const normalized = (baseUrl || DEFAULT_BANGUMI_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return normalized || DEFAULT_BANGUMI_BASE_URL;
}

export async function fetchBangumiFromServer(
  path: string,
  options?: {
    baseUrl?: string;
    proxy?: string;
    /** 有給就用 POST 送這份 JSON */
    body?: unknown;
  }
): Promise<Response> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${normalizeBangumiBaseUrl(options?.baseUrl)}${normalizedPath}`;
  const proxy = options?.proxy?.trim();
  const sending = options?.body !== undefined;
  const fetchOptions: any = {
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'identity',
      'User-Agent': 'MoonTVPlus/1.0 (https://github.com)',
      ...(sending && { 'Content-Type': 'application/json' }),
    },
    ...(sending && { method: 'POST', body: JSON.stringify(options?.body) }),
  };

  if (isCloudflareEnvironment()) {
    return fetch(url, {
      ...fetchOptions,
      signal: AbortSignal.timeout(15000),
    }) as Promise<Response>;
  }

  fetchOptions.signal = AbortSignal.timeout(proxy ? 30000 : 15000);

  if (proxy) {
    fetchOptions.agent = new HttpsProxyAgent(proxy, {
      timeout: 30000,
      keepAlive: false,
    });
  }

  return fetch(url, fetchOptions) as Promise<Response>;
}
