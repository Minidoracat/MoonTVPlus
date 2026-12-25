import { useMemo, useSyncExternalStore } from 'react';

import { type Film, filmRef } from '@/lib/film';
import type { FilmInfo } from '@/hooks/useFilmMine';

/** 使用者自己換成正確的那部片，只存在這台裝置 */
export interface TitleFix {
  tmdbId?: number;
  doubanId?: number | string;
  title?: string;
  posterPath?: string | null;
  releaseDate?: string;
  overview?: string;
  voteAverage?: number;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  seasonName?: string;
}

const CHANGED = 'titleFixUpdated';
/** 最早只有小雅能改，播放頁也讀這個鍵，所以名字不換 */
const PREFIX = 'xiaoya_correction_';

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
};

/** 這部片的代號：來源_編號。什麼編號都沒有就用片名，加上類型和年份才不會連同名的一起改 */
export const fixKey = (film: Film) => {
  const { title, type, year } = film;
  const ref = filmRef(film);
  return ref
    ? `${ref.source}_${ref.id}`
    : ['title', title, type, year].filter(Boolean).join('_');
};

/** 還沒有來源、播放時要照片名去找的片 */
export const isByTitle = ({ source, sample }: FilmInfo) => !source && !sample;

/** 照片名去找的片，換過之後要播、要認紀錄的是換過的那部。有來源的還是原本那個檔案，不給 */
export const fixedFilm = (
  film: FilmInfo,
  fix: TitleFix | null
): Film | undefined =>
  fix && isByTitle(film)
    ? {
        title: fix.title || film.title,
        year: fix.releaseDate?.slice(0, 4) || film.year,
        type: fix.mediaType || film.type,
        season: fix.seasonNumber,
      }
    : undefined;

export const saveTitleFix = (videoKey: string, fix: TitleFix | null) => {
  if (fix) {
    localStorage.setItem(
      PREFIX + videoKey,
      JSON.stringify({ ...fix, correctedAt: Date.now() })
    );
  } else {
    localStorage.removeItem(PREFIX + videoKey);
  }
  window.dispatchEvent(new Event(CHANGED));
};

export const useTitleFix = (videoKey: string) => {
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(PREFIX + videoKey),
    () => null
  );
  return useMemo(() => {
    try {
      return saved ? (JSON.parse(saved) as TitleFix) : null;
    } catch {
      // 存壞的當成沒改過
      return null;
    }
  }, [saved]);
};
