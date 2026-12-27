/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { RotateCw, SlidersHorizontal } from 'lucide-react';
import {
  type ReactNode,
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from 'react';

import {
  type BangumiCalendarData,
  BANGUMI_DAYS,
  bangumiToday,
  GetBangumiCalendarData,
} from '@/lib/bangumi.client';
import { getDoubanCategories } from '@/lib/douban.client';
import type { TMDBItem } from '@/lib/tmdb.client';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import type { DoubanItem } from '@/lib/types';
import { processImageUrl } from '@/lib/utils';
import { usePlayRecords } from '@/hooks/useMine';
import { useOnTV } from '@/hooks/useOnTV';

import { SafeModeRow } from '@/components/account/SafeModeRow';
import ContinueWatching, { HeroSkel } from '@/components/ContinueWatching';
import FireworksCanvas from '@/components/FireworksCanvas';
import OnTV from '@/components/home/OnTV';
import { TodayPicks, useToday } from '@/components/home/today';
import HttpWarningDialog from '@/components/HttpWarningDialog';
import PageLayout from '@/components/PageLayout';
import { useNav } from '@/components/shell/nav';
import { useSite } from '@/components/SiteProvider';
import { Act, Btn, Note, Rail, Sec, Sheet, Skel } from '@/components/ui';
import VideoCard from '@/components/VideoCard';

const HOUR = 60 * 60 * 1000;

/** 一排片。先畫上次存的，過了一小時再更新 */
function HomeRow<T>({
  title,
  more,
  moreText,
  cache,
  load,
  cards,
  optional,
}: {
  title: string;
  more?: string;
  moreText?: string;
  cache: string;
  load: () => Promise<T[]>;
  cards: (items: T[]) => ReactNode[];
  /** 站上不一定有的：拿到了才出現，不先佔位置 */
  optional?: boolean;
}) {
  const [items, setItems] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);

  const update = useCallback(async () => {
    setFailed(false);
    const fresh = await load().catch(() => []);
    if (!fresh.length) {
      setFailed(true);
      return;
    }
    setItems(fresh);
    try {
      localStorage.setItem(
        cache,
        JSON.stringify({ data: fresh, timestamp: Date.now() })
      );
    } catch {
      // 瀏覽器的空間滿了，下次再重新讀就好
    }
  }, [cache, load]);

  useEffect(() => {
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(cache) || 'null');
    } catch {
      // 存壞的當成沒存過
    }
    if (saved?.data?.length) setItems(saved.data);
    if (!saved?.data?.length || Date.now() - saved.timestamp > HOUR) {
      void update();
    }
  }, [cache, update]);

  const shown = items && cards(items);
  if (shown ? !shown.length : optional) return null;
  let body: ReactNode = <Skel rail count={8} />;
  if (shown) {
    body = <Rail>{shown}</Rail>;
  } else if (failed) {
    body = (
      <Note
        kind='warn'
        title='現在拿不到這一排片單'
        acts={
          <Btn sm icon={RotateCw} onClick={() => void update()}>
            再試一次
          </Btn>
        }
      />
    );
  }
  return (
    <Sec title={title} more={more} moreText={moreText}>
      {body}
    </Sec>
  );
}

const douban =
  (kind: 'movie' | 'tv', category: string, type: string) => async () => {
    const data = await getDoubanCategories({ kind, category, type });
    return data.code === 200 ? data.list : [];
  };

const films = (type: 'movie' | 'tv') => (items: DoubanItem[]) =>
  items.map((item) => (
    <VideoCard
      key={item.id}
      id={item.id}
      poster={item.poster}
      title={item.title}
      year={item.year}
      rate={item.rate}
      type={type}
      from='douban'
      douban_id={item.id ? parseInt(item.id) : undefined}
    />
  ));

const list = (url: string) => async () => {
  const result = await (await fetch(url)).json();
  return result.code === 200 ? result.data ?? [] : [];
};

const loadMovies = douban('movie', '热门', '全部');
const loadSeries = douban('tv', 'tv', 'tv');
const loadShows = douban('tv', 'show', 'show');
const loadDuanju = list('/api/duanju/recommends');
const loadUpcoming = async () =>
  ((await list('/api/tmdb/upcoming')()) as TMDBItem[]).sort((a, b) =>
    (a.release_date || '9999').localeCompare(b.release_date || '9999')
  );

/** 首頁可以開關、換順序的每一排；代號存在使用者的設定裡，不能改 */
const ROWS: Record<string, ReactNode> = {
  hotMovies: (
    <HomeRow
      title='熱門電影'
      more='/douban?type=movie'
      cache='homepage_movies'
      load={loadMovies}
      cards={films('movie')}
    />
  ),
  hotDuanju: (
    <HomeRow
      title='熱播短劇'
      more='/duanju'
      cache='homepage_duanju'
      load={loadDuanju}
      optional
      cards={(items: any[]) =>
        items.map((item) => (
          <VideoCard
            key={item.id + item.source}
            id={item.id}
            source={item.source}
            poster={item.poster}
            title={item.title}
            year={item.year}
            type='tv'
            from='search'
            isDuanju
            source_name={item.source_name}
            episodes={item.episodes?.length}
            douban_id={item.douban_id}
            cmsData={{
              desc: item.desc,
              episodes: item.episodes,
              episodes_titles: item.episodes_titles,
            }}
          />
        ))
      }
    />
  ),
  bangumiCalendar: (
    <HomeRow
      title='今天更新的動漫'
      more='/douban?type=anime&view=week'
      moreText='這週時刻表'
      cache='homepage_bangumi'
      load={GetBangumiCalendarData}
      cards={(week: BangumiCalendarData[]) =>
        (
          week.find(
            ({ weekday }) => weekday.en === BANGUMI_DAYS[bangumiToday()]
          )?.items ?? []
        )
          .filter((item) => item.images)
          .map((item) => (
            <VideoCard
              key={item.id}
              from='douban'
              title={item.name_cn || item.name}
              poster={
                item.images.common ||
                item.images.medium ||
                item.images.small ||
                item.images.grid ||
                item.images.large
              }
              douban_id={item.id}
              rate={item.rating?.score?.toFixed(1) || ''}
              year={item.air_date?.split('-')[0]}
              isBangumi
            />
          ))
      }
    />
  ),
  hotTvShows: (
    <HomeRow
      title='熱門劇集'
      more='/douban?type=tv'
      cache='homepage_tvshows'
      load={loadSeries}
      cards={films('tv')}
    />
  ),
  hotVarietyShows: (
    <HomeRow
      title='熱門綜藝'
      more='/douban?type=show'
      cache='homepage_variety'
      load={loadShows}
      cards={films('tv')}
    />
  ),
  upcomingContent: (
    <HomeRow
      title='即將上映'
      cache='homepage_upcoming'
      load={loadUpcoming}
      optional
      cards={(items: TMDBItem[]) =>
        items.map((item) => (
          <VideoCard
            key={`${item.media_type}-${item.id}`}
            title={item.title}
            poster={processImageUrl(getTMDBImageUrl(item.poster_path))}
            year={item.release_date?.split('-')[0]}
            rate={item.vote_average > 0 ? item.vote_average.toFixed(1) : ''}
            type={item.media_type}
            from='douban'
            tmdb_id={item.id}
            releaseDate={item.release_date}
            isUpcoming
          />
        ))
      }
    />
  ),
};

interface HomeLayout {
  /** 要放哪幾排，照順序 */
  rows: string[];
  today: boolean;
  mine: boolean;
}

/** 使用者在「調整首頁」選的：要放哪些、什麼順序 */
const readLayout = (): HomeLayout => {
  let rows = Object.keys(ROWS);
  try {
    const saved = JSON.parse(localStorage.getItem('homeModules') || 'null');
    if (Array.isArray(saved)) {
      rows = saved
        .filter((row) => row.enabled)
        .sort((a, b) => a.order - b.order)
        .map((row) => row.id);
    }
  } catch {
    // 存壞的就照原本的順序
  }
  return {
    rows,
    today: localStorage.getItem('homeBannerEnabled') !== 'false',
    mine: localStorage.getItem('homeContinueWatchingEnabled') !== 'false',
  };
};

/** 公告：看過就不再跳，公告換了或站長選「每次都顯示」才再跳 */
function Announcement() {
  const { announcement, announcementDisplayMode } = useSite();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!announcement || sessionStorage.getItem('announcementShown')) return;
    if (announcementDisplayMode === 'every') {
      sessionStorage.setItem('announcementShown', '1');
      setOpen(true);
    } else if (localStorage.getItem('hasSeenAnnouncement') !== announcement) {
      setOpen(true);
    }
  }, [announcement, announcementDisplayMode]);
  const close = () => {
    setOpen(false);
    localStorage.setItem('hasSeenAnnouncement', announcement ?? '');
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title='公告'
      className='ui-yb-one'
      foot={
        <Btn kind='p' onClick={close}>
          知道了
        </Btn>
      }
    >
      <p className='whitespace-pre-wrap'>{announcement}</p>
    </Sheet>
  );
}

function HomeClient() {
  const nav = useNav();
  const { safeMode } = useSite();
  const { tvs, look } = useOnTV();
  const saved = usePlayRecords();
  // 正在電視上播的已經有一張卡了
  const records =
    saved &&
    saved.filter(
      ({ key }) => !tvs.some(({ now }) => !now.by && now.key === key)
    );
  const [layout, setLayout] = useState<HomeLayout>();
  const [showHttpWarning, setShowHttpWarning] = useState(true);
  const today = useToday(Boolean(layout?.today));

  useEffect(() => {
    const read = () => setLayout(readLayout());
    read();
    window.addEventListener('homeModulesUpdated', read);
    return () => window.removeEventListener('homeModulesUpdated', read);
  }, []);

  const quick = [...nav.read, ...nav.watch, ...nav.find].filter(({ key }) =>
    ['manga', 'books', 'music', 'duanju', 'room'].includes(key)
  );

  // 沒有接著看的時候，最上面換成今天推薦
  const resume = !layout || (layout.mine && (!records || records.length > 0));
  let top: ReactNode = null;
  if (resume) {
    top = <ContinueWatching records={layout ? records : null} />;
  } else if (layout.today) {
    top = today ? (
      <TodayPicks today={today} hero />
    ) : (
      <Sec title='今天推薦'>
        <HeroSkel />
      </Sec>
    );
  }

  return (
    <PageLayout>
      <FireworksCanvas />
      {/* 放在最上面：旁邊有人時不用捲就按得到 */}
      {safeMode !== undefined && (
        <div className='ui-home-safe'>
          <SafeModeRow />
        </div>
      )}
      {tvs.map((tv) => (
        <OnTV key={tv.id} tv={tv} look={look} />
      ))}
      {top}
      {!resume && layout.mine && (
        <p className='ui-dim ui-home-tip'>
          看過的片會放在最上面，下次按一下就接著播。
        </p>
      )}
      {quick.length > 0 && (
        <nav
          className='ui-quick ui-only-m'
          aria-label='常用'
          style={{ gridTemplateColumns: `repeat(${quick.length}, 1fr)` }}
        >
          {quick.map(({ key, href, icon: Icon, label }) => (
            <Act key={key} href={href}>
              <Icon className='ui-ic' aria-hidden />
              {label}
            </Act>
          ))}
        </nav>
      )}
      {resume && layout?.today && today && <TodayPicks today={today} />}
      {layout?.rows.map((id) => (
        <Fragment key={id}>{ROWS[id]}</Fragment>
      ))}
      <p className='ui-home-set'>
        <Btn icon={SlidersHorizontal} href='/settings/home'>
          調整首頁要放哪些
        </Btn>
      </p>
      {showHttpWarning && (
        <HttpWarningDialog onClose={() => setShowHttpWarning(false)} />
      )}
      <Announcement />
    </PageLayout>
  );
}

export default function Home() {
  return (
    <Suspense>
      <HomeClient />
    </Suspense>
  );
}
