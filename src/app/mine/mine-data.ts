import { useSyncExternalStore } from 'react';

import {
  deleteFavorites,
  deletePlayRecords,
  saveFavorite,
  savePlayRecord,
} from '@/lib/db.client';
import { splitKey } from '@/lib/film';
import type { Notification } from '@/lib/types';
import type { SavedFavorite, SavedRecord } from '@/hooks/useMine';

import { toast } from '@/components/ui';

/** 接著看分三段，沒有東西的那段不出現 */
export const groupRecords = (records: SavedRecord[], now = Date.now()) => {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const groups: Record<string, SavedRecord[]> = {
    有新集數: [],
    今天看的: [],
    更早以前: [],
  };
  records.forEach((record) => {
    let title = '更早以前';
    if (record.new_episodes) title = '有新集數';
    else if (record.save_time >= today) title = '今天看的';
    groups[title].push(record);
  });
  return Object.entries(groups).filter(([, items]) => items.length > 0);
};

export type FavoriteKind = 'tv' | 'movie' | 'live';

export const favoriteKind = (favorite: SavedFavorite): FavoriteKind => {
  if (favorite.origin === 'live') return 'live';
  return favorite.total_episodes === 1 ? 'movie' : 'tv';
};

/** 還沒看的更新通知裡，每部收藏多了幾集。同一部更新過好幾次就加在一起 */
export const addedEpisodes = (notifications: Notification[]) => {
  const range = new Map<string, [number, number]>();
  notifications.forEach(({ type, read, metadata }) => {
    if (type !== 'favorite_update' || read || !metadata) return;
    const key = `${metadata.source}+${metadata.id}`;
    const [from, to] = range.get(key) ?? [Infinity, 0];
    range.set(key, [
      Math.min(from, metadata.old_episodes),
      Math.max(to, metadata.new_episodes),
    ]);
  });
  return Object.fromEntries(
    Array.from(range, ([key, [from, to]]) => [key, to - from])
  );
};

// 有幾次復原還沒寫完。放在模組裡：復原到一半換頁再回來，還是知道
let restoring = 0;
const watchers = new Set<() => void>();
const keepPage = (event: BeforeUnloadEvent) => event.preventDefault();
const setRestoring = (count: number) => {
  restoring = count;
  if (count) window.addEventListener('beforeunload', keepPage);
  else window.removeEventListener('beforeunload', keepPage);
  watchers.forEach((notify) => notify());
};

/** 正在把移除的放回去。這時候不能再移除，免得同一筆一邊寫一邊刪 */
export const useRestoring = () =>
  useSyncExternalStore(
    (notify) => {
      watchers.add(notify);
      return () => void watchers.delete(notify);
    },
    () => restoring > 0,
    () => false
  );

const remove = async <T extends object>(
  items: (T & { key: string })[],
  del: (keys: string[]) => Promise<void>,
  save: (
    source: string,
    id: string,
    item: T,
    options: { restore: true }
  ) => Promise<void>,
  done: string,
  unit: string
) => {
  if (restoring) {
    toast('正在復原，好了再移除');
    return;
  }
  const restore = async (left: typeof items) => {
    const failed: typeof items = [];
    // 資料存在瀏覽器裡的站，每寫一筆都是整份讀出來再存回去，一起寫會互相蓋掉
    const size = window.RUNTIME_CONFIG?.STORAGE_TYPE === 'localstorage' ? 1 : 5;
    setRestoring(restoring + 1);
    toast('正在復原');
    for (let start = 0; start < left.length; start += size) {
      await Promise.all(
        left.slice(start, start + size).map(async (saved) => {
          const { key, ...item } = saved;
          const { source, id } = splitKey(key);
          try {
            await save(source, id, item as unknown as T, { restore: true });
          } catch {
            failed.push(saved);
          }
        })
      );
    }
    setRestoring(restoring - 1);
    if (failed.length) {
      toast(`還有 ${failed.length} ${unit}沒有復原`, {
        bad: true,
        act: '再試一次',
        onAct: () => void restore(failed),
      });
    } else {
      toast(`已復原 ${items.length} ${unit}`);
    }
  };
  try {
    await del(items.map((item) => item.key));
  } catch {
    // 資料層已經跳出提示，清單也會照伺服器上的重新整理
    return;
  }
  toast(`${done} ${items.length} ${unit}`, {
    act: '復原',
    onAct: () => void restore(items),
  });
};

/** 移除紀錄，留一個「復原」。看到的時間一起存回去，順序不會變 */
export const removeRecords = (items: SavedRecord[]) =>
  remove(items, deletePlayRecords, savePlayRecord, '已移除', '筆');

export const removeFavorites = (items: SavedFavorite[]) =>
  remove(
    items,
    deleteFavorites,
    saveFavorite,
    '已取消收藏',
    items.every((item) => item.origin === 'live') ? '個' : '部'
  );
