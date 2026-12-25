'use client';

import clsx from 'clsx';
import { Play, RotateCw, Volume2, VolumeX } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { getDoubanDetail } from '@/lib/douban.client';
import { goPlay, playHref } from '@/lib/play-link';
import { type TMDBItem, getGenreNames } from '@/lib/tmdb.client';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import LazyPanelFallback from '@/components/LazyPanelFallback';
import { Act, Btn, Note, Pic, Rail, Rate, Sec } from '@/components/ui';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'), {
  loading: LazyPanelFallback,
});

interface TodayItem extends TMDBItem {
  /** 騰訊來源給的分類 */
  tags?: string[];
  /** 豆瓣來源給的分類 */
  genres?: string[];
}

interface Today {
  /** 後台選的片單來源：TMDB、TX、Douban */
  source: string;
  items: TodayItem[];
  /** 拿不到片單時，再拿一次 */
  retry?: () => void;
}

const DAY = 24 * 60 * 60 * 1000;
const cacheKey = (source: string) => `banner_trending_cache_${source}`;

/** 今天推薦的片單。先畫上次存的，過了一天再更新；拿到之前是 null */
export const useToday = (enabled: boolean) => {
  const [today, setToday] = useState<Today | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let saved: (Today & { time: number }) | undefined;
    for (const source of ['TMDB', 'TX', 'Douban']) {
      try {
        const cached = JSON.parse(
          localStorage.getItem(cacheKey(source)) || 'null'
        );
        if (cached?.data?.length && cached.timestamp > (saved?.time ?? 0)) {
          saved = { source, items: cached.data, time: cached.timestamp };
        }
      } catch {
        // 存壞的當成沒存過
      }
    }
    if (saved) setToday(saved);
    if (saved && Date.now() - saved.time < DAY) return;
    const update = async () => {
      const {
        code,
        list,
        source = 'TMDB',
      } = await (await fetch('/api/tmdb/trending')).json();
      if (code !== 200 || !list?.length) throw new Error('沒有推薦片單');
      setToday({ source, items: list });
      localStorage.setItem(
        cacheKey(source),
        JSON.stringify({ data: list, timestamp: Date.now() })
      );
    };
    const retry = () => {
      setToday(null);
      setRound(round + 1);
    };
    update().catch(() =>
      setToday((current) => current ?? { source: '', items: [], retry })
    );
  }, [enabled, round]);
  return today;
};

/** 每部片的預告片。設定裡打開「自動播預告片」才去拿 */
const useTrailers = ({ source, items }: Today) => {
  const [trailers, setTrailers] = useState<Record<number, string>>({});
  useEffect(() => {
    if (localStorage.getItem('enableTrailers') !== 'true') return undefined;
    let alive = true;
    const add = (id: number, url?: string) => {
      if (alive && url) setTrailers((all) => ({ ...all, [id]: url }));
    };
    if (source === 'Douban') {
      items.forEach(({ id }) => {
        getDoubanDetail(String(id), { suppressGlobalError: true }).then(
          ({ trailers: found }) => add(id, found?.[0]?.video_url),
          () => undefined
        );
      });
    } else if (source === 'TMDB') {
      // 連得到 YouTube 才放，連不到的地方會是一塊黑
      const probe = new Image();
      probe.onload = () =>
        items.forEach(({ id, video_key: key }) => {
          if (!key) return;
          add(
            id,
            `https://www.youtube.com/embed/${key}?autoplay=1&mute=1&controls=0&loop=1&playlist=${key}&modestbranding=1&rel=0&disablekb=1&fs=0&iv_load_policy=3`
          );
        });
      probe.src = `https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg?t=${Date.now()}`;
    }
    return () => {
      alive = false;
    };
  }, [source, items]);
  return trailers;
};

const genres = (item: TodayItem) => {
  const names = [item.tags, item.genres, getGenreNames(item.genre_ids)];
  return (names.find((list) => list?.length) ?? []).slice(0, 2).join('、');
};

const still = (item: TodayItem, size: string) =>
  getTMDBImageUrl(item.backdrop_path || item.poster_path, size);

const score = (item: TodayItem) =>
  item.vote_average > 0 && <Rate value={item.vote_average.toFixed(1)} />;

/** 圖片大小：設定裡選的「標準、大一點、最大」 */
const SIZE: Record<string, { className: string; image: string }> = {
  '1': { className: '', image: 'w780' },
  '1.5': { className: 'ui-wd-2', image: 'w1280' },
  '2': { className: 'ui-wd-1', image: 'w1280' },
};

function TodayRail({
  today,
  onOpen,
}: {
  today: Today;
  onOpen: (item: TodayItem) => void;
}) {
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const trailers = useTrailers(today);
  const [playing, setPlaying] = useState(-1);
  const [muted, setMuted] = useState(true);
  const [size, setSize] = useState(SIZE['1']);

  useEffect(() => {
    const read = () =>
      setSize(
        SIZE[localStorage.getItem('homeBannerHeightScale') || '1'] ?? SIZE['1']
      );
    read();
    window.addEventListener('homeModulesUpdated', read);
    return () => window.removeEventListener('homeModulesUpdated', read);
  }, []);

  // 一次只播一部：最前面、整張看得到的那張
  const ready = Object.keys(trailers).length > 0;
  useEffect(() => {
    if (!ready) return undefined;
    const seen = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) =>
          entry.isIntersecting
            ? seen.add(entry.target)
            : seen.delete(entry.target)
        );
        setPlaying(cards.current.findIndex((card) => card && seen.has(card)));
        setMuted(true);
      },
      { threshold: 0.95 }
    );
    cards.current.forEach((card) => card && observer.observe(card));
    return () => observer.disconnect();
  }, [ready]);

  return (
    <Rail>
      {today.items.map((item, index) => {
        const trailer = playing === index ? trailers[item.id] : undefined;
        const youtube = trailer?.startsWith('https://www.youtube.com/');
        const year = item.release_date?.slice(0, 4);
        return (
          <div
            key={item.id}
            ref={(card) => {
              cards.current[index] = card;
            }}
            className={clsx('ui-wd', size.className)}
          >
            <Act className='ui-wd-a' onClick={() => onOpen(item)}>
              <Pic src={still(item, size.image)} kind='b'>
                {trailer &&
                  (youtube ? (
                    <iframe
                      className='ui-wd-v'
                      src={trailer}
                      title={`${item.title}的預告片`}
                      allow='autoplay; encrypted-media'
                      tabIndex={-1}
                    />
                  ) : (
                    <video
                      className='ui-wd-v'
                      // 豆瓣的影片不讓別的網站直接播，由本站轉一手
                      src={
                        trailer.includes('doubanio.com')
                          ? `/api/video-proxy?url=${encodeURIComponent(
                              trailer
                            )}`
                          : trailer
                      }
                      autoPlay
                      loop
                      playsInline
                      muted={muted}
                    />
                  ))}
              </Pic>
              <b>{item.title}</b>
              <small className='ui-num'>
                {score(item)}
                {year && <span>{year}</span>}
                <span>{genres(item)}</span>
              </small>
              {item.overview && <p>{item.overview}</p>}
            </Act>
            {trailer && !youtube && (
              <Btn
                sm
                className='ui-wd-m'
                icon={muted ? VolumeX : Volume2}
                onClick={() => setMuted(!muted)}
              >
                {muted ? '開聲音' : '關聲音'}
              </Btn>
            )}
          </div>
        );
      })}
    </Rail>
  );
}

/** 今天推薦。hero：還沒看過東西的人，放在最上面代替「接著看」 */
export function TodayPicks({ today, hero }: { today: Today; hero?: boolean }) {
  const router = useRouter();
  const [opened, setOpened] = useState<TodayItem | null>(null);
  const play = ({ title }: TodayItem) => goPlay(router, playHref({ title }));
  const [first, ...rest] = today.items;
  if (!first) {
    return hero ? (
      <Sec title='今天推薦'>
        <Note
          kind='warn'
          title='現在拿不到今天的推薦'
          acts={
            <Btn sm icon={RotateCw} onClick={today.retry}>
              再試一次
            </Btn>
          }
        />
      </Sec>
    ) : null;
  }

  return (
    <Sec title='今天推薦'>
      {hero ? (
        <div className='ui-hero'>
          <div className='ui-hero-c'>
            <Act aria-label={first.title} onClick={() => setOpened(first)}>
              <Pic src={still(first, 'w1280')} kind='b' eager />
            </Act>
            <div className='ui-hero-t'>
              <Act onClick={() => setOpened(first)}>
                <h3>{first.title}</h3>
                <p className='ui-dim line-clamp-2'>{first.overview}</p>
              </Act>
              <Btn
                kind='p'
                icon={Play}
                className='ui-fi'
                onClick={() => play(first)}
              >
                播放
              </Btn>
            </div>
          </div>
          <Rail className='ui-hero-more ui-hero-first'>
            {rest.map((item) => (
              <Act
                key={item.id}
                className='ui-rc'
                onClick={() => setOpened(item)}
              >
                <Pic src={still(item, 'w780')} kind='b' />
                <span className='ui-tx'>
                  <b>{item.title}</b>
                  <small className='ui-num'>
                    {score(item)}
                    <span>{genres(item)}</span>
                  </small>
                </span>
              </Act>
            ))}
          </Rail>
        </div>
      ) : (
        <TodayRail today={today} onOpen={setOpened} />
      )}
      {opened && (
        <LazyPanelBoundary>
          <DetailPanel
            isOpen
            onClose={() => setOpened(null)}
            title={opened.title}
            poster={getTMDBImageUrl(opened.poster_path || null)}
            doubanId={today.source === 'Douban' ? opened.id : undefined}
            tmdbId={today.source === 'TMDB' ? opened.id : undefined}
            type={opened.media_type}
            onPlay={() => play(opened)}
          />
        </LazyPanelBoundary>
      )}
    </Sec>
  );
}
