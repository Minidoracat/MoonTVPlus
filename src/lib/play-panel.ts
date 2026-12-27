/** 播放頁右邊面板的計算：集數怎麼寫、怎麼分段、看到哪、來源的快慢與排序 */

import { stripDanmakuSource } from '@/lib/danmaku/format';

const seasonOf = (title?: string): number | null => {
  const match = title?.match(/[Ss](\d+)[Ee]\d{1,4}(?:\.\d+)?/);
  return match ? parseInt(match[1], 10) : null;
};

/**
 * 由最明確的寫法開始比：S01E05、第 5 集、[05]、EP05、_05_、05.檔名、整串數字。
 * 小數只收一位（5.5 集），不然 S01E05.1080p 會變成 5.108。
 */
const NUMBER_RULES = [
  /[Ss]\d+[Ee](\d{1,4}(?:\.\d(?!\d))?)/,
  /(\d+(?:\.\d+)?)(?:集|话|話)/,
  /[[(【](\d+(?:\.\d+)?)[\])】]/,
  /(?:^|[^a-zA-Z])(?:EP|E|ep|e)[.\s_-]*(\d+(?:\.\d(?!\d))?)/,
  /[_-](\d+(?:\.\d+)?)[_-]/,
  /^(\d{1,3}(?:\.\d(?!\d))?)\D/,
  /^\s*(\d+(?:\.\d+)?)\s*$/,
];

/** 從來源給的標題抓出集號；抓不到數字就用原本的標題，沒有標題就用第幾個 */
export const episodeLabel = (
  title: string | undefined,
  episodeNumber: number
): string => {
  if (!title) return String(episodeNumber);
  const ova = title.match(/OVA\s*(\d+(?:\.\d+)?)/i);
  if (ova) return `OVA ${ova[1]}`;
  for (const rule of NUMBER_RULES) {
    const found = title.match(rule);
    if (found) return String(parseFloat(found[1]));
  }
  return title;
};

export interface EpisodeGroup {
  label: string;
  /** 第幾集，從 1 開始，由小到大 */
  episodes: number[];
}

/** 至少兩集的標題寫得出第幾季就照季分，否則每 perPage 集一段 */
export const groupEpisodes = (
  titles: string[],
  total: number,
  perPage = 50
): EpisodeGroup[] => {
  if (titles.filter((title) => seasonOf(title) !== null).length >= 2) {
    const seasons = new Map<number, number[]>();
    const others: number[] = [];
    for (let episode = 1; episode <= total; episode += 1) {
      const season = seasonOf(titles[episode - 1]);
      if (season === null) others.push(episode);
      else seasons.set(season, [...(seasons.get(season) ?? []), episode]);
    }
    const groups = Array.from(seasons.entries())
      .sort(([a], [b]) => a - b)
      .map(([season, episodes]) => ({ label: `第 ${season} 季`, episodes }));
    return others.length
      ? [...groups, { label: '其他', episodes: others }]
      : groups;
  }

  return Array.from({ length: Math.ceil(total / perPage) }, (_, page) => {
    const from = page * perPage + 1;
    const to = Math.min(from + perPage - 1, total);
    return {
      label: `第 ${from}–${to} 集`,
      episodes: Array.from({ length: to - from + 1 }, (__, i) => from + i),
    };
  });
};

export interface Watched {
  done: boolean;
  text: string;
}

/** 看了多久 → 右邊那句。片尾通常會跳過，所以看到九成就算看完 */
export const watchedState = (
  playTime: number,
  totalTime: number
): Watched | null => {
  if (!(playTime > 1)) return null;
  const done = totalTime > 0 && playTime >= totalTime * 0.9;
  return {
    done,
    text: done ? '看完了' : `看到 ${Math.max(1, Math.floor(playTime / 60))} 分`,
  };
};

/** 正在看的那集之前，從這一段的第一集起連續看完的有幾集（收成一列用） */
export const leadingDone = (
  episodes: number[],
  current: number,
  isDone: (episode: number) => boolean
): number => {
  if (!episodes.includes(current)) return 0;
  const end = episodes.findIndex((n) => n >= current || !isDone(n));
  return Math.max(0, end);
};

/** 「1.4 MB/s」「860 KB/s」→ 每秒幾 KB；沒有數字就是 0 */
export const speedKBps = (text?: string): number => {
  const match = text?.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
  if (!match) return 0;
  return parseFloat(match[1]) * (match[2] === 'MB/s' ? 1024 : 1);
};

export const speedWord = (kbps: number): '快' | '普通' | '慢' => {
  if (kbps >= 1024) return '快';
  return kbps >= 512 ? '普通' : '慢';
};

/** 彈幕服務用代號寫來源。沒列到的（例如站長自己接的影片站）本來就是名稱，照原樣寫 */
const DANMAKU_FROM: Record<string, string> = {
  tencent: '騰訊',
  qq: '騰訊',
  iqiyi: '愛奇藝',
  qiyi: '愛奇藝',
  youku: '優酷',
  imgo: '芒果 TV',
  bilibili: '嗶哩嗶哩',
  bilibili1: '嗶哩嗶哩',
  migu: '咪咕',
  sohu: '搜狐',
  leshi: '樂視',
  xigua: '西瓜',
  maiduidui: '埋堆堆',
  aiyifan: '愛壹帆',
  hongguo: '紅果短劇',
  renren: '人人',
  hanjutv: '韓劇 TV',
  dandan: '彈彈play',
  bahamut: '巴哈姆特',
  animeko: 'Animeko',
  '360': '360 影視',
  custom: '自訂來源',
  local: '本機檔案',
};

/** 幾個來源合成一份時寫成 dandan&bahamut */
const danmakuFrom = (codes: string) =>
  codes
    .split('&')
    .map((code) => DANMAKU_FROM[code.trim().toLowerCase()] ?? code.trim())
    .join('、');

/**
 * 彈幕服務給的作品標題是「片名(2026)【电视剧】from tencent」，拆開才不會整串寫給人看。
 * 不是這個寫法的，【】裡的字就當成來源。
 */
export const splitDanmakuTitle = (title: string) => {
  const full = title.match(
    /^(.+?)(?:\(([^()]*)\))?【([^】]*)】\s*from\s+(.+)$/i
  );
  if (full) {
    const [, name, year = '', kind, from] = full;
    return {
      name: name.trim(),
      year: /^\d{4}$/.test(year) ? year : '',
      kind,
      from: danmakuFrom(from),
    };
  }
  return {
    name: stripDanmakuSource(title),
    year: '',
    kind: '',
    from: danmakuFrom(title.match(/【([^】]+)】/)?.[1] ?? ''),
  };
};

export interface SourceRank {
  /** 連不上 */
  bad: boolean;
  /** 沒有現在要看的那一集 */
  missing: boolean;
  /** 國語的 */
  mandarin?: boolean;
  kbps: number;
}

/** 國語的在前，再來是快的；沒有這一集的往後放，連不上的一律最後 */
export const compareSources = (a: SourceRank, b: SourceRank): number =>
  Number(a.bad) - Number(b.bad) ||
  Number(a.missing) - Number(b.missing) ||
  Number(b.mandarin ?? false) - Number(a.mandarin ?? false) ||
  b.kbps - a.kbps;
