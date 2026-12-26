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
  isInfoSource,
  splitKey,
} from '@/lib/film';
import {
  appendSpecialSourceParam,
  isSpecialSourceContext,
} from '@/lib/special-source.client';
import type { SearchResult } from '@/lib/types';
import {
  type SavedRecord,
  useFavorites,
  usePlayRecords,
} from '@/hooks/useMine';

import { toast } from '@/components/ui';

export interface FilmInfo extends Film {
  cover?: string;
  /** 來源現在有幾集；沒有來源的是資料站寫的集數。不知道就不給 */
  episodes?: number;
  sourceName?: string;
  /** 搜尋時用的片名 */
  query?: string;
  /** 成人影片。收藏要記下來，安全模式開著時才藏得起來 */
  isAdult?: boolean;
  /** 好幾個來源合成一張時，排在最前面的那一個 */
  sample?: Pick<SearchResult, 'source' | 'id' | 'source_name'> &
    Partial<Pick<SearchResult, 'episodes' | 'vod_total'>>;
}

/** 收藏要記在哪個來源底下；沒有地方可以記就是 null */
const favoriteRef = (film: FilmInfo) => {
  const { sample } = film;
  // 特殊來源的片記在資料站底下，會跑到一般收藏裡
  if (isSpecialSourceContext() && !(film.source && film.id)) {
    return sample
      ? {
          source: sample.source,
          id: sample.id,
          name: sample.source_name,
          episodes: sample.episodes?.length || sample.vod_total,
        }
      : null;
  }
  const ref = filmRef(film);
  return ref && { ...ref, name: film.sourceName, episodes: film.episodes };
};

/** 把剛移除的放回去。沒寫成功要說，不然會以為已經放回去了 */
const restore = async (title: string, save: () => Promise<void>) => {
  try {
    await save();
    toast(`已復原《${title}》`);
  } catch {
    toast(`《${title}》沒有復原`, {
      bad: true,
      act: '再試一次',
      onAct: () => void restore(title, save),
    });
  }
};

/**
 * 這部片看到哪裡、有沒有收藏。讀一整份清單，只在面板打開時用，不要每張卡都掛。
 * fixed 是換成正確的片之後要播的那部：看到哪裡認它，收藏還是認原本那張卡
 */
export const useFilmMine = (film: FilmInfo, fixed: Film = film) => {
  const records = usePlayRecords();
  const favorites = useFavorites();
  const record = useMemo(() => findSaved(records, fixed), [records, fixed]);
  const favorite = useMemo(() => findSaved(favorites, film), [favorites, film]);

  const toggleFavorite = async () => {
    try {
      if (favorite) {
        const { key, ...saved } = favorite;
        const { source, id } = splitKey(key);
        await deleteFavorite(source, id);
        toast(`已取消收藏《${film.title}》`, {
          act: '復原',
          onAct: () =>
            void restore(film.title, () =>
              saveFavorite(source, id, saved as Favorite, { restore: true })
            ),
        });
        return;
      }
      const ref = favoriteRef(film);
      if (!ref) return;
      const movie = film.type === 'movie';
      await saveFavorite(ref.source, ref.id, {
        title: film.title,
        source_name: ref.name || INFO_SOURCES[ref.source] || ref.source,
        year: film.year || '',
        cover: film.cover || '',
        // 0 是還不知道。定時檢查拿這個數字比，寫錯會把原本就有的集數當成新的
        total_episodes:
          movie && isInfoSource(ref.source)
            ? 1
            : ref.episodes || (movie ? 1 : 0),
        save_time: Date.now(),
        search_title: film.query || film.title,
        is_adult: film.isAdult || undefined,
      });
      toast(`已收藏《${film.title}》`, {
        act: '看收藏',
        href: appendSpecialSourceParam('/mine?tab=fav'),
      });
    } catch {
      toast('沒有存到，請再按一次', { bad: true });
    }
  };

  return {
    record,
    /** 讀到之前是 undefined */
    favorited: favorites ? !!favorite : undefined,
    canFavorite: !!(favorite || favoriteRef(film)),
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
    onAct: () =>
      void restore(record.title, () =>
        savePlayRecord(source, id, record, { restore: true })
      ),
  });
};
