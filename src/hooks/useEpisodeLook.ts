import { useEffect, useMemo, useState } from 'react';

import {
  generateStorageKey,
  getCachedPlayRecordsSnapshot,
} from '@/lib/db.client';
import { loadAllLocalEpisodeProgressRecords } from '@/lib/episode-progress';
import { isNetdiskSource } from '@/lib/netdisk/source';
import { type Watched, watchedState } from '@/lib/play-panel';

import type { EpisodeView } from '@/components/EpisodeFilterSettings';

const readView = (): EpisodeView =>
  typeof window === 'undefined'
    ? { mode: 'list', rawNames: false }
    : {
        mode:
          localStorage.getItem('episodeViewMode') === 'grid' ? 'grid' : 'list',
        rawNames: localStorage.getItem('episodeShowRawNames') === 'true',
      };

/** 選集要怎麼排、哪些看過了。播放頁右邊和全螢幕裡的選集共用同一份 */
export function useEpisodeLook({
  source = '',
  id = '',
  contentKey = '',
  total,
  current,
  titles,
  names,
}: {
  source?: string;
  id?: string;
  /** 每集進度存在哪個鍵底下 */
  contentKey?: string;
  total: number;
  current: number;
  titles: string[];
  names?: (string | undefined)[];
}) {
  const [view, setView] = useState(readView);
  const [watched, setWatched] = useState<Map<number, Watched>>(new Map());

  useEffect(() => {
    const seen = new Map<number, Watched>();
    if (source && id && contentKey) {
      const record =
        getCachedPlayRecordsSnapshot()[generateStorageKey(source, id)];
      const last =
        record?.index > 0 && watchedState(record.play_time, record.total_time);
      if (last) seen.set(record.index, last);

      for (const [index, { playTime, totalTime }] of Object.entries(
        loadAllLocalEpisodeProgressRecords(contentKey)
      )) {
        const episode = Number(index) + 1;
        const state = watchedState(playTime, totalTime);
        if (state && episode <= total) seen.set(episode, state);
      }
    }
    setWatched(seen);
  }, [source, id, contentKey, total, current]);

  // 找得到集名才排成清單，不然只有數字
  const hasNames = useMemo(
    () => !!names?.some((name) => name?.trim()),
    [names]
  );
  const isNetdisk = isNetdiskSource(source);
  const rawNames = isNetdisk && view.rawNames && titles.length > 0;

  return {
    watched,
    view,
    saveView: (next: EpisodeView) => {
      setView(next);
      localStorage.setItem('episodeViewMode', next.mode);
      localStorage.setItem('episodeShowRawNames', String(next.rawNames));
    },
    hasNames,
    isNetdisk,
    rawNames,
    list: rawNames || (hasNames && view.mode === 'list'),
  };
}
