'use client';

import { useEffect, useState } from 'react';

import { getDoubanCategories } from '@/lib/douban.client';
import type { DoubanItem } from '@/lib/types';

import { Rail, Sec, Skel } from '@/components/ui';
import VideoCard from '@/components/VideoCard';

/** 這一頁還沒有東西可以看時，先給一排別的。讀不到就不放，全站已經會跳提示 */
export default function HotMovies() {
  const [movies, setMovies] = useState<DoubanItem[]>();
  useEffect(() => {
    getDoubanCategories({ kind: 'movie', category: '热门', type: '全部' })
      .then(({ list }) => setMovies(list ?? []))
      .catch(() => setMovies([]));
  }, []);
  if (movies?.length === 0) return null;

  return (
    <Sec title='先看看熱門電影' more='/douban?type=movie'>
      {movies ? (
        <Rail>
          {movies.map(({ id, title, poster, year, rate }) => (
            <VideoCard
              key={id}
              id={id}
              title={title}
              poster={poster}
              year={year}
              rate={rate}
              type='movie'
              from='douban'
              douban_id={id ? parseInt(id) : undefined}
            />
          ))}
        </Rail>
      ) : (
        <Skel rail count={8} />
      )}
    </Sec>
  );
}
