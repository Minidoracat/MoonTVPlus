import { parseCustomTimeFormat } from '@/lib/time';
import { TVBOX_LIVE_RELAY_PATH } from '@/lib/tvbox-live.shared';

export interface LiveChannel {
  id: string;
  tvgId: string;
  name: string;
  logo: string;
  group: string;
  url: string;
}

export interface LiveSource {
  key: string;
  name: string;
  url: string; // m3u 地址
  ua?: string;
  epg?: string; // 節目單
  from: 'config' | 'custom';
  channelNumber?: number;
  disabled?: boolean;
  proxyMode?: 'full' | 'm3u8-only' | 'direct';
}

export interface LineTest {
  status: 'testing' | 'ok' | 'fail';
  type?: 'm3u8' | 'flv' | 'mp4' | 'unknown';
  firstByteMs?: number;
  speedKBps?: number;
  bytesRead?: number;
  testedAt?: number;
  error?: string;
}

/** 清單的一列：同一組裡同名的頻道是同一台的幾條線路 */
export interface ChannelItem {
  key: string;
  name: string;
  group: string;
  logo: string;
  channels: LiveChannel[];
}

export const mergeChannels = (channels: LiveChannel[]): ChannelItem[] => {
  const items = new Map<string, ChannelItem>();
  channels.forEach((channel) => {
    const key = `${channel.group}::${channel.name.trim().toLowerCase()}`;
    const item = items.get(key);
    if (item) {
      item.channels.push(channel);
      item.logo ||= channel.logo;
      return;
    }
    const { name, group, logo } = channel;
    items.set(key, { key, name, group, logo, channels: [channel] });
  });
  return Array.from(items.values());
};

/** 台標一律走代理 */
export const logoUrl = (logo: string, sourceKey: string) =>
  !logo || logo.startsWith(`${TVBOX_LIVE_RELAY_PATH}?`)
    ? logo
    : `/api/proxy/logo?url=${encodeURIComponent(logo)}&source=${sourceKey}`;

/** 線路一、線路二… */
export const lineName = (index: number) =>
  `線路${'一二三四五六七八九十'[index] ?? index + 1}`;

/** 0.4 秒 */
export const seconds = (ms = 0) =>
  `${(Math.max(100, ms) / 1000).toFixed(1)} 秒`;

/** 每秒 3.2 MB；沒量到就是空的 */
export const speed = (kbps = 0) =>
  kbps >= 1024
    ? `每秒 ${(kbps / 1024).toFixed(1)} MB`
    : kbps > 0
    ? `每秒 ${Math.round(kbps)} KB`
    : '';

export interface Program {
  start: string;
  end: string;
  title: string;
}

/** 節目的時間換成毫秒，好比較 */
export interface Show {
  start: number;
  end: number;
  title: string;
}

/** 時間看不懂的節目拿掉（NaN 比大小一定是 false） */
export const toShows = (programs: Program[]): Show[] =>
  programs
    .map(({ start, end, title }) => ({
      start: parseCustomTimeFormat(start).getTime(),
      end: parseCustomTimeFormat(end).getTime(),
      title,
    }))
    .filter((show) => show.end > show.start)
    .sort((a, b) => a.start - b.start);

/** 現在播的節目；時間重疊就取比較短的，和節目表的整理規則一樣 */
export const showAt = (shows: Show[], now: number): Show | undefined =>
  shows
    .filter((show) => show.start <= now && now < show.end)
    .sort((a, b) => a.end - a.start - (b.end - b.start))[0];

/** 節目播到哪，0 到 1 */
export const played = (show: Show, now: number) =>
  (now - show.start) / (show.end - show.start);

export const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60000));

/** 20:00 */
export const clock = (time: number) => {
  const date = new Date(time);
  return [date.getHours(), date.getMinutes()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
};

const known = new Map<string, Show[]>();

/**
 * 一台的節目單。同一次開著網頁只問一次；讀取失敗不記，下次再問。
 * shortcut: 記住之後不會過期，節目單只給當天的來源過了午夜會看不到新節目，有人反映再加期限
 */
export const loadShows = async (sourceKey: string, tvgId: string) => {
  const key = `${sourceKey}:${tvgId}`;
  const saved = known.get(key);
  if (saved) return saved;
  const response = await fetch(
    `/api/live/epg?${new URLSearchParams({ source: sourceKey, tvgId })}`
  );
  const result = response.ok ? await response.json() : null;
  if (!result?.success) throw new Error('讀不到節目單');
  const shows = toShows(result.data?.programs ?? []);
  known.set(key, shows);
  return shows;
};

export const knownShows = (sourceKey: string, tvgId: string) =>
  known.get(`${sourceKey}:${tvgId}`);
