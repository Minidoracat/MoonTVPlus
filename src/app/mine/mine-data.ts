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

const remove = async <T extends object>(
  items: (T & { key: string })[],
  del: (keys: string[]) => Promise<void>,
  save: (source: string, id: string, item: T) => Promise<void>,
  text: string
) => {
  const restore = async (left: typeof items) => {
    for (let index = 0; index < left.length; index++) {
      const { key, ...item } = left[index];
      const { source, id } = splitKey(key);
      try {
        await save(source, id, item as unknown as T);
      } catch {
        const rest = left.slice(index);
        toast(`還有 ${rest.length} 個沒有復原`, {
          bad: true,
          act: '再試一次',
          onAct: () => void restore(rest),
        });
        return;
      }
    }
  };
  try {
    await del(items.map((item) => item.key));
  } catch {
    // 資料層已經跳出提示，清單也會照伺服器上的重新整理
    return;
  }
  toast(text, { act: '復原', onAct: () => void restore(items) });
};

/** 移除紀錄，留一個「復原」。看到的時間一起存回去，順序不會變 */
export const removeRecords = (items: SavedRecord[]) =>
  remove(items, deletePlayRecords, savePlayRecord, `已移除 ${items.length} 筆`);

export const removeFavorites = (items: SavedFavorite[]) =>
  remove(
    items,
    deleteFavorites,
    saveFavorite,
    `已取消收藏 ${items.length} ${
      items.every((item) => item.origin === 'live') ? '個' : '部'
    }`
  );
