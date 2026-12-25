import { getApiErrorMessage } from './errors';
import { getSourceDisplayLabel, musicSources, normalizeSource } from './shared';
import type { MusicSource, Song } from './types';

/* ── 讀取 ── */

/** 叫音樂的 API。連不上、success 是 false 都會丟錯 */
export async function callMusic<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`/api/music/v2/${path}`, init);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) {
    throw new Error(getApiErrorMessage(body?.error, '伺服器沒有回應'));
  }
  return body.data as T;
}

const flying = new Map<string, Promise<unknown>>();

/** 讀一份資料。同一份排行榜正在讀就共用，不多問來源一次 */
export function getMusic<T>(path: string): Promise<T> {
  // 自己的歌單改完要立刻讀到新的，不能拿改之前那一次的
  if (!path.startsWith('discovery/')) return callMusic<T>(path);
  const running = flying.get(path);
  if (running) return running as Promise<T>;
  const request = callMusic<T>(path).finally(() => flying.delete(path));
  flying.set(path, request);
  return request;
}

const CACHE_TIME = 60 * 60 * 1000;

/** 看過的存一小時；過期的先拿來墊著，fresh 是 false */
export function readCache<T>(key: string): { data: T; fresh: boolean } | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) || 'null');
    if (!kept?.data) return null;
    return {
      data: kept.data,
      fresh: Date.now() - Number(kept.timestamp || 0) < CACHE_TIME,
    };
  } catch {
    return null;
  }
}

export function writeCache(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {
    // 瀏覽器空間滿了就不存，下次重讀
  }
}

/* ── 來源 ── */

export const sourceName = (source?: string) =>
  getSourceDisplayLabel(source, false);

/** 只有這兩個來源能找歌手和專輯 */
const FULL_SEARCH: MusicSource[] = ['wy', 'tx'];

export const canFindAll = (source: MusicSource) => FULL_SEARCH.includes(source);

/** 這個來源連不上時，下一個可以試的 */
export function nextSource(source: MusicSource, findAll = false): MusicSource {
  const keys = findAll ? FULL_SEARCH : musicSources.map((item) => item.key);
  return keys[(keys.indexOf(source) + 1) % keys.length];
}

/**
 * 網址帶過來的封面誰都能改，只收音樂來源自己的圖片網域，
 * 別人給的連結才不能讓瀏覽器去開站內的網址或外站。
 */
const COVER_HOST =
  /^https?:\/\/([\w-]+\.)+(126\.net|gtimg\.cn|qpic\.cn|qlogo\.cn|qq\.com|kugou\.com|kgimg\.com|kuwo\.cn|migu\.cn)\//i;
export const linkedCover = (url: string | null) =>
  url && COVER_HOST.test(url) ? url : undefined;

/* ── 時間、頁數 ── */

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(
    2,
    '0'
  )}`;

/** 來源給的長度有的是「04:29」、有的是秒數；沒給是空字串 */
export function songTime(song: Song) {
  const text = String(song.durationText || '');
  const [, minutes, rest] = /^(\d+):(\d{2})$/.exec(text) ?? [];
  const seconds = minutes
    ? Number(minutes) * 60 + Number(rest)
    : Number(song.duration) || Number(text) || 0;
  return seconds > 0 ? clock(seconds) : '';
}

/**
 * 總共幾頁；來源沒給總數就是 null。
 * 沒給時 API 會拿這一頁的筆數當總數，咪咕則固定回 99999。
 */
export function pageCount(total = 0, limit = 0, count = 0): number | null {
  if (!total || !limit || total === 99999) return null;
  if (total <= count && count >= limit) return null;
  return Math.ceil(total / limit);
}

/** 接上下一頁。來源到底了可能一直回同一批，整頁都列過就當作沒有了 */
export function addPage<T extends { id?: string | number; songId?: string }>(
  items: T[],
  list: T[],
  hasMore: boolean
) {
  // 找歌曲時 API 給的是 songId，沒有 id
  const key = (item: T) => item.songId ?? item.id;
  const seen = new Set(items.map(key));
  const fresh = list.filter((item) => !seen.has(key(item)));
  return { items: [...items, ...fresh], more: hasMore && fresh.length > 0 };
}

/* ── 排行榜 ── */

export interface Board {
  id: string;
  name: string;
  source: MusicSource;
}

/** 四種主要榜單，順序就是排在前面的順序，也是唱片套圖形的編號 */
const CHARTS = [
  /^(飙升|飆升)榜$/,
  /^(尖叫)?新歌榜$/,
  /^(尖叫)?(热歌|熱歌)榜$/,
  /^(原创|原創)榜$/,
];
export const chartKind = (name: string) =>
  CHARTS.findIndex((chart) => chart.test(name));

const LANGUAGE =
  /华语|華語|国语|國語|粤语|粵語|闽南|閩南|台语|台語|内地|內地|大陆|大陸|港台|香港|台湾|台灣|KKBOX|欧美|歐美|英国|英國|英语|英語|美国|美國|UK|Billboard|日语|日語|日本|日韩|日韓|Oricon|韩|韓|melon|俄|越南|泰国|泰國|泰语|泰語|法国|法國|法语|法語/i;
const STYLE =
  /说唱|說唱|嘻哈|电音|電音|舞曲|DJ|古典|民谣|民謠|摇滚|搖滾|古风|古風|国风|國風|国电|國電|纯音乐|純音樂|轻音乐|輕音樂|爵士|R&B|ACG|二次元|动漫|動漫|影视|影視|游戏|遊戲|电竞|電競|民族|乡村|鄉村|钢琴|鋼琴|金属|金屬|儿歌|兒歌/i;

/** 主要榜單最多四張，其餘照名稱分成曲風、語言，分不出來的放 other，一張都不少 */
export function groupBoards<T extends { name: string }>(boards: T[]) {
  const charts = CHARTS.flatMap(
    (chart) => boards.find((board) => chart.test(board.name)) ?? []
  );
  const main = [
    ...charts,
    ...boards.filter((board) => !charts.includes(board)),
  ].slice(0, 4);
  const rest = boards.filter((board) => !main.includes(board));
  const language = rest.filter((board) => LANGUAGE.test(board.name));
  const style = rest.filter(
    (board) => !language.includes(board) && STYLE.test(board.name)
  );
  const other = rest.filter(
    (board) => !language.includes(board) && !style.includes(board)
  );
  return { main, style, language, other };
}

/** 六種底色照排列順序輪流，相鄰兩張不會同色 */
export const TONES = 6;

export const boardHref = (board: Board, tone: number) =>
  `/music/rankings/${board.source}/${encodeURIComponent(
    board.id
  )}?${new URLSearchParams({ name: board.name, tone: String(tone) })}`;

export const toBoards = (data: {
  list?: { id: string; name: string; source?: string }[];
  source?: string;
}): Board[] =>
  (data.list ?? []).map((board) => ({
    id: board.id,
    name: board.name,
    source: normalizeSource(board.source || data.source),
  }));
