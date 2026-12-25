import { useEffect, useState } from 'react';

import {
  type CacheUpdateEvent,
  type Favorite,
  type PlayRecord,
  getAllFavorites,
  getAllPlayRecords,
  getCachedPlayRecordsSnapshot,
  subscribeToDataUpdates,
} from '@/lib/db.client';

type Keyed<T> = T & { key: string };
export type SavedRecord = Keyed<PlayRecord>;
export type SavedFavorite = Keyed<Favorite>;

/** 新的在前；讀到之前是 null */
const useSaved = <T extends { save_time: number }>(
  event: CacheUpdateEvent,
  load: () => Promise<Record<string, T>>,
  cached?: () => Record<string, T>
) => {
  const [items, setItems] = useState<Keyed<T>[] | null>(null);
  useEffect(() => {
    const show = (all: Record<string, T>) =>
      setItems(
        Object.entries(all)
          .map(([key, item]) => ({ ...item, key }))
          .sort((a, b) => b.save_time - a.save_time)
      );
    const snapshot = cached?.() ?? {};
    if (Object.keys(snapshot).length) show(snapshot);
    void load().then(show);
    return subscribeToDataUpdates(event, show);
  }, [event, load, cached]);
  return items;
};

/** 看過的片。每一頁寫的進度都從這裡來，刪掉一筆大家一起更新 */
export const usePlayRecords = () =>
  useSaved<PlayRecord>(
    'playRecordsUpdated',
    getAllPlayRecords,
    getCachedPlayRecordsSnapshot
  );

export const useFavorites = () =>
  useSaved<Favorite>('favoritesUpdated', getAllFavorites);
