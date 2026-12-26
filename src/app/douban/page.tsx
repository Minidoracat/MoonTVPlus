/* eslint-disable no-console */
'use client';

import {
  ArrowUp,
  CloudOff,
  LoaderCircle,
  RefreshCw,
  SearchX,
  SlidersHorizontal,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import {
  BANGUMI_DAYS as DAYS,
  bangumiToday,
  GetBangumiCalendarData,
} from '@/lib/bangumi.client';
import {
  getDoubanCategories,
  getDoubanList,
  getDoubanRecommends,
  NETFLIX_MOVIE_RECOMMEND_PARAMS,
  NETFLIX_TV_RECOMMEND_PARAMS,
} from '@/lib/douban.client';
import { willScrollBack } from '@/lib/layers';
import {
  type NetflixTop10Result,
  fetchNetflixTop10,
  NETFLIX_TOP10_DEFAULT_REGION,
  NETFLIX_TOP10_REGIONS,
  netflixWeekLabel,
} from '@/lib/netflix.client';
import { fetchTMDBHot } from '@/lib/tmdb.client';
import type { DoubanItem, DoubanResult, SearchResult } from '@/lib/types';

import { AnimeWeek, dayName } from '@/components/film/AnimeWeek';
import {
  type PickKey,
  type Picks,
  FilterBar,
  FILTERS,
  FilterSheet,
  picked,
} from '@/components/film/filters';
import PageLayout, { Zone } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Empty, Note, ScrollRow, Sel, Skel, Tabs } from '@/components/ui';
import VideoCard from '@/components/VideoCard';

interface Category {
  name: string;
  type: 'movie' | 'tv';
  query: string;
}

const RANKS = [
  { value: 'netflix', label: 'Netflix' },
  { value: 'tmdb', label: '全球熱門' },
];

/** 每一類有哪些分頁，第一個是打開時看到的 */
const KINDS: Record<
  string,
  { title: string; tabs: { value: string; label: string }[] }
> = {
  movie: {
    title: '電影',
    tabs: [
      { value: 'hot', label: '熱門' },
      ...RANKS,
      { value: 'new', label: '最新' },
      { value: 'top', label: '高分' },
      { value: 'rare', label: '冷門好片' },
      { value: 'all', label: '全部電影' },
    ],
  },
  tv: {
    title: '劇集',
    tabs: [
      { value: 'hot', label: '熱門' },
      ...RANKS,
      { value: 'all', label: '全部劇集' },
    ],
  },
  anime: {
    title: '動漫',
    tabs: [
      { value: 'day', label: '每日更新' },
      { value: 'week', label: '時刻表' },
      { value: 'series', label: '番劇' },
      { value: 'film', label: '劇場版' },
      { value: 'adult', label: '里番' },
    ],
  },
  show: {
    title: '綜藝',
    tabs: [
      { value: 'hot', label: '熱門' },
      { value: 'all', label: '全部綜藝' },
    ],
  },
  custom: { title: '自訂片單', tabs: [] },
};

/** 豆瓣的電影榜單叫什麼 */
const MOVIE_LISTS: Record<string, string> = {
  hot: '热门',
  new: '最新',
  top: '豆瓣高分',
  rare: '冷门佳片',
};

const SIZE = 25;

type FilmPage = DoubanResult & Partial<NetflixTop10Result>;

interface Films {
  key: string;
  items: DoubanItem[];
  page: number;
  /** 最後一次拿到的整份回應 */
  last?: FilmPage;
  /** 後面還有 */
  more: boolean;
  busy: boolean;
  failed: boolean;
}

/** 看過的片單。按返回回來就接著看，不用從第一頁重讀 */
const kept = new Map<string, Films>();

/** 片單。key 換了就重來，more() 接著載下一頁；paged 是 false 就只有一頁 */
const useFilms = (
  key: string,
  /** stale()：等的時候換了條件或離開，這份回應不要了 */
  load: ((page: number, stale: () => boolean) => Promise<FilmPage>) | null,
  paged: boolean
) => {
  const fresh: Films = {
    key,
    items: [],
    page: 0,
    more: false,
    busy: true,
    failed: false,
  };
  const [films, setFilms] = useState(fresh);
  const latest = useRef({ key, load, fresh, paged, films });
  latest.current = { key, load, fresh, paged, films };
  /** 第幾次重來。換到別的條件又換回來，key 一樣，也要認得出是上一次的 */
  const turn = useRef(0);

  const run = useCallback(async (page: number) => {
    const now = latest.current;
    if (!now.load) return;
    if (!page) turn.current += 1;
    const mine = turn.current;
    const stale = () => turn.current !== mine;
    setFilms((old) => (page ? { ...old, busy: true, failed: false } : now.fresh));
    let next: Partial<Films> = { failed: true };
    try {
      const last = await now.load(page, stale);
      if (last.code !== 200) throw new Error(last.message);
      next = { page, last, more: now.paged && last.list.length > 0 };
    } catch (error) {
      console.error('讀不到片單:', error);
    }
    if (stale()) return;
    setFilms(({ items }) => ({
      ...now.fresh,
      page,
      ...next,
      items: [...(page ? items : []), ...(next.last?.list ?? [])],
      busy: false,
    }));
  }, []);

  const ready = Boolean(load);
  useEffect(() => {
    const before = willScrollBack() ? kept.get(key) : undefined;
    if (ready && before) setFilms(before);
    else if (ready) void run(0);
    return () => {
      turn.current += 1;
      const { films: left } = latest.current;
      // 只有一頁的（官方榜單、時刻表）重讀很快，也要靠重讀拿到有哪些週次
      if (left.more || left.page) kept.set(left.key, { ...left, busy: false });
    };
  }, [key, ready, run]);

  const now = films.key === key ? films : fresh;
  return {
    ...now,
    reload: () => void run(0),
    more: () => void run(now.page + (now.failed ? 0 : 1)),
    hasMore: now.more,
  };
};

/** 捲到快看到它就叫一次 */
function Reach({ onReach }: { onReach: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(onReach);
  latest.current = onReach;
  useEffect(() => {
    if (!ref.current) return undefined;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        latest.current();
      },
      // 捲動的是 body，不是視窗
      { root: document.body, rootMargin: '0px 0px 800px' }
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return <div ref={ref} />;
}

/** 捲過兩個畫面才出現 */
function ToTop() {
  const [far, setFar] = useState(false);
  useEffect(() => {
    const { body } = document;
    const check = () => setFar(body.scrollTop > 2 * window.innerHeight);
    body.addEventListener('scroll', check, { passive: true });
    return () => body.removeEventListener('scroll', check);
  }, []);
  return far ? (
    <div className='ui-fa-up'>
      <Btn
        sm
        icon={ArrowUp}
        onClick={() => document.body.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        回到最上面
      </Btn>
    </div>
  ) : null;
}

/** 哪一天更新哪些動漫，沒有封面的不列 */
const loadDay = async (day: string): Promise<FilmPage> => {
  const calendar = await Promise.race([
    GetBangumiCalendarData(),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Bangumi 太久沒回應')), 8000);
    }),
  ]);
  const found = calendar.find(({ weekday }) => weekday.en === day);
  if (!found) throw new Error(`Bangumi 沒有 ${day}`);
  return {
    code: 200,
    message: '',
    list: found.items
      .filter(({ images }) => images)
      .map(({ id, name, name_cn: title, images, rating, air_date: aired }) => ({
        id: String(id ?? ''),
        title: title || name,
        poster:
          images.common ||
          images.medium ||
          images.small ||
          images.grid ||
          images.large ||
          '',
        rate: rating?.score?.toFixed(1) || '',
        year: aired?.split('-')[0] || '',
      })),
  };
};

/** 來源的里番分類。伺服器會再認一次帳號 */
const loadAdult = async (page: number, picks: Picks): Promise<FilmPage> => {
  const asked = new URLSearchParams({ ...picks, page: String(page + 1) });
  const response = await fetch(`/api/anime/adult?${asked}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { results }: { results: SearchResult[] } = await response.json();
  return {
    code: 200,
    message: '',
    list: results.map((film) => ({ ...film, rate: '', film })),
  };
};

/** 已經知道在哪個來源的片，點了直接播那一個 */
const inSource = (film: SearchResult) => ({
  from: 'source-search' as const,
  id: film.id,
  source: film.source,
  source_name: film.source_name,
  douban_id: film.douban_id,
  episodes: film.episodes.length,
  // 只有一集的也是動畫，不要寫成電影
  type: 'tv',
  typeName: film.type_name,
  cmsData: film,
});

function Category() {
  const router = useRouter();
  const params = useSearchParams();
  const { tmdb, adult } = useSite().features;
  // 今天星期幾、站長排的片單，要到瀏覽器裡才知道
  const [client, setClient] = useState<{ today: number; custom: Category[] }>();
  useEffect(() => {
    const look = () =>
      setClient({
        today: bangumiToday(),
        custom: window.RUNTIME_CONFIG?.CUSTOM_CATEGORIES ?? [],
      });
    look();
    // 放到隔天再看，「今天」要跟著換；時刻表的「已播出」也是
    const timer = window.setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  const [filtering, setFiltering] = useState(false);
  const [chart, setChart] = useState<Partial<NetflixTop10Result>>({});

  const type = params.get('type') ?? '';
  const kind = type in KINDS ? type : 'movie';
  const { title } = KINDS[kind];
  const custom = client?.custom ?? [];
  const tabs =
    kind === 'custom'
      ? custom.map(({ name, query, type: shape }, index) => ({
          value: String(index),
          label:
            custom.filter((other) => other.name === name).length > 1
              ? `${name || query}（${shape === 'movie' ? '電影' : '劇集'}）`
              : name || query,
        }))
      : KINDS[kind].tabs.filter(
          ({ value }) =>
            (tmdb || value !== 'tmdb') && (adult || value !== 'adult')
        );
  const first = tabs[0]?.value ?? '';
  const asked = params.get('view');
  const view = tabs.some(({ value }) => value === asked) ? asked ?? '' : first;

  const to = (next: string, rest: Record<string, string> = {}) =>
    `/douban?${new URLSearchParams({
      type: kind,
      ...(next !== first && { view: next }),
      ...rest,
    })}`;
  /** 換分頁可以按返回回來；同一頁裡換條件不多記一筆 */
  const go = (next: string, rest?: Record<string, string>) =>
    (next === view ? router.replace : router.push)(to(next, rest), {
      scroll: false,
    });

  /* 篩選 */
  const set = {
    movie: MOVIE_LISTS[view] || view === 'all' ? FILTERS.movie : undefined,
    tv: view === 'hot' || view === 'all' ? FILTERS.tv : undefined,
    show: FILTERS.show,
    anime: FILTERS[view],
  }[kind];
  const whole = kind === 'anime' ? view : 'all';
  const ranked = view !== whole;
  const picks: Picks = {};
  for (const { key } of set ? [{ key: 'only' as const }, ...set.groups] : []) {
    const value = params.get(key);
    if (value && (key !== 'only' || ranked)) picks[key] = value;
  }
  const pick = (key: PickKey, value = '') => {
    if (key === 'only') return go(view, value ? { only: value } : {});
    const rest = { ...picks, [key]: value };
    delete rest.only;
    if (!value) delete rest[key];
    // 榜單裡按「全部類型」本來就是全部，不用換頁
    return go(value ? whole : view, rest);
  };

  /* 榜單 */
  const official = view === 'netflix' && tmdb && params.get('list') !== 'douban';
  const region = params.get('region') ?? NETFLIX_TOP10_DEFAULT_REGION;
  const week = params.get('week') ?? '';
  const span = params.get('span') === 'week' ? 'week' : 'day';
  const today = client?.today ?? 0;
  const askedDay = DAYS.indexOf(params.get('day') ?? '');
  const day = askedDay < 0 ? today : askedDay;

  const listed = kind === 'custom' ? custom[Number(view)] : undefined;
  const shape =
    kind === 'movie' || view === 'film' || listed?.type === 'movie'
      ? 'movie'
      : 'tv';

  const load = async (
    page: number,
    stale: () => boolean
  ): Promise<FilmPage> => {
    const paging = { pageLimit: SIZE, pageStart: page * SIZE };
    if (view === 'day') return loadDay(DAYS[day]);
    if (view === 'adult') return loadAdult(page, picks);
    if (view === 'tmdb') {
      return fetchTMDBHot({ kind: shape, window: span, ...paging });
    }
    if (official) {
      const result = await fetchNetflixTop10({
        region,
        kind: shape === 'tv' ? 'tv' : 'films',
        week,
      });
      if (stale()) return result;
      setChart((old) => ({
        weeks: result.weeks.length ? result.weeks : old.weeks,
        regions: result.regions?.length ? result.regions : old.regions,
      }));
      if (result.regions?.length && !result.regions.includes(region)) {
        // 各國的榜單沒抓成時只剩全球的。換過去，這份空的不要畫出來
        go(view, { region: result.regions[0] });
        return new Promise(() => undefined);
      }
      return result;
    }
    if (view === 'netflix') {
      return getDoubanRecommends({
        ...(shape === 'tv'
          ? NETFLIX_TV_RECOMMEND_PARAMS
          : NETFLIX_MOVIE_RECOMMEND_PARAMS),
        ...paging,
      });
    }
    if (listed) {
      return getDoubanList({ tag: listed.query, type: shape, ...paging });
    }
    if (view === whole) {
      const anime = kind === 'anime';
      return getDoubanRecommends({
        kind: shape,
        category: anime ? '动画' : picks.genre ?? 'all',
        label: (anime && picks.genre) || 'all',
        format:
          { tv: '电视剧', show: '综艺', series: '电视剧' }[
            anime ? view : kind
          ] ?? '',
        region: picks.region ?? 'all',
        year: picks.year ?? 'all',
        platform: picks.platform ?? 'all',
        sort: picks.sort ?? 'T',
        ...paging,
      });
    }
    return getDoubanCategories(
      kind === 'movie'
        ? {
            kind: 'movie',
            category: MOVIE_LISTS[view],
            type: picks.only ?? '全部',
            ...paging,
          }
        : { kind: 'tv', category: kind, type: picks.only ?? kind, ...paging }
    );
  };

  const lists = view && view !== 'week' && client;
  const films = useFilms(
    `${kind} ${view} ${day} ${params}`,
    lists ? load : null,
    !official && view !== 'day'
  );
  const { items, last } = films;

  // 站上還在抓官方榜單：過一會兒再問
  const waiting = Boolean(official && last?.pending && !items.length);
  const { reload } = films;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setTimeout(reload, 8000);
    return () => window.clearTimeout(timer);
  });

  let from = '豆瓣';
  if (view === 'tmdb') from = 'TMDB';
  else if (official) from = 'Netflix 官方';
  else if (view === 'day' || view === 'week') from = 'Bangumi';
  else if (view === 'adult') from = items[0]?.film?.source_name ?? '影片來源';
  const label = tabs.find(({ value }) => value === view)?.label ?? '';
  const other = tmdb && (kind === 'movie' || kind === 'tv') && view !== 'tmdb' && (
    <Btn href={to('tmdb')}>先看全球熱門</Btn>
  );

  const body = () => {
    if (client && kind === 'custom' && !custom.length) {
      return (
        <Empty icon={SearchX} title='還沒有自訂片單'>
          站長在後台排好之後，會出現在這裡。
        </Empty>
      );
    }
    if (view === 'week' && client) return <AnimeWeek day={day} today={today} />;
    if (films.failed && !items.length) {
      return (
        <Empty
          icon={CloudOff}
          title={`${label === '熱門' ? `熱門${title}` : label}載不出來`}
          acts={
            <>
              <Btn kind='p' icon={RefreshCw} onClick={films.reload}>
                重新整理
              </Btn>
              {other}
            </>
          }
        >
          {from}現在連不上，通常等幾分鐘就好。
        </Empty>
      );
    }
    if (waiting) {
      return (
        <>
          <div className='ui-fa-p'>
            <Note title='正在拿 Netflix 官方榜單' acts={other}>
              第一次會久一點，好了會自己出現。
            </Note>
          </div>
          <Skel count={10} />
        </>
      );
    }
    if (!items.length) {
      if (films.busy) return <Skel count={18} />;
      const on = set ? picked(set, picks) : [];
      const [narrow] = [...on].reverse().filter(({ key }) => key !== 'sort');
      return (
        <Empty
          icon={SearchX}
          title={
            on.length
              ? `沒有同時符合這些條件的${set?.name}`
              : '這裡現在沒有片'
          }
          acts={
            narrow && (
              <>
                <Btn kind='p' onClick={() => pick(narrow.key)}>
                  拿掉「{narrow.label}」
                </Btn>
                {on.length > 1 && (
                  <Btn onClick={() => go(view)}>清除全部條件</Btn>
                )}
              </>
            )
          }
        >
          {narrow
            ? `拿掉「${narrow.label}」再看看。`
            : '換一個分頁，或晚一點再來。'}
        </Empty>
      );
    }
    const tmdbCard = view === 'tmdb' || official;
    return (
      <>
        <div className='ui-grid'>
          {items.map((item, index) => (
            <VideoCard
              key={`${item.title}-${index}`}
              from={tmdbCard ? 'tmdb' : 'douban'}
              rank={official ? item.rank : undefined}
              title={item.title}
              query={item.query}
              poster={item.poster}
              douban_id={tmdbCard ? undefined : Number(item.id)}
              // 官方榜單有對不到的片，編號是空的
              tmdb_id={(tmdbCard && Number(item.id)) || undefined}
              rate={item.rate}
              year={item.year}
              // 電影一定要對到電影；劇集在來源那邊標得亂，不限
              type={shape === 'movie' ? 'movie' : tmdbCard ? 'tv' : ''}
              isBangumi={view === 'day'}
              isAnime={kind === 'anime'}
              {...(item.film && inSource(item.film))}
            />
          ))}
        </div>
        {films.failed ? (
          <p className='ui-fa-end'>
            後面的載不出來
            <Btn sm onClick={films.more}>
              再試一次
            </Btn>
          </p>
        ) : (
          <p className='ui-fa-end' role='status'>
            {films.busy && <LoaderCircle className='ui-ic' aria-hidden />}
            <span>
              {official && last?.week
                ? `${netflixWeekLabel(last.week)}的前 10 名，每週二更新`
                : films.hasMore
                ? '往下捲會接著載入'
                : '都在這裡了'}
            </span>
            <span>資料來自{from}</span>
          </p>
        )}
        {films.hasMore && !films.busy && !films.failed && (
          <Reach key={items.length} onReach={films.more} />
        )}
        <ToTop />
      </>
    );
  };

  return (
    <PageLayout
      title={title}
      back={kind === 'custom' ? '/more' : undefined}
      zone={
        <div className='ui-fa-z'>
          <Zone
            title={title}
            tabs={
              tabs.length > 0 && (
                <Tabs
                  className='ui-ztabs'
                  label={title}
                  value={view}
                  items={tabs.map((tab) => ({ ...tab, href: to(tab.value) }))}
                />
              )
            }
            right={
              set && (
                <span className='ui-only-m'>
                  <Btn
                    icon={SlidersHorizontal}
                    onClick={() => setFiltering(true)}
                  >
                    篩選
                  </Btn>
                </span>
              )
            }
          />
        </div>
      }
    >
      {set && (
        <FilterBar
          {...{ set, picks, ranked }}
          onPick={pick}
          onClear={() => go(view)}
          onMore={() => setFiltering(true)}
        />
      )}
      {set && filtering && (
        <FilterSheet
          {...{ set, picks, ranked }}
          onClose={() => setFiltering(false)}
          onApply={(next, inList) => {
            setFiltering(false);
            go(inList ? view : whole, next as Record<string, string>);
          }}
        />
      )}
      {view === 'tmdb' && (
        <div className='ui-fa-on'>
          <Tabs
            seg
            label='哪一段時間'
            value={span}
            onChange={(next) => go(view, next === 'week' ? { span: next } : {})}
            items={[
              { value: 'day', label: '今天' },
              { value: 'week', label: '這一週' },
            ]}
          />
        </div>
      )}
      {view === 'netflix' && tmdb && (
        <ScrollRow className='ui-fa-on'>
          <Sel
            label='榜單'
            value={official ? 'official' : 'douban'}
            onChange={(next) =>
              go(view, next === 'douban' ? { list: next } : {})
            }
            options={[
              { value: 'official', label: '官方週榜' },
              { value: 'douban', label: '豆瓣熱度' },
            ]}
          />
          {official && (
            <>
              <Sel
                label='地區'
                value={region}
                // 每個地區有的週次不一樣，換地區就回到最新一週
                onChange={(next) => go(view, { region: next })}
                options={NETFLIX_TOP10_REGIONS.filter(
                  ({ value }) =>
                    !chart.regions || chart.regions.includes(value)
                )}
              />
              <Sel
                label='週次'
                value={week}
                onChange={(next) =>
                  go(view, { region, ...(next && { week: next }) })
                }
                options={[
                  { value: '', label: '最新一週' },
                  ...(chart.weeks ?? []).map((value) => ({
                    value,
                    label: netflixWeekLabel(value),
                  })),
                ]}
              />
            </>
          )}
        </ScrollRow>
      )}
      {(view === 'day' || view === 'week') && client && (
        <div className='ui-fa-day'>
          <Tabs
            label='星期'
            value={DAYS[day]}
            onChange={(next) => go(view, { day: next })}
            items={DAYS.map((value, index) => ({
              value,
              label: dayName(index, today),
            }))}
          />
        </div>
      )}
      {body()}
    </PageLayout>
  );
}

export default function CategoryPage() {
  return (
    <Suspense>
      <Category />
    </Suspense>
  );
}
