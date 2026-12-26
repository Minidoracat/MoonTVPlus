'use client';

import clsx from 'clsx';
import {
  CalendarDays,
  ChevronRight,
  Clapperboard,
  Ellipsis,
  Heart,
  Pencil,
  Play,
  RotateCw,
  Star,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { getBangumiSubjectUrl } from '@/lib/bangumi.client';
import {
  type Film,
  type TmdbHit,
  daysUntil,
  dayText,
  filmRef,
  INFO_SOURCES,
  matchTmdb,
  spaced,
} from '@/lib/film';
import {
  type PlayTarget,
  goPlay,
  playHref,
  recordProgress,
  recordTarget,
} from '@/lib/play-link';
import { searchHref } from '@/lib/special-source.client';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import { type FilmInfo, removeRecord, useFilmMine } from '@/hooks/useFilmMine';
import {
  type TitleFix,
  fixedFilm,
  fixKey,
  isByTitle,
  saveTitleFix,
  useTitleFix,
} from '@/hooks/useTitleFix';

import CorrectDialog from '@/components/CorrectDialog';
import { playedText, playText } from '@/components/detail/CardMenu';
import DetailMore from '@/components/detail/DetailMore';
import Episodes from '@/components/detail/Episodes';
import { type Extra, ExtraPanel } from '@/components/detail/extras';
import { Finding } from '@/components/detail/Finding';
import {
  type DetailData,
  type Loaded,
  type Site,
  type Subject,
  fetchDetail,
  fetchTmdbData,
  firstSite,
  getJson,
  getMediaTypeHint,
  NOT_FOUND,
  parseTmdbSearchInfo,
  seasonTitle,
} from '@/components/detail/load';
import StillsSection from '@/components/detail/Stills';
import {
  trailerHref,
  trailerSub,
  trailerThumb,
  useTrailers,
} from '@/components/detail/trailers';
import {
  type Crew,
  useCrew,
  useSeasons,
  useStills,
} from '@/components/detail/useTmdb';
import DoubanComments from '@/components/DoubanComments';
import ImageViewer from '@/components/ImageViewer';
import SmartRecommendations from '@/components/SmartRecommendations';
import {
  Act,
  Bar,
  Btn,
  Kv,
  Note,
  Person,
  Pic,
  Rail,
  Sec,
  Sheet,
  Skel,
  toast,
} from '@/components/ui';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

interface DetailPanelProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  poster?: string;
  doubanId?: number;
  bangumiId?: number;
  isBangumi?: boolean;
  tmdbId?: number;
  type?: 'movie' | 'tv';
  year?: string;
  seasonNumber?: number;
  currentEpisode?: number;
  /** 來源現在有幾集；不知道就不給 */
  episodes?: number;
  cmsData?: Subject['cmsData'];
  sourceId?: string;
  source?: string;
  sourceName?: string;
  /** 好幾個來源合成一張時，排在最前面的那一個 */
  sample?: FilmInfo['sample'];
  /** 沒給就是已經在播這部片：不放播放鈕，集數也只給看 */
  onPlay?: () => void;
  playLabel?: string;
  /** 靠右邊的窄欄，播放頁用 */
  useDrawer?: boolean;
  /** 點某一集時要帶的來源和線路；沒給就用上面的 source、sourceId */
  target?: PlayTarget;
  isAnime?: boolean;
  isAdult?: boolean;
  /** 還沒上映的片，片單上寫的上映日 */
  releaseDate?: string;
  /** 離開這一頁去播放之前 */
  onBeforePlay?: () => void;
  onRecordRemoved?: () => void;
}

const SITES: Record<Site, string> = {
  douban: INFO_SOURCES.douban,
  bangumi: INFO_SOURCES.bangumi,
  tmdb: INFO_SOURCES.tmdb,
  cms: '影片來源',
  own: '自己填的',
};

const STATUS: Record<string, string> = {
  Ended: '已完結',
  'Returning Series': '更新中',
  Canceled: '已停播',
  'In Production': '製作中',
  'Post Production': '製作中',
  Planned: '製作中',
};

const voteText = (count: number) =>
  count >= 10000
    ? `${Number((count / 10000).toFixed(1))} 萬人評分`
    : `${count.toLocaleString()} 人評分`;

/** 「118分钟(中国大陆)」→「1 小時 58 分」；有的來源不知道片長就寫 0 */
const lengthText = (duration?: string) => {
  const minutes = Number(duration?.match(/\d+/)?.[0]);
  if (!minutes) return minutes === 0 ? undefined : duration;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} 小時`, rest && `${rest} 分`]
    .filter(Boolean)
    .join(' ');
};

const outsideOf = (
  { site, doubanId }: Loaded,
  bangumiId: number | undefined,
  tmdb: { id: number; type: string } | null
) => {
  if (site === 'douban') {
    return {
      name: SITES.douban,
      href: `https://movie.douban.com/subject/${doubanId}`,
    };
  }
  if (site === 'bangumi' && bangumiId) {
    return { name: SITES.bangumi, href: getBangumiSubjectUrl(bangumiId) };
  }
  return tmdb
    ? {
        name: SITES.tmdb,
        href: `https://www.themoviedb.org/${tmdb.type}/${tmdb.id}`,
      }
    : undefined;
};

function People({ people, newTab }: { people: Crew[]; newTab: boolean }) {
  return (
    <Sec title='演員和導演'>
      <Rail>
        {people.map(({ name, role, photo }) => (
          <Person
            key={`${role}${name}`}
            name={name}
            role={role}
            src={photo}
            href={`${searchHref(name)}&mode=person`}
            newTab={newTab}
          />
        ))}
      </Rail>
    </Sec>
  );
}

function Detail({
  film,
  fixed,
  subject: given,
  fix,
  currentEpisode,
  target,
  isAnime,
  releaseDate,
  playLabel,
  onPlay,
  onBeforePlay,
  onRecordRemoved,
  onKind,
  onFix,
  onUnfix,
}: {
  film: FilmInfo;
  /** 照片名去找、又換過正確的片，才有 */
  fixed?: Film;
  subject: Subject;
  fix: TitleFix | null;
  /** 查到這是電影還是劇集 */
  onKind: (kind: 'movie' | 'tv') => void;
  onFix: (current: DetailData | undefined) => void;
  onUnfix?: () => void;
} & Pick<
  DetailPanelProps,
  | 'currentEpisode'
  | 'target'
  | 'isAnime'
  | 'releaseDate'
  | 'playLabel'
  | 'onPlay'
  | 'onBeforePlay'
  | 'onRecordRemoved'
>) {
  const router = useRouter();
  const inRoom = !!useWatchRoomContextSafe()?.currentRoom;
  // 換片時整個重來（外面給了新的 key），這裡只認第一次拿到的
  const [subject] = useState(given);
  const [first, setFirst] = useState<Loaded | null>(null);
  /** 使用者把簡介和評分換成 TMDB 的 */
  const [swapped, setSwapped] = useState<Loaded | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [problem, setProblem] = useState<'none' | 'down' | null>(null);
  const [round, setRound] = useState(0);
  /** 別的資料站的片在 TMDB 是哪一部。undefined 是還在找，null 是沒有 */
  const [matched, setMatched] = useState<
    | (Pick<TmdbHit, 'id'> & {
        type: 'movie' | 'tv';
      })
    | null
  >();
  const [more, setMore] = useState(false);
  const [extra, setExtra] = useState<{ kind: Extra; open: boolean } | null>(
    null
  );
  const [poster, setPoster] = useState(false);
  /** 紀錄移除以後，外面給的「接著播」就不對了 */
  const [removed, setRemoved] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    setProblem(null);
    fetchDetail(subject).then(
      (got) => !stopped && setFirst(got),
      (error: Error) =>
        !stopped && setProblem(error.message === NOT_FOUND ? 'none' : 'down')
    );
    return () => {
      stopped = true;
    };
  }, [subject, round]);

  const loaded = swapped ?? first;
  const data = loaded?.data;
  const done = !!loaded || !!problem;
  const hint = data?.mediaType ?? getMediaTypeHint(subject);
  const info = parseTmdbSearchInfo({
    ...subject,
    title: data?.title || subject.title,
  });

  const tmdb = useMemo(() => {
    if (data?.tmdbId && data.mediaType) {
      return { id: data.tmdbId, type: data.mediaType };
    }
    if (subject.tmdbId && subject.type) {
      return { id: subject.tmdbId, type: subject.type };
    }
    return matched ?? null;
  }, [data, subject, matched]);

  const searching = done && !tmdb && matched === undefined;
  const query = searching ? info.searchTitle : '';
  const wanted = {
    titles: [info.searchTitle, data?.originalTitle, subject.title],
    type: hint,
    year: data?.year || subject.year,
    season: info.season,
  };
  const latest = useRef(wanted);
  latest.current = wanted;
  useEffect(() => {
    if (!query) return undefined;
    let stopped = false;
    getJson(`/api/tmdb/search?query=${encodeURIComponent(query)}`)
      .then(({ results }) => {
        const hit = matchTmdb<TmdbHit>(results ?? [], latest.current);
        if (stopped) return;
        setMatched(
          hit ? { id: hit.id, type: hit.media_type as 'movie' | 'tv' } : null
        );
      })
      // 補充資料拿不到就不出現那幾段，不用打擾使用者
      .catch(() => !stopped && setMatched(null));
    return () => {
      stopped = true;
    };
  }, [query]);

  const kind = tmdb?.type ?? hint;
  const isTv = kind === 'tv';
  useEffect(() => {
    if (kind) onKind(kind);
  }, [kind, onKind]);
  const home = data?.seasonNumber ?? info.season ?? 1;
  const seasons = useSeasons(isTv ? tmdb?.id : undefined, home);
  const crew = useCrew(done ? tmdb : null, data);
  const stills = useStills(done ? tmdb : null, seasons.seasons);

  const title = fix?.title || data?.title || subject.title;
  const cover = fix?.posterPath
    ? subject.poster
    : data?.poster || subject.poster;
  const trailers = useTrailers(
    done && tmdb ? { title, tmdbId: tmdb.id, type: tmdb.type } : null
  );
  const videos = trailers.videos ?? [];

  const hasSource = !!(film.source && film.id);
  // 資料站寫的是全部會有幾集，不是來源現在有幾集
  const sourceEpisodes =
    film.episodes || (loaded?.site === 'cms' ? data?.episodesCount : undefined);
  // 收藏認的是原本那部片，不受換過的資料影響
  const mine = useMemo<FilmInfo>(
    () => ({
      ...film,
      // 編號是在 TMDB 找到的，類型也要用那一筆的
      type: (filmRef(film) && film.type) || kind,
      tmdbId: film.tmdbId ?? tmdb?.id,
      cover: film.cover || data?.poster,
      episodes: sourceEpisodes || (hasSource ? undefined : data?.episodesCount),
    }),
    [film, kind, tmdb, data, sourceEpisodes, hasSource]
  );
  const { record, favorited, canFavorite, toggleFavorite } = useFilmMine(
    mine,
    fixed
  );
  const opens = releaseDate || data?.releaseDate;
  const days = daysUntil(opens);
  const soon = !hasSource && !record && days !== null && days > 0;
  const playable = !!onPlay && !soon;
  const base: PlayTarget = record
    ? recordTarget(record.key, record)
    : fixed ??
      target ?? {
        title: film.title,
        source: film.source,
        id: film.id,
        year: film.year,
        type: film.type,
      };
  // 上面那個來源現在有幾集
  const available =
    (record && !hasSource ? record.total_episodes : sourceEpisodes) ||
    record?.total_episodes ||
    0;
  const play = () => {
    // 還沒有來源的片，用上次看的那個來源接著看；換過片的找換過的那部
    if ((record && !hasSource) || fixed) {
      onBeforePlay?.();
      goPlay(router, playHref(base, inRoom));
    } else {
      onPlay?.();
    }
  };
  const linkTo = (season: number, episode: number) => {
    // 特別篇在各個來源的叫法都不一樣，找不準
    if (!season) return undefined;
    const to =
      season === home
        ? base
        : {
            title: seasonTitle(data?.seriesTitle || info.searchTitle, season),
            type: 'tv',
          };
    return `${playHref({ ...to, isDuanju: false }, inRoom)}&ep=${episode}`;
  };

  const swap = async () => {
    setSwapping(true);
    try {
      const got = await fetchTmdbData(subject);
      if (!alive.current) return;
      setSwapped(got);
      toast('已改用 TMDB 的資料');
    } catch (error) {
      if (!alive.current) return;
      toast(
        (error as Error).message === NOT_FOUND
          ? 'TMDB 沒有這部片'
          : 'TMDB 現在連不上，過一下再試',
        { bad: true }
      );
    } finally {
      setSwapping(false);
    }
  };
  let swapRow;
  if (swapped && first) {
    swapRow = {
      name: `簡介和評分換回${spaced(SITES[first.site])}`,
      sub: '現在用 TMDB 的',
      onSwap: () => setSwapped(null),
    };
  } else if (first && first.site !== 'tmdb' && first.site !== 'own') {
    swapRow = {
      name: '簡介和評分改用 TMDB',
      sub: `現在用${spaced(SITES[first.site])}的，按了隨時可以換回來`,
      onSwap: swap,
    };
  }

  let label: ReactNode = isTv ? '播放第 1 集' : '播放';
  if (playLabel && !removed) label = playLabel;
  if (record) label = playText(record);

  const site = SITES[firstSite(subject)];
  const length = lengthText(data?.duration);
  const episodesCount =
    data?.episodesCount ?? subject.cmsData?.episodes?.length;
  const facts = [
    data?.year || subject.year,
    data?.countries?.[0],
    ...(data?.genres?.slice(0, 2) ?? []),
    isTv &&
      episodesCount &&
      `${loaded?.site === 'cms' ? '共' : '全'} ${episodesCount} 集`,
    isTv ? data?.status && STATUS[data.status] : length,
  ].filter(Boolean);
  const people = [...crew.actors, ...crew.directors, ...crew.writers];
  const names = (list: Crew[]) => list.map((item) => item.name).join('　');

  const castSection =
    !done || crew.waiting || (searching && !people.length) ? (
      <Sec title='演員和導演' className='ui-fa-cs'>
        <Skel rail kind='s' count={6} />
      </Sec>
    ) : (
      people.length > 0 && <People people={people} newTab={!onPlay} />
    );
  const trailerSection = videos.length > 0 && (
    <Sec
      title='預告片'
      extra={
        videos.length > 3 && (
          <Act
            className='ui-see'
            onClick={() => setExtra({ kind: 'trailers', open: true })}
          >
            全部預告片
            <ChevronRight className='ui-ic' aria-hidden />
          </Act>
        )
      }
    >
      <Rail>
        {videos.slice(0, 6).map((video) => (
          <Act
            key={video.key}
            className='ui-rc'
            href={trailerHref(video)}
            newTab
          >
            <Pic kind='b' src={trailerThumb(video)}>
              <span className='ui-fa-pl'>
                <Play className='ui-ic' aria-hidden />
              </span>
            </Pic>
            <b>{video.name}</b>
            <small className='ui-num'>{trailerSub(video)}</small>
          </Act>
        ))}
      </Rail>
    </Sec>
  );
  const doubanId = loaded?.doubanId ?? subject.doubanId;

  return (
    <>
      <div className='ui-fa-dt'>
        {cover ? (
          <Act
            className='ui-fa-po'
            aria-label='看大張的海報'
            onClick={() => setPoster(true)}
          >
            <Pic kind='p' src={cover} eager />
          </Act>
        ) : (
          <div className='ui-fa-po'>
            <Pic kind='p' />
          </div>
        )}
        <div className='ui-fa-hd'>
          <h2>{title}</h2>
          {data?.rating?.value ? (
            <p className='ui-fa-sc'>
              <Star className='ui-ic' aria-hidden />
              <b className='ui-num'>{data.rating.value.toFixed(1)}</b>
              {data.rating.count > 0 && (
                <span className='ui-num'>{voteText(data.rating.count)}</span>
              )}
            </p>
          ) : (
            loaded &&
            loaded.site !== 'cms' &&
            loaded.site !== 'own' && (
              <p className='ui-fa-sc'>
                <span>還沒有人評分</span>
              </p>
            )
          )}
          {facts.length > 0 && (
            <p>
              {facts.map((fact, index) => (
                <span key={index}>
                  {index > 0 && '　'}
                  <span className='ui-fa-nw ui-num'>{fact}</span>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className='ui-fa-ac'>
          <div className='ui-fa-go'>
            {playable && (
              <Btn kind='p' icon={Play} onClick={play}>
                <span className='ui-num'>{label}</span>
              </Btn>
            )}
            {playable && record && (
              <div className='ui-fa-pr'>
                <Bar value={recordProgress(record).progress} label='看到哪裡' />
                <small className='ui-num'>{playedText(record)}</small>
              </div>
            )}
            {soon && videos.length > 0 && (
              <Btn
                kind='p'
                icon={Clapperboard}
                href={trailerHref(videos[0])}
                newTab
              >
                看預告片
              </Btn>
            )}
            {soon && (
              <p className='ui-fa-soon'>
                <CalendarDays className='ui-ic' aria-hidden />
                <span className='ui-num'>
                  {dayText(opens)}
                  {isTv ? '首播' : '上映'}，還有 {days} 天
                </span>
              </p>
            )}
          </div>
          <div className='ui-fa-tw'>
            {(canFavorite || !done || searching) && (
              <Btn
                icon={Heart}
                on={favorited}
                aria-pressed={!!favorited}
                disabled={!canFavorite || favorited === undefined}
                onClick={toggleFavorite}
              >
                {favorited ? '已收藏' : '收藏'}
              </Btn>
            )}
            <Btn icon={Ellipsis} onClick={() => setMore(true)}>
              更多
            </Btn>
          </div>
        </div>
        <div className='ui-fa-in' aria-busy={!done}>
          {!done && (
            <Finding>
              {playable ? '正在找簡介和演員，可以先播' : '正在找簡介和演員'}
            </Finding>
          )}
          {loaded && (
            <p className={clsx(!data?.intro && 'ui-dim')}>
              {data?.intro || '還沒有簡介'}
            </p>
          )}
          {!loaded && problem === 'down' && (
            <Note
              kind='bad'
              title='拿不到這部片的簡介'
              acts={
                <>
                  <Btn
                    sm
                    icon={RotateCw}
                    onClick={() => setRound((count) => count + 1)}
                  >
                    重新整理
                  </Btn>
                  {site !== SITES.tmdb && (
                    <Btn sm busy={swapping} onClick={swap}>
                      改用 TMDB 的資料
                    </Btn>
                  )}
                </>
              }
            >
              {spaced(site)}現在連不上，
              {playable ? '不影響播放。' : '過一下再試。'}
            </Note>
          )}
          {!loaded && problem === 'none' && (
            <Note
              title='找不到這部片的資料'
              acts={
                <Btn sm icon={Pencil} onClick={() => onFix(undefined)}>
                  找正確的片
                </Btn>
              }
            >
              可能是片名和資料站寫的不一樣
              {playable ? '，可以直接按播放看看。' : '。'}
            </Note>
          )}
        </div>
        <div className='ui-fa-mn'>
          {isTv && tmdb && (
            <Episodes
              state={seasons}
              home={home}
              current={onPlay ? record?.index : currentEpisode}
              record={onPlay ? record : undefined}
              available={available}
              linkTo={playable ? linkTo : undefined}
              onGo={(href) => {
                onBeforePlay?.();
                goPlay(router, href);
              }}
            />
          )}
          {isTv && !tmdb && (!done || searching) && (
            <Sec title='季與集'>
              <Skel rail kind='b' count={4} />
            </Sec>
          )}
          {!isTv && castSection}
          {!isTv && trailerSection}
        </div>
        <div className='ui-fa-rs'>
          {isTv && castSection}
          {isTv && trailerSection}
          <StillsSection
            title={title}
            stills={stills}
            tvId={isTv ? tmdb?.id : undefined}
            season={seasons.selected}
            episodes={(isTv && seasons.episodes) || []}
            current={
              seasons.selected === home
                ? currentEpisode ?? record?.index
                : undefined
            }
          />
          {onPlay && done && (
            <SmartRecommendations
              doubanId={doubanId}
              videoTitle={data?.seriesTitle || info.searchTitle}
            />
          )}
          {onPlay && doubanId && (
            <DoubanComments doubanId={doubanId} title='豆瓣短評' />
          )}
        </div>
        {loaded && (
          <div className='ui-fa-fx'>
            <h2>影片資料</h2>
            <Kv
              rows={[
                [
                  '原文片名',
                  data?.originalTitle !== title && data?.originalTitle,
                ],
                ['導演', names(crew.directors)],
                ['編劇', names(crew.writers)],
                ['地區', data?.countries?.join('　')],
                ['語言', data?.languages?.join('　')],
                ['類型', data?.genres?.join('　')],
                [isTv ? '首播' : '上映', dayText(data?.releaseDate, true)],
                ['一集多長', isTv && length],
                ['宣傳語', data?.tagline],
                ['資料來自', SITES[loaded.site]],
              ].map(([name, value]) => [name as string, value || ''])}
            />
          </div>
        )}
      </div>

      {more && (
        <DetailMore
          title={title}
          playHref={playable ? playHref(base, inRoom) : undefined}
          onPlayTab={onBeforePlay}
          outside={
            loaded ? outsideOf(loaded, subject.bangumiId, tmdb) : undefined
          }
          swap={swapRow}
          isAnime={isAnime}
          onExtra={(kind) => {
            setMore(false);
            setExtra({ kind, open: true });
          }}
          onFix={() => onFix(data)}
          onUnfix={onUnfix}
          // 正在播的這一部，移除了也會馬上再記一筆
          onRemove={
            record &&
            onPlay &&
            (() =>
              void removeRecord(record, () => {
                setRemoved(true);
                onRecordRemoved?.();
              }))
          }
          onClose={() => setMore(false)}
        />
      )}
      {extra && (
        <ExtraPanel
          kind={extra.kind}
          open={extra.open}
          film={mine}
          currentEpisode={currentEpisode ?? record?.index}
          onClose={() => setExtra({ ...extra, open: false })}
        />
      )}
      <ImageViewer
        isOpen={poster}
        onClose={() => setPoster(false)}
        imageUrl={cover ?? ''}
        images={[
          cover ?? '',
          ...stills.posters.map((path) => getTMDBImageUrl(path, 'original')),
        ]}
        alt='海報'
      />
    </>
  );
}

export default function DetailPanel({
  isOpen,
  onClose,
  title,
  poster,
  doubanId,
  bangumiId,
  isBangumi,
  tmdbId,
  type,
  year,
  seasonNumber,
  episodes: count,
  cmsData,
  sourceId,
  source,
  sourceName,
  sample,
  isAdult,
  useDrawer,
  target,
  ...rest
}: DetailPanelProps) {
  const anime = isBangumi ? bangumiId || doubanId : bangumiId;
  const douban = isBangumi || !doubanId ? undefined : doubanId;
  const episodes = count || cmsData?.episodes?.length;
  const query = target?.query;
  const film = useMemo<FilmInfo>(
    () => ({
      title,
      source,
      id: sourceId,
      year,
      type,
      doubanId: anime || douban,
      isBangumi: !!anime,
      tmdbId,
      season: seasonNumber,
      cover: poster,
      episodes,
      sourceName,
      query,
      sample,
      isAdult,
    }),
    [
      title,
      source,
      sourceId,
      year,
      type,
      anime,
      douban,
      tmdbId,
      seasonNumber,
      poster,
      episodes,
      sourceName,
      query,
      sample,
      isAdult,
    ]
  );
  const videoKey = fixKey(film);
  const fix = useTitleFix(videoKey);
  const [fixing, setFixing] = useState<{ current?: DetailData } | null>(null);
  const [found, setFound] = useState<'movie' | 'tv'>();

  let subject: Subject = {
    title,
    poster,
    doubanId: douban,
    bangumiId: anime,
    tmdbId,
    type,
    year,
    seasonNumber,
    cmsData,
    sourceId,
    source,
  };
  if (fix) {
    subject = {
      title: fix.title || title,
      poster: fix.posterPath ? getTMDBImageUrl(fix.posterPath, 'w500') : poster,
      doubanId: Number(fix.doubanId) || undefined,
      tmdbId: fix.tmdbId,
      type: fix.mediaType ?? type,
      year: fix.releaseDate?.slice(0, 4) || year,
      seasonNumber: fix.seasonNumber,
      // 沒有編號就沒有地方可以更新，直接用使用者填的
      own: fix.tmdbId || fix.doubanId ? undefined : fix,
    };
  }
  // 電影分國語、中字好幾個檔時會先猜成劇集，查到資料就照資料的
  const kind = found ?? getMediaTypeHint(subject);
  const { current } = fixing ?? {};

  return (
    <>
      <Sheet
        open={isOpen}
        onClose={onClose}
        title={
          { tv: '劇集詳情', movie: '電影詳情', none: '影片詳情' }[
            kind ?? 'none'
          ]
        }
        className={clsx('ui-fa-sheet', useDrawer && 'ui-fa-drawer')}
      >
        <Detail
          key={JSON.stringify({ ...subject, cmsData: null, videoKey })}
          {...rest}
          target={target}
          film={film}
          fixed={fixedFilm(film, fix)}
          subject={subject}
          fix={fix}
          onKind={setFound}
          onFix={(data) => setFixing({ current: data })}
          onUnfix={
            fix
              ? () => {
                  saveTitleFix(videoKey, null);
                  toast(`《${title}》換回原本的資料了`, {
                    act: '復原',
                    onAct: () => saveTitleFix(videoKey, fix),
                  });
                }
              : undefined
          }
        />
      </Sheet>
      {fixing && (
        <CorrectDialog
          isOpen
          onClose={() => setFixing(null)}
          videoKey={videoKey}
          byTitle={isByTitle(film)}
          currentTitle={fix?.title || title}
          currentVideo={{
            // 換過片的只留換過的編號，原本那部的帶回來會把它蓋掉
            tmdbId: fix ? fix.tmdbId : current?.tmdbId,
            doubanId: String((fix ? fix.doubanId : douban) || '') || undefined,
            poster: subject.poster || current?.poster,
            releaseDate: fix?.releaseDate ?? current?.releaseDate,
            overview: fix?.overview ?? current?.intro,
            voteAverage: fix?.voteAverage ?? current?.rating?.value,
            mediaType: fix?.mediaType ?? current?.mediaType ?? kind,
            seasonNumber: fix?.seasonNumber ?? current?.seasonNumber,
            seasonName: fix?.seasonName,
          }}
          source='device'
          onCorrect={() => setFixing(null)}
        />
      )}
    </>
  );
}
