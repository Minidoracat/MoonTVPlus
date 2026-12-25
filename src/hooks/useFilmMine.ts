import { useMemo } from 'react';

import {
  type Favorite,
  deleteFavorite,
  deletePlayRecord,
  saveFavorite,
  savePlayRecord,
} from '@/lib/db.client';
import {
  type Film,
  filmRef,
  findSaved,
  INFO_SOURCES,
  splitKey,
} from '@/lib/film';
import {
  type SavedRecord,
  useFavorites,
  usePlayRecords,
} from '@/hooks/useMine';

import { toast } from '@/components/ui';

export interface FilmInfo extends Film {
  cover?: string;
  /** 全部幾集；不知道就不給 */
  episodes?: number;
  sourceName?: string;
  /** 搜尋時用的片名 */
  query?: string;
}

/** 這部片看到哪裡、有沒有收藏。讀一整份清單，只在面板打開時用，不要每張卡都掛 */
export const useFilmMine = (film: FilmInfo) => {
  const records = usePlayRecords();
  const favorites = useFavorites();
  const record = useMemo(() => findSaved(records, film), [records, film]);
  const favorite = useMemo(() => findSaved(favorites, film), [favorites, film]);

  const toggleFavorite = async () => {
    try {
      if (favorite) {
        const { key, ...saved } = favorite;
        const { source, id } = splitKey(key);
        await deleteFavorite(source, id);
        toast(`已取消收藏《${film.title}》`, {
          act: '復原',
          onAct: () => void saveFavorite(source, id, saved as Favorite),
        });
        return;
      }
      const ref = filmRef(film);
      if (!ref) return;
      await saveFavorite(ref.source, ref.id, {
        title: film.title,
        source_name: film.sourceName || INFO_SOURCES[ref.source] || ref.source,
        year: film.year || '',
        cover: film.cover || '',
        // 0 是還不知道有幾集
        total_episodes: film.type === 'movie' ? 1 : film.episodes ?? 0,
        save_time: Date.now(),
        search_title: film.query || film.title,
      });
      toast(`已收藏《${film.title}》`, {
        act: '看收藏',
        href: '/mine?tab=fav',
      });
    } catch {
      toast('沒有存到，請再按一次', { bad: true });
    }
  };

  return {
    record,
    /** 讀到之前是 undefined */
    favorited: favorites ? !!favorite : undefined,
    canFavorite: !!(favorite || filmRef(film)),
    toggleFavorite,
  };
};

export const removeRecord = async (
  { key, ...record }: SavedRecord,
  onRemoved?: () => void
) => {
  const { source, id } = splitKey(key);
  try {
    await deletePlayRecord(source, id);
  } catch {
    toast('沒有移除，請再按一次', { bad: true });
    return;
  }
  onRemoved?.();
  toast(`已移除《${record.title}》`, {
    act: '復原',
    onAct: () => void savePlayRecord(source, id, record),
  });
};
