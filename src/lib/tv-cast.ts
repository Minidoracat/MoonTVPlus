import type { PlayRecord } from './types';

/** 送給電視的一部片。改欄位要一起改 moontv-firetv 的 Cast.kt；網站送出前還會補上 by、ticket、adult、expect */
export interface CastMedia {
  /** 這一次投放。重送時不變，電視才不會從頭再播 */
  id: string;
  /** 換集、換來源時，接的是哪一次投放；電視已經在播別的就不換。空的是直接換掉 */
  replaces?: string;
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
  /** 後面還有哪些集。電視播完自己接下去，投放的 id 不變；舊版 App 不會看 */
  nexts?: CastNext[];
  /** 短劇：一集本來就短，很快播完不是只播了廣告 */
  short?: boolean;
}

export interface CastNext {
  url: string;
  hls: boolean;
  episode: string;
  /** 第幾集，從 1 起 */
  index: number;
}

/** 主人讓誰用他的電視 */
export interface CastShare {
  user: string;
  /** 到什麼時候，0 是一直可以 */
  until: number;
  /** 那個帳號什麼時候建立的。刪掉後有人用同名註冊的不算 */
  since: number;
}

export const castShareKey = (owner: string) => `tv_cast_share:${owner}`;

/** 電視播到哪。改欄位要一起改 moontv-firetv 的 PlayerActivity.report() */
export interface CastNow {
  /** 哪一次投放 */
  id: string;
  key: string;
  /** 誰投的；自己投的是空的 */
  by?: string;
  /** 只有電視回報時有，網站不會傳給手機 */
  adult?: boolean;
  /** 不能讓這個人看到是哪一部，key 和片名都是空的 */
  hidden?: boolean;
  /** 第幾集，從 1 起 */
  index: number;
  title: string;
  episode: string;
  at: number;
  /** 0 是還不知道多長 */
  duration: number;
  status: 'playing' | 'paused' | 'buffering' | 'error';
  /** 播放器說的錯誤代號 */
  error?: string;
  /** 播到最後，不是被停掉的 */
  finished?: boolean;
  speed: number;
  /** 0 到 1，只管 App 的聲音 */
  volume: number;
  /** 播完自動接下一集，記在電視上；舊版 App 沒有 */
  next?: boolean;
  /** 0 自動、-1 最高、其他是畫面高度 */
  quality: number;
  /** 現在的畫質，叫法同來源清單（1080p）。還沒有畫面是空的 */
  label: string;
  /** 這部片有哪些畫質 */
  qualities: { height: number; label: string }[];
}

export interface CastTV {
  id: string;
  /** 誰的電視；自己的是空的 */
  owner?: string;
  /** 自己的電視才有，登出用（登入裝置的 tokenId） */
  device?: string;
  name: string;
  online: boolean;
  seenAt: number;
  /** 最近一次投放，電視怎麼回答 */
  last?: { id: string; status: 'playing' | 'failed'; error?: string };
  /** 沒在播是 null；舊版 App 不會回報，是 undefined */
  now?: CastNow | null;
  /** now 是幾毫秒前的 */
  ago: number;
  /** 上一次投放停在哪 */
  ended?: CastNow;
}

/** 要電視變成什麼樣子。重送、合併都不會多做一次 */
export interface CastOrder {
  paused?: boolean;
  at?: number;
  /** at 是給第幾集的。電視已經自己接到別集就不跳 */
  index?: number;
  next?: boolean;
  speed?: number;
  volume?: number;
  quality?: number;
  stop?: boolean;
}

const LIMITS = {
  at: [0, 1_000_000],
  index: [1, 100_000],
  speed: [0.25, 4],
  volume: [0, 1],
  quality: [-1, 10_000],
};

export const isCastOrder = (value: unknown): value is CastOrder =>
  typeof value === 'object' &&
  value !== null &&
  Object.keys(value).length > 0 &&
  Object.entries(value).every(([name, to]) => {
    if (['paused', 'stop', 'next'].includes(name)) {
      return typeof to === 'boolean';
    }
    const limit = LIMITS[name as keyof typeof LIMITS];
    return typeof to === 'number' && limit && to >= limit[0] && to <= limit[1];
  });

const isHttp = (url: unknown): url is string =>
  typeof url === 'string' && url.length <= 8192 && /^https?:\/\//i.test(url);

/** shortcut: 再多就停在最後那一集，要在手機上按下一集；有人真的一次連看這麼多集再放寬 */
const MAX_NEXTS = 200;

const isNexts = (nexts: unknown) =>
  nexts === undefined ||
  (Array.isArray(nexts) &&
    nexts.length <= MAX_NEXTS &&
    nexts.every(
      (next, i) =>
        isHttp(next?.url) &&
        Number.isInteger(next.index) &&
        next.index > (nexts[i - 1]?.index ?? 0)
    ));

export const isCastMedia = (value: unknown): value is CastMedia => {
  const media = value as Partial<CastMedia> | null;
  return (
    isHttp(media?.url) &&
    typeof media?.id === 'string' &&
    typeof media.key === 'string' &&
    typeof media.source === 'string' &&
    Number.isFinite(media.start) &&
    typeof media.record?.title === 'string' &&
    isNexts(media.nexts)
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
    try {
      const url = new URL(raw, origin);
      if (url.origin !== origin) {
        if (isHttp(url.href)) return url.href;
        continue;
      }
      if (!WRAPPERS.some((path) => url.pathname.startsWith(path))) continue;
      const inner = url.searchParams.get('url');
      if (isHttp(inner) && new URL(inner).origin !== origin) return inner;
    } catch {
      // 網址寫壞了，試下一個
    }
  }
  return null;
};

/** 網址看不出來的當成 HLS */
export const looksHls = (url: string) =>
  /\.m3u/i.test(url) || !/\.(mp4|flv|webm|mkv|avi|mov)(\?.*)?$/i.test(url);

/** 第 at 集（0 起算）後面電視可以自己接的。藏起來的跳過 */
export const castNexts = (
  episodes: string[],
  at: number,
  origin: string,
  hidden: (index: number) => boolean,
  text: (index: number) => string
) => {
  const nexts: CastNext[] = [];
  // 網址特別長的來源少排幾集，不能大到連現在這一集都送不出去
  let room = 500_000;
  for (let i = at + 1; i < episodes.length && nexts.length < MAX_NEXTS; i++) {
    if (hidden(i)) continue;
    const url = castUrl([episodes[i]], origin);
    // 網址要播到才解得出來的來源：停在這裡，不能跳過它去播再後面的
    if (!url || (room -= url.length) < 0) break;
    nexts.push({ url, hls: looksHls(url), episode: text(i), index: i + 1 });
  }
  return nexts;
};
