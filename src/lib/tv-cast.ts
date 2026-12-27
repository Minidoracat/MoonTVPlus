import type { PlayRecord } from './types';

/** 送給電視的一部片。改欄位要一起改 moontv-firetv 的 Cast.kt */
export interface CastMedia {
  /** 這一次投放。重送時不變，電視才不會從頭再播 */
  id: string;
  /** 播放紀錄的 key：來源+影片。空的是不要寫紀錄 */
  key: string;
  source: string;
  url: string;
  hls: boolean;
  adblock: boolean;
  /** 第幾集，電影是空的 */
  episode: string;
  /** 從第幾秒開始 */
  start: number;
  /** 電視看到哪就補上時間寫回去 */
  record: Omit<PlayRecord, 'play_time' | 'total_time' | 'save_time'>;
}

export interface CastTV {
  id: string;
  name: string;
  online: boolean;
  seenAt: number;
  /** 最近一次投放，電視怎麼回答 */
  last?: { id: string; status: 'playing' | 'failed'; error?: string };
}

const isHttp = (url: unknown): url is string =>
  typeof url === 'string' && url.length <= 8192 && /^https?:\/\//i.test(url);

export const isCastMedia = (value: unknown): value is CastMedia => {
  const media = value as Partial<CastMedia> | null;
  return (
    isHttp(media?.url) &&
    typeof media?.id === 'string' &&
    typeof media.key === 'string' &&
    typeof media.source === 'string' &&
    Number.isFinite(media.start) &&
    typeof media.record?.title === 'string'
  );
};

/** 這幾支只是轉送，真正的網址在 url 參數裡 */
const WRAPPERS = ['/api/proxy-m3u8', '/api/proxy/vod/m3u8'];

/**
 * 電視沒有網站的登入，只能播外面的網址。
 * 依序試每個網址，本站轉送的拆出原本的；都不行（下載在手機裡、要登入才能讀）就是 null
 */
export const castUrl = (urls: (string | undefined)[], origin: string) => {
  for (const raw of urls) {
    if (!raw || /^(blob|data):/i.test(raw)) continue;
    let url: URL;
    try {
      url = new URL(raw, origin);
    } catch {
      continue;
    }
    if (url.origin !== origin) {
      if (isHttp(url.href)) return url.href;
      continue;
    }
    if (!WRAPPERS.some((path) => url.pathname.startsWith(path))) continue;
    const inner = url.searchParams.get('url');
    if (isHttp(inner) && new URL(inner).origin !== origin) return inner;
  }
  return null;
};
