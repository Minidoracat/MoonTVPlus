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
  cached?: () => Record<string, T>,
  /** 每隔幾毫秒再讀一次，給別台裝置會改的 */
  every?: number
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
    // 有變的話 load 會發 event；看不到這一頁時不用讀
    const again = () => void (document.visibilityState === 'visible' && load());
    const timer = every && window.setInterval(again, every);
    if (every) document.addEventListener('visibilitychange', again);
    const stop = subscribeToDataUpdates(event, show);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
      stop();
    };
  }, [event, load, cached, every]);
  return items;
};

/** 看過的片。每一頁寫的進度都從這裡來，刪掉一筆大家一起更新 */
export const usePlayRecords = () =>
  useSaved<PlayRecord>(
    'playRecordsUpdated',
    getAllPlayRecords,
    getCachedPlayRecordsSnapshot,
    15_000 // 電視也是每 15 秒寫一次，加起來 30 秒內看得到
  );

export const useFavorites = () =>
  useSaved<Favorite>('favoritesUpdated', getAllFavorites);
