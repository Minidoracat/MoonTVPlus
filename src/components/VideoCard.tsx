'use client';

import clsx from 'clsx';
import { type LucideIcon, Cloud, Ellipsis, Link, Play } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  type MouseEvent,
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useState,
  useSyncExternalStore,
} from 'react';

import '@/styles/ui/film.css';

import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import { daysUntil, dayText, isInfoSource, savedFilm } from '@/lib/film';
import { isNetdiskSource } from '@/lib/netdisk/source';
import {
  type PlayTarget,
  goPlay,
  playHref,
  recordProgress,
} from '@/lib/play-link';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import { base58Decode } from '@/lib/utils';
import type { FilmInfo } from '@/hooks/useFilmMine';
import { useLongPress } from '@/hooks/useLongPress';
import { fixKey, useTitleFix } from '@/hooks/useTitleFix';

import CardMenu from '@/components/detail/CardMenu';
import { type Extra, ExtraPanel } from '@/components/detail/extras';
import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import { Act, Bar, Btn, Pic, Rate } from '@/components/ui';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'));

export interface VideoCardProps {
  id?: string;
  source?: string;
  title?: string;
  query?: string;
  poster?: string;
  posterCaption?: string;
  episodes?: number;
  source_name?: string;
  source_names?: string[];
  year?: string;
  from:
    | 'playrecord'
    | 'favorite'
    | 'search'
    | 'douban'
    | 'tmdb'
    | 'source-search';
  currentEpisode?: number;
  /** 接著看時沿用紀錄裡的 TVBox 線路 */
  line?: string;
  douban_id?: number;
  tmdb_id?: number;
  onDelete?: () => void;
  rate?: string;
  type?: string;
  isBangumi?: boolean;
  /** 明確標記為動漫（豆瓣動漫頁、CMS 等） */
  isAnime?: boolean;
  /** CMS 分類名，用來判斷是不是動漫 */
  typeName?: string;
  isAggregate?: boolean;
  /** isAggregate 時排在最前面的那一個來源 */
  sample?: FilmInfo['sample'];
  origin?: 'vod' | 'live';
  /** 收藏的來源把這個代號換成別部片了 */
  isInvalid?: boolean;
  /** 上映日期，YYYY-MM-DD */
  releaseDate?: string;
  isUpcoming?: boolean;
  seasonNumber?: number;
  seasonName?: string;
  /** 榜單名次（Netflix 官方 Top 10 等外部榜單） */
  rank?: number;
  /** horizontal 是接著看的橫卡，按了直接播 */
  orientation?: 'vertical' | 'horizontal';
  /** 看到第幾秒 */
  playTime?: number;
  totalTime?: number;
  /** 上次看完之後多了幾集 */
  newEpisodes?: number;
  cmsData?: {
    desc?: string;
    episodes?: string[];
    episodes_titles?: string[];
  };
  onBeforeNavigate?: () => void;
  /** 短劇走直式播放頁 */
  isDuanju?: boolean;
}

export type VideoCardHandle = {
  setEpisodes: (episodes?: number) => void;
  setSourceNames: (names?: string[]) => void;
  setDoubanId: (id?: number) => void;
};

const STAR = (
  <svg viewBox='0 0 24 24' aria-hidden>
    <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
  </svg>
);
const noChange = () => () => undefined;

/** 圖角的評分，樣式由站長在後台選 */
function RateBadge({ rate }: { rate: string }) {
  const style = useSyncExternalStore(
    noChange,
    () => window.RUNTIME_CONFIG?.RATE_BADGE_STYLE ?? 'flag',
    () => 'flag'
  );
  const score = parseFloat(rate);
  let tier = 'lo';
  if (score >= 8) tier = 'hi';
  else if (!(score < 6.5)) tier = 'mid';
  if (style === 'default') return <span className='ui-fa-rb'>{rate}</span>;
  if (style === 'medal') {
    return (
      <span className={`mtv-rate mtv-rate-medal ${tier}`}>
        <span className='mtv-rate-ribbons'>
          <i className='l' />
          <i className='r' />
        </span>
        <span className='mtv-rate-disc'>
          <span className='mtv-rate-stars'>
            <span className='srow'>{STAR}</span>
            <span className='srow'>
              {STAR}
              {STAR}
            </span>
          </span>
          {rate}
        </span>
      </span>
    );
  }
  return (
    <span className={`mtv-rate mtv-rate-flag ${tier}`}>
      <span className='mtv-rate-stars'>
        {STAR}
        {STAR}
        {STAR}
      </span>
      {rate}
    </span>
  );
}

/** 給的值會跟著上層換，也可以從外面直接改（搜尋頁一邊找一邊補） */
const useSynced = <T,>(value: T) => {
  const state = useState(value);
  const [, set] = state;
  useEffect(() => set(value), [set, value]);
  return state;
};

const VideoCard = forwardRef<VideoCardHandle, VideoCardProps>(
  function VideoCard(props, ref) {
    const { id, source, title = '', poster = '', year, type, from } = props;
    const { orientation, origin, posterCaption, releaseDate, rank } = props;
    const { currentEpisode, isAggregate, isDuanju, onBeforeNavigate } = props;
    const router = useRouter();
    // 觀影室裡的短劇走一般播放頁，直式播放頁不能同步
    const inRoom = !!useWatchRoomContextSafe()?.currentRoom;
    const [episodes, setEpisodes] = useSynced(props.episodes);
    const [sourceNames, setSourceNames] = useSynced(props.source_names);
    const [doubanId, setDoubanId] = useSynced(props.douban_id);
    useImperativeHandle(
      ref,
      () => ({ setEpisodes, setSourceNames, setDoubanId }),
      [setEpisodes, setSourceNames, setDoubanId]
    );
    const [open, setOpen] = useState<'menu' | 'detail' | 'extra' | null>(null);
    const [extra, setExtra] = useState<Extra | null>(null);
    const close = () => setOpen(null);

    const live = origin === 'live';
    const direct = source === 'directplay';
    const upcoming = !!props.isUpcoming;
    const invalid = from === 'favorite' && !!props.isInvalid;
    const horizontal = orientation === 'horizontal';

    const film: FilmInfo = {
      title,
      source,
      id,
      year,
      type,
      doubanId,
      tmdbId: props.tmdb_id,
      isBangumi: props.isBangumi,
      season: props.seasonNumber,
      cover: poster,
      episodes,
      sourceName: props.source_name,
      query: props.query,
      sample: props.sample,
      // 收藏裡還沒有來源的片，代號其實是資料站的編號
      ...(isInfoSource(source) && {
        source: undefined,
        id: undefined,
        ...savedFilm(`${source}+${id}`, {
          title,
          year: year ?? '',
          total_episodes: episodes ?? 0,
        }),
      }),
    };
    const fix = useTitleFix(fixKey(film));
    const name = fix?.title || title;
    const cover = fix?.posterPath ? getTMDBImageUrl(fix.posterPath) : poster;
    const fixedYear = fix?.releaseDate?.slice(0, 4) || year;

    const byTitle = from === 'douban' || from === 'tmdb' || invalid;
    const target: PlayTarget = {
      title,
      source: byTitle ? undefined : film.source,
      id: byTitle ? undefined : film.id,
      year,
      type,
      query: props.query,
      // 照片名去找的，換過正確的片就找換過的那部
      ...(byTitle &&
        fix && {
          title: name,
          year: fixedYear,
          type: fix.mediaType || type,
          query: undefined,
        }),
      prefer: isAggregate,
      origin,
      line: from === 'playrecord' ? props.line : undefined,
      isDuanju,
    };
    const play = (to = target) => {
      setOpen(null);
      onBeforeNavigate?.();
      goPlay(router, playHref(to, inRoom));
    };

    // 直播、貼網址播放的沒有資料可看；接著看的橫卡和短劇按了就是要看
    const hasDetail = !live && !direct;
    const plays = horizontal || invalid || isDuanju || !hasDetail;
    const isAnime = !!(
      film.isBangumi ||
      props.isAnime ||
      isAnimeCategoryText(props.typeName)
    );
    const activate = () => (plays ? play() : setOpen('detail'));
    const press = useLongPress({
      onLongPress: () => setOpen('menu'),
      onClick: activate,
    });

    const days = upcoming ? daysUntil(releaseDate) : null;
    let flag = '';
    if (invalid) flag = '來源沒了';
    else if (live) flag = '直播';
    else if (days !== null && days > 0) flag = `還有 ${days} 天`;
    else if (days !== null) flag = days ? '已經上映' : '今天上映';
    else if (rank) flag = `第 ${rank} 名`;
    else if (props.newEpisodes) flag = `多了 ${props.newEpisodes} 集`;

    const score = fix ? fix.voteAverage?.toFixed(1) : props.rate;
    const rate = Number(score) > 0 ? score : undefined;
    const sources = isAggregate ? new Set(sourceNames).size : 0;
    const showSource = ['playrecord', 'favorite', 'search'].includes(from);
    let count = '';
    if (episodes && episodes > 1) {
      count = currentEpisode
        ? `看到第 ${currentEpisode} 集`
        : `共 ${episodes} 集`;
    } else if (episodes === 1 && type !== 'tv') {
      count = '電影';
    }
    let facts = [
      upcoming && releaseDate ? `${dayText(releaseDate)}上映` : undefined,
      upcoming ? undefined : fixedYear?.match(/\d{4}/)?.[0],
      props.seasonName ||
        (props.seasonNumber ? `第 ${props.seasonNumber} 季` : undefined),
      count,
      sources ? `${sources} 個來源` : undefined,
      showSource && !props.cmsData && !sources ? props.source_name : undefined,
    ];
    if (posterCaption) facts = [posterCaption];
    if (invalid) facts = ['按一下重新找'];
    if (live) facts = [props.source_name];
    const progress = recordProgress({
      title,
      source_name: '',
      year: '',
      cover: '',
      save_time: 0,
      index: currentEpisode ?? 1,
      total_episodes: episodes ?? 1,
      play_time: props.playTime ?? 0,
      total_time: props.totalTime ?? 0,
      origin,
    });
    if (horizontal && !live) facts = [progress.episode, progress.left];

    let link = '';
    if (direct && id) {
      try {
        link = base58Decode(id);
      } catch {
        // 代號不是網址就只寫片名
      }
      if (!horizontal) facts = [link];
    }
    const shown = facts.filter(Boolean);
    // 首頁那排和別的海報放一起，維持 2:3
    const tall = isDuanju && from === 'source-search' ? 'q' : 'p';
    let Blank: LucideIcon | null = null;
    if (direct) Blank = Link;
    else if (!cover && isNetdiskSource(source)) Blank = Cloud;

    return (
      <>
        <div
          {...press}
          className={clsx(
            horizontal ? 'ui-rc' : 'ui-pc',
            'ui-fa-vc',
            live && 'ui-fa-lv'
          )}
          onContextMenu={(event: MouseEvent) => {
            event.preventDefault();
            setOpen('menu');
          }}
          onDragStart={(event) => event.preventDefault()}
        >
          <Act
            className='ui-fa-vk'
            href={plays ? playHref(target, inRoom) : undefined}
            aria-haspopup={plays ? undefined : 'dialog'}
            title={link || undefined}
            onClick={(event) => {
              // Ctrl、⌘ 加點擊照瀏覽器的習慣開新分頁
              if (plays && (event.ctrlKey || event.metaKey || event.shiftKey)) {
                return;
              }
              event.preventDefault();
              activate();
            }}
          >
            <Pic src={cover} kind={horizontal ? 'b' : tall}>
              {Blank && (
                <span className='ui-fa-bk'>
                  <Blank className='ui-ic' aria-hidden />
                </span>
              )}
              {flag && <em className='ui-flag ui-num'>{flag}</em>}
              {rate && !flag && !horizontal && <RateBadge rate={rate} />}
              {horizontal && (
                <span className='ui-go'>
                  <Play className='ui-ic' aria-hidden />
                </span>
              )}
            </Pic>
            {horizontal && <Bar value={progress.progress} label='已看進度' />}
            <span className='ui-tx'>
              <b>{name}</b>
              {(shown.length > 0 || (rate && flag)) && (
                <small className='ui-num'>
                  {rate && flag && <Rate value={rate} />}
                  {shown.map((text) => (
                    <span key={text}>{text}</span>
                  ))}
                </small>
              )}
            </span>
          </Act>
          <Btn
            sm
            className='ui-fa-vm'
            icon={Ellipsis}
            data-button
            aria-label={`${name}的更多動作`}
            onClick={() => setOpen('menu')}
          >
            更多
          </Btn>
        </div>

        {open === 'menu' && (
          <CardMenu
            film={film}
            name={name}
            sub={shown.join('　')}
            target={target}
            inRoom={inRoom}
            live={live}
            upcoming={upcoming}
            invalid={invalid}
            hasDetail={hasDetail}
            isAnime={isAnime}
            onClose={close}
            onPlay={play}
            onDetail={() => setOpen('detail')}
            onExtra={(kind) => {
              setExtra(kind);
              setOpen('extra');
            }}
            onRemoved={props.onDelete}
            onBeforeNavigate={onBeforeNavigate}
          />
        )}
        {extra && (
          <ExtraPanel
            kind={extra}
            open={open === 'extra'}
            film={film}
            currentEpisode={from === 'playrecord' ? currentEpisode : undefined}
            onClose={close}
          />
        )}
        {open === 'detail' && (
          <LazyPanelBoundary>
            <DetailPanel
              isOpen
              onClose={close}
              title={title}
              poster={poster}
              doubanId={film.isBangumi ? undefined : film.doubanId}
              bangumiId={film.isBangumi ? film.doubanId : undefined}
              isBangumi={film.isBangumi}
              tmdbId={film.tmdbId}
              type={film.type as 'movie' | 'tv' | undefined}
              isAnime={isAnime}
              releaseDate={upcoming ? releaseDate : undefined}
              year={year}
              seasonNumber={film.season}
              currentEpisode={currentEpisode}
              episodes={episodes}
              cmsData={props.cmsData}
              sourceId={film.id}
              source={film.source}
              sourceName={props.source_name}
              sample={props.sample}
              target={target}
              onPlay={() => play()}
              onBeforePlay={onBeforeNavigate}
              onRecordRemoved={props.onDelete}
            />
          </LazyPanelBoundary>
        )}
      </>
    );
  }
);

export default memo(VideoCard);
