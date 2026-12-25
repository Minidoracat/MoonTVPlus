import { useCallback, useEffect, useState } from 'react';

import { type Film, dayText } from '@/lib/film';
import type { TMDBVideoItem } from '@/lib/tmdb.client';

const TYPES: Record<string, string> = {
  Trailer: '預告',
  Teaser: '前導預告',
  Clip: '片段',
  Featurette: '花絮',
  'Behind the Scenes': '拍攝現場',
  Bloopers: 'NG 片段',
  'Opening Credits': '片頭',
};

/** 官方的先、正式預告先、新的先 */
export const sortTrailers = (videos: TMDBVideoItem[]) =>
  [...videos].sort(
    (a, b) =>
      Number(!!b.official) - Number(!!a.official) ||
      Number(b.type === 'Trailer') - Number(a.type === 'Trailer') ||
      (b.published_at || '').localeCompare(a.published_at || '')
  );

export const trailerSub = (video: TMDBVideoItem) =>
  [
    video.official && '官方',
    TYPES[video.type] ?? video.type,
    dayText(video.published_at),
  ]
    .filter(Boolean)
    .join('　');

export const trailerThumb = (video: TMDBVideoItem) =>
  `https://i.ytimg.com/vi/${video.key}/mqdefault.jpg`;

export const trailerHref = (video: TMDBVideoItem) =>
  `https://www.youtube.com/watch?v=${video.key}`;

/** 這部片的預告片。videos 是 null 表示還在找 */
export const useTrailers = (film: Film | null) => {
  const [videos, setVideos] = useState<TMDBVideoItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const params = new URLSearchParams();
  if (film?.tmdbId) params.set('id', String(film.tmdbId));
  if (film?.type) params.set('type', film.type);
  if (film?.title) params.set('title', film.title);
  if (film?.year) params.set('year', film.year);
  const query = film ? params.toString() : '';

  useEffect(() => {
    if (!query) return undefined;
    let stopped = false;
    setVideos(null);
    setFailed(false);
    fetch(`/api/tmdb/videos?${query}`)
      .then(async (response) => {
        // 404 是資料站沒有這部片，不是壞掉
        if (!response.ok && response.status !== 404) throw new Error();
        const data = await response.json();
        if (!stopped) setVideos(sortTrailers(data.videos || []));
      })
      .catch(() => {
        if (stopped) return;
        setVideos([]);
        setFailed(true);
      });
    return () => {
      stopped = true;
    };
  }, [query, round]);

  const retry = useCallback(() => setRound((count) => count + 1), []);
  return { videos, failed, retry };
};
