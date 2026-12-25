import { resolveTVBoxBridgePlaybackUrl } from '@/lib/tvbox-bridge.client';
import { resolveEpisodeIndexForLine } from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';

export type TVEpisodePlayback = {
  url: string;
  sourceType?: 'm3u8' | 'flv' | 'native';
  live?: boolean;
};

/** 看到哪裡 */
export type TVSpot = {
  /** 第幾集，從 0 起算 */
  index: number;
  /** 第幾秒 */
  at: number;
};

/**
 * 打開一個來源或一條線路時從哪裡播。這裡沒有那一集時先播最後一集，
 * kept 是原本看到哪裡：不能被蓋掉，換到別的來源時還要從那裡接著播。
 */
export const landOn = (count: number, spot: TVSpot) => {
  const index = resolveEpisodeIndexForLine(count, spot.index);
  const kept = index === spot.index ? null : spot;
  return { index, kept, startTime: kept || spot.at <= 1 ? 0 : spot.at };
};

type SearchCachePayload = {
  status: 'complete' | 'partial';
  results: SearchResult[];
  query: string;
  updatedAt: number;
};

const searchRequests = new Map<string, Promise<SearchResult[]>>();

/** TV 界面的错误提示不透出接口路径、状态码和响应正文。 */
export function getTVErrorMessage(
  error: unknown,
  fallback = '沒有成功，等一下再試一次'
): string {
  const message = (
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : ''
  ).trim();
  if (/未返回播放地址|播放(?:地址|链接)为空/.test(message))
    return '這條線路沒有給播放網址，換一條線路或換來源試試';
  if (/超时|timeout|timed\s*out/i.test(message))
    return '等太久沒有回應，再試一次或換來源';
  if (/需要(?:二次|额外)解析/.test(message))
    return '這條線路不能直接播，換一條線路或換來源試試';
  if (/未启用|停用|不可用/.test(message))
    return '這個來源現在不能用，換一個來源試試';
  if (/当前设备.*(?:不支持|无法)/.test(message))
    return '這台裝置測不出這條線路的速度，可以直接播看看';
  if (/不支持测速|直播线路/.test(message))
    return '這條線路測不出速度，可以直接播看看';
  if (
    /媒体加载失败|HLS播放失败|networkError|mediaError|Failed to fetch/i.test(
      message
    )
  )
    return '影片讀不出來，換一條線路或換來源試試';
  if (
    !/[\u4e00-\u9fff]/.test(message) ||
    message.length > 120 ||
    /[{}[\]\\/]|\b(?:[45]\d{2}|Error|Exception|Spider|tvbox-bridge)\b/i.test(
      message
    )
  )
    return fallback;
  return message;
}

export function cacheTVSearchResults(query: string, results: SearchResult[]) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      `search_cache_${query.trim()}`,
      JSON.stringify({
        status: 'complete',
        results,
        query: query.trim(),
        updatedAt: Date.now(),
      } satisfies SearchCachePayload)
    );
  } catch {
    // ignore storage failures
  }
}

export function getCachedSearchResults(query?: string | null) {
  const keyword = query?.trim();
  if (!keyword || typeof window === 'undefined') return null;
  try {
    const cached = sessionStorage.getItem(`search_cache_${keyword}`);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as SearchCachePayload;
    if (
      Array.isArray(parsed.results) &&
      (parsed.results.length > 0 || parsed.status === 'complete')
    )
      return parsed.results;
  } catch {
    // ignore invalid cache
  }
  return null;
}

export async function fetchSearchResults(query: string) {
  const keyword = query.trim();
  const cached = getCachedSearchResults(keyword);
  if (cached) return cached;

  const pending = searchRequests.get(keyword);
  if (pending) return pending;
  const request = fetch(`/api/search?q=${encodeURIComponent(keyword)}`, {
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok) throw new Error('現在找不到來源，等一下再試一次');
      const data = await res.json();
      const results = (
        Array.isArray(data.results) ? data.results : []
      ) as SearchResult[];
      cacheTVSearchResults(keyword, results);
      return results;
    })
    .finally(() => searchRequests.delete(keyword));
  searchRequests.set(keyword, request);
  return request;
}

/** 补详情和测速只读取单个源，不触发整站搜索。 */
export async function fetchTVSourceDetail(params: {
  source: string;
  id: string;
  title?: string | null;
  fileName?: string | null;
  line?: string | null;
}): Promise<SearchResult> {
  const { source, id, title, fileName, line } = params;
  const qs = new URLSearchParams({ source, id, title: title || '' });
  if (fileName) qs.set('fileName', fileName);
  if (line) qs.set('line', line);
  const res = await fetch(`/api/source-detail?${qs.toString()}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('這個來源現在連不上，再試一次或換來源');
  return (await res.json()) as SearchResult;
}

export async function resolveTVEpisodePlayback(
  rawUrl: string,
  source?: string,
  proxyMode?: boolean
): Promise<TVEpisodePlayback> {
  let url = rawUrl;
  let mediaType: string | undefined;
  let live = false;
  const isBridgeUrl = url.startsWith('/api/tvbox-bridge/play');
  const lazyPrefixes = [
    '/api/xiaoya/play',
    '/api/openlist/play',
    '/api/netdisk/115/play',
    '/api/netdisk/123/play',
    '/api/netdisk/quark/play',
    '/api/netdisk/uc/play',
    '/api/netdisk/baidu/play',
    '/api/source-script/play',
  ];
  if (isBridgeUrl) {
    const result = await resolveTVBoxBridgePlaybackUrl(url);
    if (result.needsParse) {
      throw new Error('该线路需要额外解析，请尝试其他线路');
    }
    url = result.url;
    mediaType = result.mediaType;
    live = Boolean(result.isLive);
  } else if (lazyPrefixes.some((prefix) => url.startsWith(prefix))) {
    const separator = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${separator}format=json`, {
      cache: 'no-store',
    });
    const data = await res.json();
    if (!res.ok || typeof data?.url !== 'string' || !data.url.trim()) {
      throw new Error(data?.error || '获取播放链接失败');
    }
    url = data.url;
    mediaType = data.mediaType;
  }

  const sourceType: TVEpisodePlayback['sourceType'] =
    mediaType === 'hls' || mediaType === 'm3u8'
      ? 'm3u8'
      : mediaType === 'flv'
      ? 'flv'
      : mediaType === 'mp4' || mediaType === 'file'
      ? 'native'
      : undefined;
  const isM3u8 = sourceType
    ? sourceType === 'm3u8'
    : url.toLowerCase().includes('.m3u') ||
      !url.toLowerCase().match(/\.(mp4|flv|webm|mkv|avi|mov)(\?.*)?$/);
  // 桥接已经处理取流与请求头，不再交给普通采集源代理。
  if (
    proxyMode &&
    source &&
    isM3u8 &&
    !isBridgeUrl &&
    !url.startsWith('/api/proxy/')
  ) {
    url = `/api/proxy/vod/m3u8?url=${encodeURIComponent(
      url
    )}&source=${encodeURIComponent(source)}`;
  }
  return { url, sourceType, live };
}

/** 36:00、1:52:08 */
export function formatTVTime(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const rest = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
}

/** 集名。只是「第08集」這種就不用再寫一次，回傳空字串 */
export function getTVEpisodeName(title: string | undefined, index: number) {
  const name = title?.trim() ?? '';
  const number = /^(?:第\s*)?(\d+)\s*[集話话期回]?$/.exec(name)?.[1];
  return Number(number) === index + 1 ? '' : name;
}
