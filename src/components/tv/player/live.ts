import { useEffect, useState } from 'react';

import { getAllFavorites, getAllPlayRecords } from '@/lib/db.client';
import { parseCustomTimeFormat } from '@/lib/time';
import { TVBOX_LIVE_RELAY_PATH } from '@/lib/tvbox-live.shared';

/** 電視直播兩頁（選台、播放）共用的資料 */

export interface LiveSource {
  key: string;
  name: string;
  proxyMode?: 'full' | 'm3u8-only' | 'direct';
}
export interface LiveChannel {
  id: string;
  tvgId: string;
  name: string;
  logo?: string;
  group: string;
  url: string;
  /** 台號：在這個來源裡排第幾 */
  number: number;
}
interface Program {
  start: string;
  end: string;
  title: string;
}
export interface GuideRow {
  /** 20:00 */
  time: string;
  title: string;
  /** 現在正在播 */
  on: boolean;
}
export interface LiveGuide {
  state: 'loading' | 'ready' | 'failed';
  rows: GuideRow[];
}
export interface LiveGroup {
  /** COMMON、ALL 或分類名 */
  key: string;
  name: string;
  count: number;
}

export const livePlayHref = (source: string, id?: string) =>
  `/tv/live/play?source=${encodeURIComponent(source)}` +
  (id ? `&id=${encodeURIComponent(id)}` : '');

export const getLogoUrl = (logo?: string, source?: string) => {
  if (
    !logo ||
    logo.startsWith(`${TVBOX_LIVE_RELAY_PATH}?`) ||
    logo.startsWith('/api/proxy/logo')
  )
    return logo || '';
  const from = source ? `&source=${encodeURIComponent(source)}` : '';
  return `/api/proxy/logo?url=${encodeURIComponent(logo)}${from}`;
};

/* ───── 上次看的、最近看的（只記在這台電視） ───── */

const LAST_KEY = 'tv_live_last_channel';
const RECENT_KEY = 'tv_live_recent';

const readSaved = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};

export interface LastChannel {
  source: string;
  id: string;
}
export const lastChannel = () => readSaved<LastChannel>(LAST_KEY);

const recentKeys = () => {
  const saved = readSaved<string[]>(RECENT_KEY);
  return Array.isArray(saved) ? saved : [];
};

export const rememberChannel = (source: LiveSource, channel: LiveChannel) => {
  const key = `live_${source.key}+live_${channel.id}`;
  try {
    localStorage.setItem(
      LAST_KEY,
      JSON.stringify({
        source: source.key,
        sourceName: source.name,
        id: channel.id,
        title: channel.name,
        group: channel.group,
        logo: channel.logo || '',
        updatedAt: Date.now(),
      })
    );
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(
        [key, ...recentKeys().filter((item) => item !== key)].slice(0, 12)
      )
    );
  } catch {
    // 存不進去就不記，不影響看直播
  }
};

/* ───── 來源與頻道 ───── */

const load = async <T>(url: string, what: string): Promise<T[]> => {
  const response = await fetch(url, { cache: 'no-store' }).catch(() => null);
  if (response?.status === 401 || response?.status === 403)
    throw new Error('這個帳號還不能看直播，請站長打開直播權限');
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (!body) throw new Error(`現在讀不到${what}，等一下再重新整理`);
  return body.data || [];
};

/** 先拿來源，再拿那個來源的頻道。first 是一開始要停在哪個來源 */
export const useLive = (first?: string | null) => {
  const [sources, setSources] = useState<LiveSource[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{
    source: string;
    channels: LiveChannel[];
  } | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    setError('');
    setLoaded(null);
    setSources(null);
    load<LiveSource & { disabled?: boolean }>(
      '/api/live/sources',
      '直播來源'
    ).then(
      (list) => alive && setSources(list.filter((item) => !item.disabled)),
      (failure: Error) => alive && setError(failure.message)
    );
    return () => {
      alive = false;
    };
  }, [round]);

  const source =
    sources?.find((item) => item.key === (picked ?? first)) ??
    sources?.[0] ??
    null;
  const key = source?.key;

  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    setError('');
    load<Omit<LiveChannel, 'number'>>(
      `/api/live/channels?source=${encodeURIComponent(key)}`,
      '這個來源的頻道'
    ).then(
      (list) =>
        alive &&
        setLoaded({
          source: key,
          channels: list.map((item, index) => ({
            ...item,
            tvgId: item.tvgId || item.name,
            group: item.group || '其他',
            number: index + 1,
          })),
        }),
      (failure: Error) => alive && setError(failure.message)
    );
    return () => {
      alive = false;
    };
  }, [key]);

  return {
    /** null 是還在讀 */
    sources,
    source,
    /** null 是還在讀 */
    channels: loaded && loaded.source === key ? loaded.channels : null,
    error,
    pickSource: setPicked,
    reload: () => setRound((value) => value + 1),
  };
};

/* ───── 分類 ───── */

/** 頻道自己的分類也可能叫這兩個名字，所以代號另外取 */
export const COMMON = '*common';
export const ALL = '*all';
const COMMON_MAX = 12;

type Saved = Record<string, { origin?: string; save_time: number }>;

/** 常用：收藏在前、最近看的在後。回傳 頻道 id → 為什麼在這裡 */
export const pickCommon = (
  source: string,
  favorites: Saved,
  records: Saved,
  recent: string[]
) => {
  const live = (saved: Saved) =>
    Object.entries(saved)
      .filter(([, item]) => item.origin === 'live')
      .sort((a, b) => (b[1].save_time || 0) - (a[1].save_time || 0))
      .map(([key]) => key);
  const starred = live(favorites);
  const prefix = `live_${source}+live_`;
  const ids = Array.from(
    new Set([...starred, ...recent, ...live(records)])
  ).filter((key) => key.startsWith(prefix));
  return new Map(
    ids
      .slice(0, COMMON_MAX)
      .map((key) => [
        key.slice(prefix.length),
        starred.includes(key) ? '收藏' : '最近看的',
      ])
  );
};

/** null 是還在讀。again 換了就重讀一次 */
export const useCommon = (source?: string, again?: unknown) => {
  const [common, setCommon] = useState<{
    source: string;
    marks: Map<string, string>;
  } | null>(null);
  useEffect(() => {
    if (!source) return undefined;
    let alive = true;
    void Promise.all([
      getAllFavorites().catch(() => ({})),
      getAllPlayRecords().catch(() => ({})),
    ]).then(([favorites, records]) => {
      if (alive)
        setCommon({
          source,
          marks: pickCommon(source, favorites, records, recentKeys()),
        });
    });
    return () => {
      alive = false;
    };
  }, [source, again]);
  return common && common.source === source ? common.marks : null;
};

export const groupsOf = (
  channels: LiveChannel[],
  marks: Map<string, string>
): LiveGroup[] => {
  const counts = new Map<string, number>();
  channels.forEach(({ group }) =>
    counts.set(group, (counts.get(group) || 0) + 1)
  );
  return [
    {
      key: COMMON,
      name: '常用',
      count: channels.filter((item) => marks.has(item.id)).length,
    },
    { key: ALL, name: '全部', count: channels.length },
    ...Array.from(counts, ([name, count]) => ({ key: name, name, count })),
  ];
};

/** 有打字就在全部頻道裡找台名和分類，沒有才看選到的分類 */
export const channelsIn = (
  channels: LiveChannel[],
  marks: Map<string, string>,
  group: string,
  query = ''
) => {
  const word = query.trim().toLowerCase();
  if (!word && group === ALL) return channels;
  return channels.filter((item) =>
    word
      ? `${item.name}\n${item.group}`.toLowerCase().includes(word)
      : group === COMMON
      ? marks.has(item.id)
      : item.group === group
  );
};

/* ───── 節目表 ───── */

/** 從現在正在播的那一節開始排 */
export const upcoming = (programs: Program[], now = Date.now()): GuideRow[] =>
  programs
    .map(({ start, end, title }) => ({
      title,
      start: parseCustomTimeFormat(start),
      end: parseCustomTimeFormat(end).getTime(),
    }))
    .filter(({ end }) => end > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .filter(
      ({ start }, index, all) =>
        !index || start.getTime() !== all[index - 1].start.getTime()
    )
    .map(({ start, title }) => ({
      title,
      time: start.toTimeString().slice(0, 5),
      on: start.getTime() <= now,
    }));

const GUIDE_FRESH_MS = 10 * 60_000;
const guides = new Map<string, { at: number; programs: Program[] }>();
const guideKey = (source?: string, channel?: LiveChannel | null) =>
  source && channel ? `${source}\n${channel.tvgId}` : '';

/** 查過節目表的台才知道現在播什麼 */
export const nowPlaying = (source?: string, channel?: LiveChannel | null) =>
  upcoming(guides.get(guideKey(source, channel))?.programs || []).find(
    (row) => row.on
  )?.title;

/** 只查這一台。停在上面一下才查，一路往下按不會每台都查 */
export const useGuide = (
  source?: string,
  channel?: LiveChannel | null
): LiveGuide => {
  const key = guideKey(source, channel);
  const [failed, setFailed] = useState('');
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!key || Date.now() - (guides.get(key)?.at || 0) < GUIDE_FRESH_MS)
      return undefined;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const [from, tvgId] = key.split('\n');
      const response = await fetch(
        `/api/live/epg?source=${encodeURIComponent(
          from
        )}&tvgId=${encodeURIComponent(tvgId)}`
      ).catch(() => null);
      const body = response?.ok
        ? await response.json().catch(() => null)
        : null;
      if (body)
        guides.set(key, {
          at: Date.now(),
          programs: body.data?.programs || [],
        });
      if (!alive) return;
      setFailed(body ? '' : key);
      redraw((value) => value + 1);
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [key]);
  const found = guides.get(key);
  return {
    state: found ? 'ready' : failed === key ? 'failed' : 'loading',
    rows: upcoming(found?.programs || []),
  };
};
