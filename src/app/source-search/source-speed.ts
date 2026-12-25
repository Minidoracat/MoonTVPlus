'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { type CategoryNode, pickDefaultSelection } from '@/lib/category-tree';
import { appendSpecialSourceParam } from '@/lib/special-source.client';
import type { SearchResult } from '@/lib/types';

import { probeTVSource } from '@/components/tv/player/probe';

export interface Site {
  key: string;
  name: string;
}

/**
 * down：測過，片子載不下來；closed：逛的時候清單打不開；
 * unknown：測過，但拿不到片或這個裝置測不出來
 */
export type Speed = 'fast' | 'fair' | 'slow' | 'down' | 'closed' | 'unknown';

type Speeds = Partial<Record<string, Speed>>;

interface SpeedLog {
  /** 上次按「測試速度」的時間；0 是沒測過 */
  at: number;
  speeds: Speeds;
}

export interface SourceSpeeds extends SpeedLog {
  /** 還沒測完的來源 */
  testing: string[];
  /** 逛的時候打不開也算一次結果；後來打開了就拿掉 */
  mark: (source: string, opened: boolean) => void;
  test: (sources: string[]) => Promise<void>;
}

const STORAGE_KEY = 'sourceSpeeds';
/** 一起測太多個會互相搶頻寬，數字就不準 */
const AT_ONCE = 3;
const MAX_CATEGORIES = 8;
const MAX_VIDEOS = 3;
const DAY = 24 * 60 * 60 * 1000;

/** 每秒 1 MB 看 1080p 很夠，300 KB 看 720p 剛好 */
export const gradeProbe = (
  probe:
    | { status: 'ok'; result: { loadSpeed: string } }
    | { status: 'unsupported' | 'fail'; reason: string }
): Speed => {
  if (probe.status !== 'ok') {
    if (probe.status === 'unsupported') return 'unknown';
    return probe.reason.includes('超时') ? 'slow' : 'down';
  }
  const match = /^([\d.]+)\s*([KM])B\/s$/.exec(probe.result.loadSpeed);
  // 播得動但量不到數字（直接給檔案網址的來源）
  if (!match) return 'fair';
  const speed = Number(match[1]) * (match[2] === 'M' ? 1024 : 1);
  if (speed >= 1024) return 'fast';
  return speed >= 300 ? 'fair' : 'slow';
};

const RANK: Speed[] = ['fast', 'fair', 'unknown', 'slow'];

/** 目前的來源連不上時建議換去哪一個：最快的優先，連不上的不建議 */
export const bestOther = (
  sites: Site[],
  current: string,
  speeds: Speeds
): Site | undefined => {
  const rank = ({ key }: Site) => RANK.indexOf(speeds[key] ?? 'unknown');
  return sites
    .filter((site) => site.key !== current && rank(site) >= 0)
    .sort((a, b) => rank(a) - rank(b))[0];
};

/** 「今天 19:20」 */
export const testedAt = (at: number, now = Date.now()) => {
  const days = Math.round(
    (new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) /
      DAY
  );
  const date = new Date(at);
  const day =
    ['今天', '昨天'][days] ?? `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  const time = date.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `${day} ${time}`;
};

const load = async (path: string) => {
  const response = await fetch(appendSpecialSourceParam(path));
  if (!response.ok) throw new Error('來源沒有回應');
  return response.json();
};

/** 這個來源的第一頁片。很多來源的大分類是空的，往下找到有片的那一類為止 */
export const firstVideos = async (source: string): Promise<SearchResult[]> => {
  const { categories = [] }: { categories?: CategoryNode[] } = await load(
    `/api/source-search/categories?${new URLSearchParams({ source })}`
  );
  const ids = [
    pickDefaultSelection(categories).category,
    ...categories.map(({ id }) => id),
  ].filter(Boolean);
  for (const categoryId of Array.from(new Set(ids)).slice(0, MAX_CATEGORIES)) {
    const query = new URLSearchParams({ source, categoryId });
    const { results } = await load(`/api/source-search/videos?${query}`);
    if (results?.length) return results;
  }
  return [];
};

/** 拿來源的片實際載一小段看多快。剛上架的片常常還不能播，換一部再試 */
const measure = async (source: string): Promise<Speed> => {
  let speed: Speed = 'unknown';
  try {
    const videos = await firstVideos(source);
    for (let video of videos.slice(0, MAX_VIDEOS)) {
      if (!video.episodes.length) {
        // TVBox 來源的列表不帶集數，要再問一次
        const { id, title } = video;
        video = await load(
          `/api/source-detail?${new URLSearchParams({ source, id, title })}`
        );
      }
      // 有些來源前面幾條是網頁播放器的網址，挑真的能載的
      const stream = video.episodes?.find((url) => url.includes('.m3u8'));
      if (stream) video = { ...video, episodes: [stream] };
      const probe = await probeTVSource(video);
      speed = gradeProbe(probe);
      if (probe.status === 'ok') break;
      // 測速程式連不到影片時會說「不支援」；網址明明是影片，就是連不上
      if (stream && speed === 'unknown') speed = 'down';
    }
  } catch {
    return 'down';
  }
  return speed;
};

const readLog = (): SpeedLog => {
  try {
    const log = JSON.parse(localStorage.getItem(STORAGE_KEY) || '');
    if (log?.speeds) return log;
  } catch {
    // 沒測過，或存的東西壞了：當作沒測過
  }
  return { at: 0, speeds: {} };
};

/** 每個來源快不快。結果記在這台裝置上，「按來源逛片」和「短劇」共用 */
export const useSourceSpeeds = (): SourceSpeeds => {
  const [log, setLog] = useState<SpeedLog>({ at: 0, speeds: {} });
  const [testing, setTesting] = useState<string[]>([]);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    setLog(readLog());
    return () => {
      mounted.current = false;
    };
  }, []);

  const save = useCallback((next: SpeedLog) => {
    setLog(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 存不進去只是下次要重測
    }
  }, []);

  const mark = useCallback(
    (source: string, opened: boolean) => {
      const { at, speeds } = readLog();
      const closed = speeds[source] === 'closed';
      if (opened ? !closed : closed || speeds[source] === 'down') return;
      save({
        at,
        speeds: { ...speeds, [source]: opened ? undefined : 'closed' },
      });
    },
    [save]
  );

  const test = async (sources: string[]) => {
    setTesting(sources);
    const queue = [...sources];
    const work = async () => {
      let source = queue.shift();
      while (source && mounted.current) {
        const done = source;
        const speed = await measure(done);
        // 離開頁面就不用再測了
        if (!mounted.current) return;
        save({
          at: Date.now(),
          speeds: { ...readLog().speeds, [done]: speed },
        });
        setTesting((all) => all.filter((key) => key !== done));
        source = queue.shift();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  };

  return { ...log, testing, mark, test };
};
