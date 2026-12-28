'use client';

import clsx from 'clsx';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Ellipsis,
  Film,
  Heart,
  ListVideo,
  LoaderCircle,
  Maximize,
  Minimize,
  Play,
  RefreshCw,
  Replace,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import React, {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/play.css';

import {
  deleteFavorite,
  generateStorageKey,
  getAllPlayRecords,
  isFavorited,
  saveFavorite,
  savePlayRecord,
} from '@/lib/db.client';
import { canUseServer } from '@/lib/downloads';
import {
  buildEpisodeProgressContentKey,
  loadAllLocalEpisodeProgressRecords,
  loadLocalEpisodeProgressRecord,
  saveLocalEpisodeProgress,
} from '@/lib/episode-progress';
import {
  createAdFilteringHlsLoader,
  loadCustomAdFilterCode,
} from '@/lib/hls-ad-filter.client';
import { seiFixLoader } from '@/lib/hls-sei-fix';
import { goBack } from '@/lib/layers';
import { resumeSpot } from '@/lib/play-link';
import {
  type Watched,
  compareSources,
  speedKBps,
  watchedState,
} from '@/lib/play-panel';
import {
  appendSpecialSourceParam,
  searchHref,
} from '@/lib/special-source.client';
import type { SearchResult, SourceVideoInfo } from '@/lib/types';
import { getVideoResolutionFromM3u8 } from '@/lib/utils';

import DownloadEpisodeSelector from '@/components/DownloadEpisodeSelector';
import PageLayout from '@/components/PageLayout';
import PlayerNotice from '@/components/play/PlayerNotice';
import SourceList, { type SourceRow } from '@/components/SourceList';
import { Btn, Empty, Sheet, Skel, toast, Tool } from '@/components/ui';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import { useDownload } from '@/contexts/DownloadContext';

import { AboutSheet, Episodes, MoreSheet, Recommends } from './panels';

/** 舊版 Safari 的全螢幕要加 webkit */
type WebkitDocument = Document & {
  webkitFullscreenElement?: Element;
  webkitExitFullscreen?: () => Promise<void> | undefined;
};
type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | undefined;
};

const sourceKey = (item: SearchResult) => `${item.source}-${item.id}`;
/** 自己的影片庫沒有公開網址，不用測速度 */
const isTestable = (item: SearchResult) =>
  /^https?:/i.test(item.episodes?.[0] || '');

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}
/* 停在结尾附近的都当作「这集看完了」→ 从头开始，其余回到上次的位置。
   阈值不能只留几秒：手动划走时往往停在离结尾十几秒的地方，续播过去播一会儿
   就 ended、又自动跳到下一集（用户报过「切回上一集又跳走」）。
   最后 10%（至少 6 秒）都算看完。 */
function tailResumeTime(playTime: number, totalTime: number): number {
  if (!(playTime > 1)) return 0;
  if (totalTime > 0 && playTime >= totalTime - Math.max(6, totalTime * 0.1)) return 0;
  return playTime;
}

/* 该集应该从哪一秒续播（读分集进度记录）。 */
function resumeTimeFor(contentKey: string | null, episodeIndex: number): number {
  const rec = loadLocalEpisodeProgressRecord(contentKey, episodeIndex);
  if (!rec) return 0;
  return tailResumeTime(rec.playTime, rec.totalTime);
}

// 需要走 hls.js 的地址：直链 m3u8，以及本项目的两个代理
const HLS_RE = /\.m3u8(\?|$)|\/api\/proxy\/vod\/m3u8|\/api\/proxy-m3u8/i;

/* 一集 = 一层占满屏的 <video>。自己管 hls 实例，不做任何 UI。
   shouldPlay 由父组件按「当前集 / 正在滑入的下一集」决定。
   源地址优先浏览器直连（广告在 loader 里客户端过滤，跟 play 页一致）；
   直接連不上（跨站不給、對方挑連線的地方）時自動改由伺服器轉播。 */
function EpisodeSlide({
  ep,
  url,
  proxyUrl,
  adFilter,
  source,
  relayRef,
  customCodeRef,
  shouldPlay,
  speed,
  register,
  onFatal,
}: {
  ep: number;
  url: string;
  proxyUrl?: string;
  adFilter: boolean;
  source: string;
  /** 直接連不上的來源；之後的集數就不用再等一次 */
  relayRef: React.MutableRefObject<string>;
  customCodeRef: React.MutableRefObject<string>;
  shouldPlay: boolean;
  speed: number;
  register: (ep: number, el: HTMLVideoElement | null) => void;
  onFatal: () => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<any>(null);
  const playRef = useRef(shouldPlay);
  playRef.current = shouldPlay;
  const [activeUrl, setActiveUrl] = useState(url);

  // 源地址变了（换源/换集）就重置
  useEffect(() => {
    setActiveUrl((relayRef.current === source && proxyUrl) || url);
  }, [url, proxyUrl, source, relayRef]);

  useEffect(() => {
    register(ep, ref.current);
    return () => register(ep, null);
  }, [ep, register]);

  // 装载播放源
  useEffect(() => {
    const video = ref.current;
    if (!video || !activeUrl) return;
    let cancelled = false;
    let hls: any = null;

    // 致命错误：能退代理就退，否则报错
    const handleFatal = () => {
      if (!cancelled && proxyUrl && activeUrl !== proxyUrl) {
        if (video.readyState === 0) relayRef.current = source;
        setActiveUrl(proxyUrl);
        return true;
      }
      return false;
    };

    (async () => {
      if (HLS_RE.test(activeUrl)) {
        const { default: Hls } = await import('hls.js');
        if (cancelled) return;
        if (Hls.isSupported()) {
          const loader = adFilter
            ? createAdFilteringHlsLoader(
                Hls,
                () => source,
                () => customCodeRef.current
              )
            : undefined;
          hls = new Hls({
            maxBufferLength: 30,
            ...(loader ? { loader: loader as any } : {}),
            fLoader: seiFixLoader(Hls),
          });
          hlsRef.current = hls;
          hls.on(Hls.Events.ERROR, (_e: unknown, data: { fatal?: boolean }) => {
            if (data?.fatal && !handleFatal()) onFatal();
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (playRef.current) video.play().catch(() => undefined);
          });
          hls.loadSource(activeUrl);
          hls.attachMedia(video);
          return;
        }
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = activeUrl;
          if (playRef.current) video.play().catch(() => undefined);
          return;
        }
        onFatal();
        return;
      }
      video.src = activeUrl;
      if (playRef.current) video.play().catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      if (hls) {
        try {
          hls.destroy();
        } catch {
          /* noop */
        }
      }
      hlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl, adFilter, source, proxyUrl]);

  // 起播/暂停 + 倍速
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    try {
      video.playbackRate = speed;
    } catch {
      /* noop */
    }
    if (shouldPlay) video.play().catch(() => undefined);
    else video.pause();
  }, [shouldPlay, speed]);

  return (
    <video
      ref={ref}
      playsInline
      preload='auto'
      {...({ 'webkit-playsinline': 'true' } as Record<string, string>)}
    />
  );
}

function DuanjuPlayClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addDownloadTask } = useDownload();
  const watchRoomContext = useWatchRoomContextSafe();

  const sourceParam = searchParams.get('source') || '';
  const idParam = searchParams.get('id') || '';
  const titleParam = searchParams.get('title') || '';
  const yearParam = searchParams.get('year') || '';
  const fileNameParam = searchParams.get('fileName') || '';
  const episodeParam = searchParams.get('episode');
  const specialParam = searchParams.get('special') || '';

  const [detail, setDetail] = useState<SearchResult | null>(null);
  const [episodeIndex, setEpisodeIndex] = useState(0);
  const [preplay, setPreplay] = useState<number | null>(null);
  const [videoTick, setVideoTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [playing, setPlaying] = useState(true);
  /** 播不出來的集數。前後兩集會先載入，壞掉時還沒輪到它 */
  const [broken, setBroken] = useState<number[]>([]);
  /** 加一就把播放器整個重開 */
  const [attempt, setAttempt] = useState(0);
  const [fav, setFav] = useState(false);
  /** 只看畫面 */
  const [clean, setClean] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  // 去广告：跟 play 页的「去广告」设置共用同一个键（localStorage: enable_blockad，默认开）。
  // 不是本页私有的开关，两页改一处另一处跟着变。
  const [adFilter, setAdFilter] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('enable_blockad');
      if (v !== null) return v === 'true';
    }
    return true;
  });
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('enable_blockad', String(adFilter));
    }
  }, [adFilter]);
  const [panel, setPanel] = useState<
    '' | 'episodes' | 'sources' | 'more' | 'about' | 'download'
  >('');
  const closePanel = useCallback(() => setPanel(''), []);

  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seeking, setSeeking] = useState(false);
  const [seekRatio, setSeekRatio] = useState(0);
  // 时长还没出来就拖动时：把比例记下来，等 loadedmetadata 再定位。
  // 否则松手那一刻 duration 还是 0，进度条会弹回开头，等元数据到了才被顶到续播点。
  const [pendingSeekRatio, setPendingSeekRatio] = useState<number | null>(null);
  // 当前集还没到可播状态（首次加载 / 卡顿缓冲）时给加载指示
  const [videoLoading, setVideoLoading] = useState(true);
  // 当前集画面的宽高比（0 = 还不知道）。短剧不全是竖的，有些源是横屏的。
  const [videoAr, setVideoAr] = useState(0);

  const [sources, setSources] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(true);
  const [searchFailed, setSearchFailed] = useState(false);
  const [srcInfo, setSrcInfo] = useState<Record<string, SourceVideoInfo>>({});
  /** 排隊等測試的來源 */
  const [testing, setTesting] = useState<string[]>([]);
  const [recs, setRecs] = useState<SearchResult[]>([]);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const relayRef = useRef('');
  const videoRefs = useRef<Record<number, HTMLVideoElement | null>>({});
  const animatingRef = useRef(false);
  const resetNoAnimRef = useRef(false);
  const preplayRef = useRef<number | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startY: number;
    moved: boolean;
    skip: boolean;
  }>({
    active: false,
    startY: 0,
    moved: false,
    skip: false,
  });
  const seekRef = useRef<HTMLDivElement | null>(null);

  const detailRef = useRef<SearchResult | null>(null);
  const episodeIndexRef = useRef(0);
  const pendingSeekRef = useRef(0);
  const pendingSeekRatioRef = useRef<number | null>(null);
  // 拖动/续播落点：视频真正到位前把进度条锁在这个位置。
  // 加载中设了 currentTime 不会马上有 timeupdate，条子会被上一次的 time 拉回原位，
  // 等数据到了才跳过去；锁住就不会来回跳。
  const seekTargetRef = useRef<{ t: number; until: number } | null>(null);
  /** 測過或正在測的來源 */
  const measuredRef = useRef(new Set<string>());
  const customAdFilterCodeRef = useRef('');

  // 后台配置的自定义去广告代码：取一次，供 hls loader 每次请求读取
  useEffect(() => {
    let alive = true;
    void loadCustomAdFilterCode().then((code) => {
      if (alive) customAdFilterCodeRef.current = code;
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);
  useEffect(() => {
    episodeIndexRef.current = episodeIndex;
  }, [episodeIndex]);

  /* 跳到 t：立刻把进度条按到位，并锁住直到视频真的到了附近（或 8 秒超时放弃）。
     加载中 currentTime 设下去不会马上回 timeupdate，光等事件条子会先弹回旧位置。 */
  const commitSeek = useCallback((t: number) => {
    seekTargetRef.current = { t, until: Date.now() + 8000 };
    setTime(t);
  }, []);

  const progressKey = useMemo(
    () =>
      detail
        ? buildEpisodeProgressContentKey({
            doubanId: detail.douban_id,
            tmdbId: detail.tmdb_id,
            title: detail.title,
            year: detail.year,
            searchType: 'tv',
          })
        : null,
    [detail]
  );

  /* ---------- 1. 拉详情 ---------- */
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!sourceParam || !idParam) {
      setError('網址少了一段，不知道要播哪一部短劇。');
      setLoading(false);
      return;
    }
    setError('');
    setLoading(true);
    setPanel('');
    setDetail(null);
    setSources([]);
    setSearching(true);
    setBroken([]);
    setTime(0);
    setDuration(0);
    let cancelled = false;
    (async () => {
      try {
        let url = appendSpecialSourceParam(
          `/api/source-detail?source=${encodeURIComponent(sourceParam)}&id=${encodeURIComponent(idParam)}&title=${encodeURIComponent(titleParam)}`
        );
        if (fileNameParam) url += `&fileName=${encodeURIComponent(fileNameParam)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error();
        const data = (await res.json()) as SearchResult;
        if (cancelled) return;
        if (!data || !Array.isArray(data.episodes) || data.episodes.length === 0) {
          throw new Error();
        }
        setDetail(data);
        setSources([data]);

        const contentTypeKey = buildEpisodeProgressContentKey({
          doubanId: data.douban_id,
          tmdbId: data.tmdb_id,
          title: data.title,
          year: data.year,
          searchType: 'tv',
        });

        // 初始集数：只有 URL 显式带了 episode（换源/指定集跳转）才算指定，
        // 否则回上次观看记录。注意不能用 Number(episodeParam) 直接判断——
        // 参数缺失时 Number(null)===0，会把「没指定」误判成「指定第 1 集」。
        let startIndex = 0;
        let startTime = 0;
        const forced =
          episodeParam !== null && episodeParam !== '' ? Number(episodeParam) : NaN;
        if (Number.isFinite(forced) && forced >= 0) {
          startIndex = Math.min(forced, data.episodes.length - 1);
          startTime = resumeTimeFor(contentTypeKey, startIndex);
        } else {
          try {
            const records = await getAllPlayRecords();
            const rec = records[generateStorageKey(data.source, data.id)];
            if (rec && rec.index >= 1 && rec.index <= data.episodes.length) {
              // 看完的接下一集，和卡片、選單上寫的一樣
              const spot = resumeSpot(
                { ...rec, is_duanju: true },
                data.episodes.length
              );
              startIndex = spot.index;
              // 全局记录也可能停在结尾附近，同样按「看完」规则从头开始
              startTime = spot.done
                ? 0
                : tailResumeTime(rec.play_time || 0, rec.total_time || 0);
            }
          } catch {
            /* 忽略 */
          }
          if (!startTime) startTime = resumeTimeFor(contentTypeKey, startIndex);
        }
        pendingSeekRef.current = startTime > 2 ? startTime : 0;
        setEpisodeIndex(startIndex);
        // 触发当前集 video 重新绑定，好把续播位置应用上去
        setVideoTick((t) => t + 1);

        // 收藏态
        try {
          setFav(await isFavorited(data.source, data.id));
        } catch {
          /* 忽略 */
        }
      } catch {
        if (!cancelled) {
          setError('這個來源現在連不上，或已經沒有這一部了。');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceParam, idParam, titleParam, fileNameParam, episodeParam, reload]);

  /* ---------- 2. 解析每一集的播放地址 ----------
     与 play 页内联播放的地址映射保持一致：
     - directplay：域名只能服务端拉，走 /api/proxy-m3u8
     - proxyMode 源：走 /api/proxy/vod/m3u8
     - 普通采集源：浏览器直连原始 m3u8（去广告由 hls.js loader 客户端做），
       直接連不上時改走 proxyMode 那條（清單和片段都經過伺服器）
     之前把普通源也一律塞进服务端代理，导致服务端拉不到的源在竖屏页播不了。 */
  const resolvedSources = useMemo(() => {
    const total = detail?.episodes?.length || 0;
    const out: Array<{ src: string; proxy?: string }> = [];
    const envToken = (process.env.NEXT_PUBLIC_PROXY_M3U8_TOKEN || '').trim();
    const tokenParam = envToken ? `&token=${encodeURIComponent(envToken)}` : '';
    const adblockParam = adFilter ? '' : '&adblock=false';
    for (let i = 0; i < total; i++) {
      const raw = detail?.episodes?.[i] || '';
      let src = raw;
      let proxy: string | undefined;
      if (raw && detail && /^https?:/i.test(raw)) {
        const isM3u8 =
          /\.m3u/i.test(raw) ||
          !/\.(mp4|flv|webm|mkv|avi|mov)(\?.*)?$/i.test(raw);
        if (detail.source === 'directplay' && isM3u8) {
          src = `/api/proxy-m3u8?url=${encodeURIComponent(raw)}&source=directplay${tokenParam}${adblockParam}`;
        } else if (isM3u8) {
          const relay = `/api/proxy/vod/m3u8?url=${encodeURIComponent(raw)}&source=${encodeURIComponent(detail.source)}`;
          if (detail.proxyMode) src = relay;
          else proxy = relay;
        }
      }
      out.push({ src, proxy });
    }
    return out;
  }, [detail, adFilter]);

  /* ---------- 3. 竖排轨道：按 -当前集*100% 平移，拖动时叠加手指位移 ---------- */
  const setTrack = useCallback((i: number, dx: number, animate: boolean) => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate ? 'transform 300ms cubic-bezier(.2,.8,.25,1)' : 'none';
    el.style.transform = `translateY(calc(${-i * 100}% + ${dx}px))`;
  }, []);

  const setTrackEl = useCallback((el: HTMLDivElement | null) => {
    trackRef.current = el;
    if (el) {
      el.style.transition = 'none';
      el.style.transform = `translateY(calc(${-episodeIndexRef.current * 100}% + 0px))`;
    }
  }, []);

  useEffect(() => {
    const onResize = () => {
      if (animatingRef.current || dragRef.current.active) return;
      setTrack(episodeIndexRef.current, 0, false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [setTrack]);

  const registerVideo = useCallback((ep: number, el: HTMLVideoElement | null) => {
    if (el) videoRefs.current[ep] = el;
    else delete videoRefs.current[ep];
    setVideoTick((t) => t + 1);
  }, []);

  /* ---------- 4. 进度保存 ---------- */
  const saveCurrentProgress = useCallback(() => {
    const d = detailRef.current;
    const v = videoRefs.current[episodeIndexRef.current];
    if (!d || !v) return;
    const t = v.currentTime || 0;
    const total = v.duration || 0;
    if (!(t > 1) || !(total > 0)) return;
    const key = buildEpisodeProgressContentKey({
      doubanId: d.douban_id,
      tmdbId: d.tmdb_id,
      title: d.title,
      year: d.year,
      searchType: 'tv',
    });
    const idx = episodeIndexRef.current;
    saveLocalEpisodeProgress(key, idx, t, total);
    void savePlayRecord(d.source, d.id, {
      title: d.title,
      source_name: d.source_name,
      cover: d.poster,
      year: d.year,
      index: idx + 1,
      total_episodes: d.episodes?.length || 0,
      play_time: t,
      total_time: total,
      save_time: Date.now(),
      search_title: titleParam || d.title,
      is_duanju: true,
    });
  }, [titleParam]);

  useEffect(() => {
    const timer = setInterval(() => saveCurrentProgress(), 5000);
    const onHide = () => saveCurrentProgress();
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', onHide);
      document.removeEventListener('visibilitychange', onHide);
      onHide();
    };
  }, [saveCurrentProgress]);

  /* ---------- 5. 切集：相邻集滑动过渡，远端跳转直接定位 ---------- */
  const goEpisode = useCallback(
    (next: number) => {
      const d = detailRef.current;
      if (!d || !d.episodes) return;
      if (animatingRef.current) return;
      const total = d.episodes.length;
      const from = episodeIndexRef.current;
      const to = Math.max(0, Math.min(total - 1, next));
      if (to === from) return;

      const key = buildEpisodeProgressContentKey({
        doubanId: d.douban_id,
        tmdbId: d.tmdb_id,
        title: d.title,
        year: d.year,
        searchType: 'tv',
      });
      saveCurrentProgress();
      pendingSeekRef.current = resumeTimeFor(key, to);
      pendingSeekRatioRef.current = null;
      setPendingSeekRatio(null);
      seekTargetRef.current = null;

      const h = trackRef.current?.clientHeight || window.innerHeight;

      if (Math.abs(to - from) !== 1) {
        // 选集抽屉直接跳集：不做滑动
        resetNoAnimRef.current = true;
        setEpisodeIndex(to);
        return;
      }

      // 相邻集：目标集先起播，滑到位再提交
      const dir = to > from ? 1 : -1;
      animatingRef.current = true;
      preplayRef.current = to;
      setPreplay(to);
      setTrack(from, dir * -h, true);
      window.setTimeout(() => {
        resetNoAnimRef.current = true;
        preplayRef.current = null;
        setPreplay(null);
        setEpisodeIndex(to);
        animatingRef.current = false;
      }, 300);
    },
    [saveCurrentProgress, setTrack]
  );
  const goEpisodeRef = useRef(goEpisode);
  useEffect(() => {
    goEpisodeRef.current = goEpisode;
  }, [goEpisode]);

  // 集号变化后把轨道对到该集（这一帧关掉过渡：动画收尾时正好落在此处，不会闪）
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = `translateY(calc(${-episodeIndex * 100}% + 0px))`;
    resetNoAnimRef.current = false;
    requestAnimationFrame(() => {
      if (trackRef.current) {
        trackRef.current.style.transition = 'transform 300ms cubic-bezier(.2,.8,.25,1)';
      }
    });
  }, [episodeIndex]);

  // 当前集的 video：绑事件 / 应用续播 / 同步进度与播放态
  useEffect(() => {
    const v = videoRefs.current[episodeIndex];
    if (!v) return;
    const boundAt = Date.now();
    const seekTo = (t: number) => {
      try {
        v.currentTime = t;
      } catch {
        /* noop */
      }
      commitSeek(t);
    };
    const applyResume = () => {
      // 加载中拖过的位置优先于续播点：用户明确指到哪儿就去哪儿
      const ratio = pendingSeekRatioRef.current;
      if (ratio != null && Number.isFinite(v.duration) && v.duration > 0) {
        pendingSeekRatioRef.current = null;
        setPendingSeekRatio(null);
        seekTo(ratio * v.duration);
        return;
      }
      const target = pendingSeekRef.current;
      if (target > 1) {
        pendingSeekRef.current = 0;
        if (Number.isFinite(v.duration) && target < v.duration) seekTo(target);
      }
    };
    const onTime = () => {
      const now = v.currentTime || 0;
      const lock = seekTargetRef.current;
      // 锁着的时候：视频到了落点附近（或超时）就解开跟随，否则保持落点不动
      if (lock) {
        if (Math.abs(now - lock.t) <= 1 || Date.now() > lock.until) {
          seekTargetRef.current = null;
          setTime(now);
        }
      } else {
        setTime(now);
      }
      setDuration(v.duration || 0);
    };
    // 画面比例会决定「机位框」多宽（竖屏 9:16 / 横屏按视频自己），
    // HLS 中途切码率也可能换分辨率，所以 resize 也要跟着更新
    const syncAr = () => {
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        setVideoAr(v.videoWidth / v.videoHeight);
      }
    };
    const onMeta = () => {
      setDuration(v.duration || 0);
      syncAr();
      applyResume();
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    // 加载指示：等 waiting 亮、能播了灭。readyState 已经够的（划回来的一集）不闪。
    // 能播时再对一次落点：加载期间设的 currentTime 可能被 hls 起播冲掉。
    const onWaiting = () => setVideoLoading(true);
    const onError = () => {
      setVideoLoading(false);
      // hls.js 會自己重試，失敗時另外通知；直接播的影片出錯就是播不了
      if (!v.currentSrc.startsWith('blob:')) markBroken(episodeIndex);
    };
    const onReady = () => {
      setVideoLoading(false);
      const lock = seekTargetRef.current;
      if (
        lock &&
        Number.isFinite(v.duration) &&
        v.duration > 0 &&
        Math.abs((v.currentTime || 0) - lock.t) > 1
      ) {
        try {
          v.currentTime = lock.t;
        } catch {
          /* noop */
        }
      }
    };
    const onEnded = () => {
      setVideoLoading(false);
      const total = detailRef.current?.episodes?.length || 0;
      // 刚切到这一集就 ended（多半是划回上一集时它的播放头还停在末尾）：
      // 从头重播，别顺延下一集，否则看起来就是「切回去又跳走」。
      if (Date.now() - boundAt < 1500) {
        try {
          v.currentTime = 0;
        } catch {
          /* noop */
        }
        v.play().catch(() => undefined);
        return;
      }
      if (episodeIndexRef.current < total - 1) {
        // 先把「看到末尾」记下来，再把这一集的播放头挪回开头，
        // 否则划回来时会停在末尾、一播就 again ended 又跳下一集
        saveCurrentProgress();
        try {
          v.currentTime = 0;
        } catch {
          /* noop */
        }
        goEpisodeRef.current(episodeIndexRef.current + 1);
      } else {
        setPlaying(false);
      }
    };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('resize', syncAr);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onEnded);
    v.addEventListener('waiting', onWaiting);
    v.addEventListener('playing', onReady);
    v.addEventListener('canplay', onReady);
    v.addEventListener('error', onError);
    setTime(seekTargetRef.current?.t ?? v.currentTime ?? 0);
    setDuration(v.duration || 0);
    setPlaying(!v.paused);
    setVideoLoading(v.readyState < 3);
    if (v.readyState >= 1) onMeta();
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('resize', syncAr);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('waiting', onWaiting);
      v.removeEventListener('playing', onReady);
      v.removeEventListener('canplay', onReady);
      v.removeEventListener('error', onError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodeIndex, videoTick]);

  // 每一集各有自己的播放器，換到哪一集音量都一樣
  useEffect(() => {
    Object.values(videoRefs.current).forEach((v) => {
      if (v) Object.assign(v, { volume, muted });
    });
  }, [volume, muted, videoTick]);

  // 播放控制：当前集 + 正滑入的一集 播放，其余暂停
  useEffect(() => {
    const total = detailRef.current?.episodes?.length || 0;
    Object.keys(videoRefs.current).forEach((k) => {
      const ep = Number(k);
      const v = videoRefs.current[ep];
      if (!v) return;
      if ((ep === episodeIndex || ep === preplay) && ep >= 0 && ep < total) {
        // 已经播到末尾的（含刚 ended 被划回来的）从头开始，否则会一 play 就 ended
        if (
          v.ended ||
          (Number.isFinite(v.duration) &&
            v.duration > 0 &&
            v.currentTime >= v.duration - 1.5)
        ) {
          try {
            v.currentTime = 0;
          } catch {
            /* noop */
          }
        }
        try {
          v.playbackRate = speed;
        } catch {
          /* noop */
        }
        v.play().catch(() => undefined);
      } else {
        v.pause();
      }
    });
  }, [episodeIndex, preplay, speed, videoTick]);

  /* ---------- 5. 其它源（换源）与推荐 ---------- */
  const searchTitle = titleParam || detail?.title || '';
  const [searchTry, setSearchTry] = useState(0);
  useEffect(() => {
    // 這個來源打不開時也要找，才有別的可以換
    if ((!detail && !error) || !searchTitle) return;
    let cancelled = false;
    const name = detail?.title || searchTitle;
    setSearching(true);
    setSearchFailed(false);
    (async () => {
      try {
        const res = await fetch(
          appendSpecialSourceParam(`/api/search?q=${encodeURIComponent(searchTitle)}`)
        );
        if (!res.ok) throw new Error();
        const data = await res.json();
        const list: SearchResult[] = Array.isArray(data?.results) ? data.results : [];
        if (cancelled) return;
        const related = list.filter(
          (r) =>
            r.episodes?.length > 0 &&
            !(r.source === sourceParam && r.id === idParam) &&
            (r.title.includes(name) || name.includes(r.title))
        );
        setSources(detail ? [detail, ...related] : related);
      } catch {
        // 保留当前源
        if (!cancelled) setSearchFailed(true);
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail, error, searchTitle, searchTry, sourceParam, idParam]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/duanju/recommends');
        if (!res.ok) return;
        const data = await res.json();
        const list: SearchResult[] = Array.isArray(data?.data) ? data.data : [];
        if (cancelled) return;
        setRecs(list.filter((r) => !(r.source === sourceParam && r.id === idParam)).slice(0, 9));
      } catch {
        /* 忽略 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceParam, idParam]);

  /* 逐个源跑测速（并发 3），像 play 页那样 */
  const measureSources = useCallback(async (list: SearchResult[]) => {
    const queue = list.filter(isTestable);
    const keys = queue.map(sourceKey);
    keys.forEach((key) => measuredRef.current.add(key));
    setTesting((prev) => [...prev, ...keys]);
    setSrcInfo((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([key]) => !keys.includes(key))
      )
    );
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const key = sourceKey(item);
        const info: SourceVideoInfo = await getVideoResolutionFromM3u8(
          item.episodes[0],
          6000
        ).catch((e: { type?: SourceVideoInfo['errorType'] }) => ({
          quality: '',
          loadSpeed: '',
          pingTime: 0,
          bitrate: '',
          hasError: true,
          errorType: e?.type,
        }));
        setSrcInfo((prev) => ({ ...prev, [key]: info }));
        setTesting((prev) => prev.filter((other) => other !== key));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }, []);

  // 打開「換來源」才測；開著的時候又找到的，接著測
  useEffect(() => {
    if (panel !== 'sources') return;
    const fresh = sources.filter(
      (item) => !measuredRef.current.has(sourceKey(item))
    );
    if (fresh.length) void measureSources(fresh);
  }, [panel, sources, measureSources]);

  /* ---------- 收藏 / 清屏 / 倍速 / 去广告 ---------- */
  const toggleFav = useCallback(async () => {
    const d = detailRef.current;
    if (!d) return;
    const next = !fav;
    setFav(next);
    try {
      if (next) {
        await saveFavorite(d.source, d.id, {
          title: d.title,
          source_name: d.source_name,
          year: d.year,
          cover: d.poster,
          total_episodes: d.episodes?.length || 0,
          save_time: Date.now(),
          search_title: titleParam || d.title,
        });
      } else {
        await deleteFavorite(d.source, d.id);
      }
    } catch {
      setFav(!next);
      toast(next ? '沒有收藏成功，請再按一次' : '沒有取消成功，請再按一次', {
        bad: true,
      });
    }
  }, [fav, titleParam]);

  const toggleClean = useCallback(() => {
    if (!clean) toast('點一下畫面，按鈕就回來');
    setClean(!clean);
  }, [clean]);

  const markBroken = (ep: number) =>
    setBroken((prev) => (prev.includes(ep) ? prev : [...prev, ep]));

  /** 重開播放器，從剛剛看到的地方接著播 */
  const restart = () => {
    pendingSeekRef.current = time;
    commitSeek(time);
    setBroken([]);
    setAttempt((n) => n + 1);
  };

  /* ---------- 全屏 ---------- */
  const [isFullscreen, setIsFullscreen] = useState(false);
  // iPhone 的瀏覽器不能放大整頁，就不放那顆按鈕
  const [canFullscreen, setCanFullscreen] = useState(false);
  useEffect(() => {
    const doc: WebkitDocument = document;
    const root: WebkitElement = document.documentElement;
    setCanFullscreen(!!(root.requestFullscreen || root.webkitRequestFullscreen));
    const onChange = () =>
      setIsFullscreen(!!(doc.fullscreenElement || doc.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    onChange();
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const toggleFullscreen = () => {
    const doc: WebkitDocument = document;
    // 整頁一起放大，選集和換來源的面板才看得到
    const root: WebkitElement = document.documentElement;
    // 舊的 webkit 不會回傳 Promise；使用者拒絕時不用做什麼
    const done = isFullscreen
      ? (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc)
      : (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(root);
    done?.catch(() => undefined);
  };

  const applySpeed = useCallback((v: number) => {
    setSpeed(v);
    Object.values(videoRefs.current).forEach((el) => {
      if (!el) return;
      try {
        el.playbackRate = v;
      } catch {
        /* noop */
      }
    });
  }, []);

  const togglePlay = useCallback(() => {
    const v =
      videoRefs.current[episodeIndexRef.current] ||
      (preplayRef.current != null ? videoRefs.current[preplayRef.current] : null);
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  }, []);

  /* ---------- 导航 ---------- */
  const switchSource = useCallback(
    (s: SearchResult) => {
      saveCurrentProgress();
      const p = new URLSearchParams({ source: s.source, id: s.id, title: s.title });
      if (s.year) p.set('year', s.year);
      // 一開始就打不開的，還不知道播到哪，照網址要的那一集
      const ep = detailRef.current
        ? String(episodeIndexRef.current)
        : episodeParam;
      if (ep) p.set('episode', ep);
      if (specialParam) p.set('special', specialParam);
      // 用取代的，按返回才會回到進來的那一頁，不會一個一個退回換過的來源
      router.replace(`/duanju/play?${p.toString()}`);
    },
    [router, saveCurrentProgress, episodeParam, specialParam]
  );

  /** 同一部、同一集在一般播放頁的網址。那一頁的集數從 1 算，這一頁從 0 算 */
  const playerHref = useCallback(
    (index: number | string | null) => {
      const params = new URLSearchParams(
        Object.entries({
          source: sourceParam,
          id: idParam,
          title: titleParam,
          year: yearParam,
          fileName: fileNameParam,
          episode: index === null || index === '' ? '' : `${Number(index) + 1}`,
          special: specialParam,
        }).filter(([, value]) => value)
      );
      return `/play?${params}`;
    },
    [sourceParam, idParam, titleParam, yearParam, fileNameParam, specialParam]
  );

  // 观影室状态下不进入短剧竖屏沉浸播放页（/duanju/play 不支持房间同步），
  // 直接入口（持久化记录/外部链接等）统一转回普通播放页。
  useEffect(() => {
    if (!watchRoomContext?.currentRoom) return;
    saveCurrentProgress();
    router.replace(
      playerHref(detailRef.current ? episodeIndexRef.current : episodeParam)
    );
  }, [
    watchRoomContext?.currentRoom,
    router,
    playerHref,
    saveCurrentProgress,
    episodeParam,
  ]);

  /* ---------- 下载 ---------- */
  const handleDownload = useCallback(
    async (indexes: number[], toServer = false) => {
      const d = detailRef.current;
      if (!d || !d.episodes || indexes.length === 0) return;
      let ok = 0;
      let had = 0;
      const failed: number[] = [];
      for (const i of indexes) {
        const raw = d.episodes[i];
        try {
          if (!raw) throw new Error('這一集沒有網址');
          if (toServer && /^https?:.*\.m3u8/i.test(raw)) {
            const res = await fetch('/api/offline-download', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                source: d.source,
                videoId: d.id,
                episodeIndex: i,
                title: `${d.title}_第${i + 1}集`,
                m3u8Url: raw,
                metadata: {
                  videoTitle: d.title,
                  cover: d.poster,
                  description: d.desc,
                  year: d.year,
                  totalEpisodes: d.episodes.length,
                },
              }),
            });
            if (!res.ok) {
              // 伺服器上已經有這一集也是回 400，差在會附說明
              if (!(await res.json()).message) throw new Error();
              had += 1;
              continue;
            }
          } else if (/\.m3u8/i.test(raw) || raw.includes('/api/proxy')) {
            const added = await addDownloadTask(
              raw,
              `${d.title}_第${i + 1}集`,
              'TS',
              { source: d.source, videoId: d.id, episodeIndex: i }
            );
            if (!added) continue;
          } else {
            const a = document.createElement('a');
            a.href = raw;
            a.download = `${d.title}_第${i + 1}集.mp4`;
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            await new Promise((r) => setTimeout(r, 250));
          }
          ok += 1;
        } catch {
          failed.push(i + 1);
        }
      }
      const look = {
        act: '看進度',
        href: toServer ? '/downloads?tab=server' : '/downloads',
      };
      if (failed.length) {
        toast(
          `${ok ? `${ok} 集開始下載了，` : ''}第 ${failed.join(
            '、'
          )} 集沒有加進去，等一下再試`,
          ok ? { ...look, bad: true } : { bad: true }
        );
      } else if (ok) {
        toast(`${ok} 集開始下載了`, look);
      } else if (had) {
        toast('選的集數，家裡的伺服器都有了', look);
      }
    },
    [addDownloadTask]
  );

  /* ---------- 进度条拖拽 ---------- */
  const pct =
    duration > 0
      ? (seeking ? seekRatio : time / duration) * 100
      : seeking
        ? seekRatio * 100
        : pendingSeekRatio != null
          ? pendingSeekRatio * 100
          : 0;
  const seekDisplayTime = seeking ? seekRatio * duration : time;

  const ratioFromX = useCallback((clientX: number) => {
    const el = seekRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  }, []);

  const onSeekDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      setSeeking(true);
      setSeekRatio(ratioFromX(e.clientX));
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    },
    [ratioFromX]
  );
  const onSeekMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!seeking) return;
      setSeekRatio(ratioFromX(e.clientX));
    },
    [seeking, ratioFromX]
  );
  const seekTo = useCallback(
    (t: number) => {
      const v = videoRefs.current[episodeIndexRef.current];
      if (!v) return;
      try {
        v.currentTime = t;
      } catch {
        /* noop */
      }
      // 立刻记下落点：设完 currentTime 不会马上有 timeupdate，
      // 不锁住的话条子会先弹回旧位置、等数据到了才跳过去
      commitSeek(t);
    },
    [commitSeek]
  );
  const onSeekUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!seeking) return;
      const ratio = ratioFromX(e.clientX);
      if (duration > 0) {
        seekTo(ratio * duration);
        pendingSeekRatioRef.current = null;
        setPendingSeekRatio(null);
      } else {
        // 时长还没出来（元数据未到）：先记住落点，bar 停在手指松开的地方，
        // loadedmetadata 时再真正定位
        pendingSeekRatioRef.current = ratio;
        setPendingSeekRatio(ratio);
      }
      setSeeking(false);
    },
    [seeking, ratioFromX, duration, seekTo]
  );
  const onSeekKey = (e: React.KeyboardEvent) => {
    const step = {
      ArrowLeft: -5,
      ArrowDown: -5,
      ArrowRight: 5,
      ArrowUp: 5,
    }[e.key];
    if (!step || !duration) return;
    e.preventDefault();
    seekTo(Math.max(0, Math.min(duration - 1, time + step)));
  };

  /* ---------- 手势：手指拖动跟着走，松手越过阈值就滑到相邻集 ---------- */
  const onTouchDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest('.ui-dj-seek, input')) return;
    dragRef.current = {
      active: true,
      startY: e.clientY,
      moved: false,
      skip: !!t.closest('a, button, .ui-pa-m'),
    };
    // 这里**不能** setPointerCapture：鼠标按下就捕获的话，pointerup 被改派到
    // touchguard，click 会落到 mousedown/up 的公共祖先（也就是 touchguard）上，
    // 按钮自己的 onClick 永远收不到——PC 上整个页面的按钮全点不动（触屏是浏览器
    // 另外合成的 click，所以只有 PC 中招）。等真的拖起来了再捕获。
  }, []);

  const onTouchMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d.active) return;
      const dy = e.clientY - d.startY;
      if (Math.abs(dy) > 6) d.moved = true;
      // 开始拖了才捕获指针：拖出元素范围也能继续跟手
      if (d.moved) {
        try {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        } catch {
          /* noop */
        }
      }
      const idx = episodeIndexRef.current;
      const total = detailRef.current?.episodes?.length || 0;
      const atEdge = (dy < 0 && idx >= total - 1) || (dy > 0 && idx <= 0);
      setTrack(idx, atEdge ? dy * 0.28 : dy, false);
    },
    [setTrack]
  );

  const onTouchCancel = useCallback(() => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    setTrack(episodeIndexRef.current, 0, true);
  }, [setTrack]);

  const onTouchUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d.active) return;
      d.active = false;
      const dy = e.clientY - d.startY;
      const h = trackRef.current?.clientHeight || window.innerHeight;
      const threshold = Math.min(96, h * 0.14);
      const idx = episodeIndexRef.current;
      const total = detailRef.current?.episodes?.length || 0;
      const to = idx + (dy < 0 ? 1 : -1);
      if (Math.abs(dy) > threshold && to >= 0 && to < total) {
        goEpisode(to);
        return;
      }
      setTrack(idx, 0, true);
      if (d.moved || d.skip) return;
      if (clean) setClean(false);
      else togglePlay();
    },
    [goEpisode, setTrack, togglePlay, clean]
  );

  useEffect(() => {
    const root = frameRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      // 按著 Ctrl 是放大縮小網頁
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      goEpisodeRef.current(episodeIndexRef.current + (e.deltaY > 0 ? 1 : -1));
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [error]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      // 面板、輸入框、拉桿自己要用這些鍵；Ctrl+C 之類的也不能搶
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        target.closest(
          '[role="dialog"], [role="alertdialog"], [role="slider"], .ui-side, input, select, textarea'
        )
      ) {
        return;
      }
      // 用鍵盤移到按鈕上時，空白鍵是按那顆按鈕
      if (e.key === ' ' && target.matches('a:focus-visible, button:focus-visible')) {
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        goEpisodeRef.current(episodeIndexRef.current + 1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        goEpisodeRef.current(episodeIndexRef.current - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFav();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        toggleClean();
      } else if (e.key === 'Escape') {
        setClean(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [togglePlay, toggleFav, toggleClean]);

  /* ---------- 派生 ---------- */
  const total = detail?.episodes?.length || 0;
  const epNo = episodeIndex + 1;
  const title = detail?.title || titleParam || '短劇';
  const failed =
    !!detail &&
    (broken.includes(episodeIndex) || !resolvedSources[episodeIndex]?.src);
  const busy = (loading || videoLoading) && !failed;

  const watched = useMemo(() => {
    const seen = new Map<number, Watched>();
    Object.entries(loadAllLocalEpisodeProgressRecords(progressKey)).forEach(
      ([index, record]) => {
        const state = watchedState(record.playTime, record.totalTime);
        if (state) seen.set(Number(index) + 1, state);
      }
    );
    return seen;
    // 換集時才重讀：剛看完的那一集要變淡
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressKey, episodeIndex]);

  const pickEpisode = useCallback((episode: number) => {
    setPanel('');
    goEpisodeRef.current(episode - 1);
  }, []);

  const rows = useMemo(() => {
    const built = sources.map((source): SourceRow => {
      const key = sourceKey(source);
      const info = srcInfo[key];
      const current = source.source === sourceParam && source.id === idParam;
      const waiting = testing.includes(key);
      const line = { key, active: true, testing: waiting && !info, info };
      return {
        source,
        current,
        line,
        lines: [line],
        // 正在播的就是連得上，測試時沒回應也不算
        bad: current ? failed || !!error : !!info?.hasError,
        episodes: source.episodes?.length || 0,
        missing: (source.episodes?.length || 0) < epNo,
        testing: waiting,
        testable: isTestable(source),
      };
    });
    const rankOf = ({ bad, missing, line }: SourceRow) => ({
      bad,
      missing,
      kbps: speedKBps(line.info?.loadSpeed),
    });
    // 還在測的時候不重排，要按的那一個才不會跑掉
    if (!testing.length) {
      built.sort((a, b) => compareSources(rankOf(a), rankOf(b)));
    }
    const pin = ({ current, bad }: SourceRow) => {
      if (!current) return 0;
      return bad ? 1 : -1;
    };
    return built.sort((a, b) => pin(a) - pin(b));
  }, [sources, srcInfo, testing, sourceParam, idParam, failed, error, epNo]);

  const sourcesSheet = (
    <Sheet
      open={panel === 'sources'}
      onClose={closePanel}
      title='換來源'
      sub={title}
    >
      <div className='ui-pa-b'>
        <SourceList
          rows={rows}
          episode={epNo}
          totalEpisodes={total}
          videoTitle={title}
          failed={failed || !!error}
          loading={false}
          error={searchFailed ? 'failed' : null}
          searching={searching && !error}
          testingAll={testing.length > 0}
          onPick={switchSource}
          onLine={switchSource}
          onRetest={(source) => measureSources([source])}
          onRetestAll={() => measureSources(sources)}
          onRetrySearch={() => setSearchTry((n) => n + 1)}
        />
      </div>
    </Sheet>
  );

  if (error) {
    return (
      <PageLayout title={titleParam || '短劇'} back='/duanju' nav='none'>
        <Empty
          icon={Film}
          title='打不開這部短劇'
          acts={
            <>
              {sources.length > 0 && (
                <Btn
                  kind='p'
                  icon={Replace}
                  onClick={() => setPanel('sources')}
                >
                  換來源
                </Btn>
              )}
              {sourceParam && idParam && (
                <Btn
                  icon={RefreshCw}
                  onClick={() => setReload((n) => n + 1)}
                >
                  再試一次
                </Btn>
              )}
              {titleParam && (
                <Btn
                  icon={Search}
                  href={searchHref(titleParam)}
                >
                  用片名搜尋
                </Btn>
              )}
              <Btn href='/duanju'>看別的短劇</Btn>
            </>
          }
        >
          {error}
        </Empty>
        {sourcesSheet}
      </PageLayout>
    );
  }

  // 大部分短剧是 9:16；比它还宽的（横屏、方屏）按视频自身比例完整显示
  const wide = videoAr > 9 / 16 + 0.01;
  const favText = fav ? '已收藏' : '收藏';
  const next = () => goEpisode(episodeIndex + 1);
  const previous = () => goEpisode(episodeIndex - 1);

  return (
    <PageLayout
      title={title}
      back='/duanju'
      nav='none'
      zone={null}
      className='ui-v-dj'
    >
      <div className={clsx('ui-dj', wide && 'ui-wide')}>
        {/* 播放層：手指往上往下拖，整條跟著走 */}
        <div
          ref={frameRef}
          className={clsx(
            'ui-dj-v',
            clean && 'ui-clean',
            !playing && !busy && !failed && 'ui-paused',
            isFullscreen && 'ui-on'
          )}
          style={{ '--ar': wide ? videoAr : undefined } as React.CSSProperties}
          onPointerDown={onTouchDown}
          onPointerMove={onTouchMove}
          onPointerUp={onTouchUp}
          onPointerCancel={onTouchCancel}
        >
          <div className='ui-dj-s'>
            <div ref={setTrackEl}>
              {[episodeIndex - 1, episodeIndex, episodeIndex + 1]
                .filter((ep) => ep >= 0 && ep < total)
                .map((ep) => (
                  <div
                    key={`${ep}-${attempt}`}
                    style={{ transform: `translateY(${ep * 100}%)` }}
                  >
                    <EpisodeSlide
                      ep={ep}
                      url={resolvedSources[ep]?.src || ''}
                      proxyUrl={resolvedSources[ep]?.proxy}
                      adFilter={adFilter}
                      source={detail?.source || ''}
                      relayRef={relayRef}
                      customCodeRef={customAdFilterCodeRef}
                      shouldPlay={ep === episodeIndex || ep === preplay}
                      speed={speed}
                      register={registerVideo}
                      onFatal={() => markBroken(ep)}
                    />
                  </div>
                ))}
            </div>
          </div>

          {busy && (
            <p className='ui-dj-w' role='status'>
              <LoaderCircle className='ui-ic' aria-hidden />
              <span className='ui-vh'>載入中</span>
            </p>
          )}
          <span className='ui-pl-big' aria-hidden>
            <Play className='ui-ic' />
          </span>
          {failed && (
            <div className='ui-dj-x'>
              <PlayerNotice
                bad
                title={`第 ${epNo} 集播不出來`}
                acts={
                  <>
                    <Btn
                      kind='p'
                      icon={Replace}
                      onClick={() => setPanel('sources')}
                    >
                      換來源
                    </Btn>
                    <Btn icon={RefreshCw} onClick={restart}>
                      再試一次
                    </Btn>
                  </>
                }
              >
                這個來源現在連不上，換一個就能接著看。
              </PlayerNotice>
            </div>
          )}

          <div className='ui-pl-c ui-pa-ft ui-only-m'>
            <button
              type='button'
              onClick={() => {
                saveCurrentProgress();
                goBack(router, '/duanju');
              }}
            >
              <ArrowLeft className='ui-ic' aria-hidden />
              返回
            </button>
          </div>
          <div className='ui-dj-r ui-only-m'>
            <button
              type='button'
              className={clsx(fav && 'ui-on')}
              aria-pressed={fav}
              disabled={!detail}
              onClick={toggleFav}
            >
              <Heart className='ui-ic' aria-hidden />
              {favText}
            </button>
            <button type='button' onClick={() => setPanel('episodes')}>
              <ListVideo className='ui-ic' aria-hidden />
              選集
            </button>
            <button type='button' onClick={() => setPanel('sources')}>
              <Replace className='ui-ic' aria-hidden />
              換來源
            </button>
            <button type='button' onClick={() => setPanel('more')}>
              <Ellipsis className='ui-ic' aria-hidden />
              更多
            </button>
          </div>
          <div className='ui-pl-c ui-dj-b'>
            <button
              type='button'
              className='ui-dj-t ui-only-m'
              aria-label={`${title}，看介紹`}
              onClick={() => setPanel('about')}
            >
              <b>{title}</b>
              <span>{detail?.desc || '看介紹和相近的短劇'}</span>
            </button>
            <div className='ui-pa-bt'>
              <span className='ui-num'>{clock(seekDisplayTime)}</span>
              <div
                ref={seekRef}
                className={clsx('ui-dj-seek', seeking && 'ui-on')}
                role='slider'
                tabIndex={0}
                aria-label='播放進度'
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(seekDisplayTime)}
                aria-valuetext={`${clock(seekDisplayTime)}，全長 ${clock(
                  duration
                )}`}
                onPointerDown={onSeekDown}
                onPointerMove={onSeekMove}
                onPointerUp={onSeekUp}
                onPointerCancel={onSeekUp}
                onKeyDown={onSeekKey}
              >
                <span className='ui-bar'>
                  <i style={{ width: `${pct}%` }} />
                </span>
              </div>
              <span className='ui-num'>{clock(duration)}</span>
            </div>
            <div className='ui-pl-r'>
              {total > 0 && (
                <b role='status'>
                  第 <span className='ui-num'>{epNo}</span> 集，共{' '}
                  <span className='ui-num'>{total}</span> 集
                </b>
              )}
              <span className='ui-sp' />
              {epNo < total && (
                <span className='ui-only-m'>往上滑看下一集</span>
              )}
              <span className='ui-pl-vol ui-rg' role='group' aria-label='音量'>
                <button
                  type='button'
                  className='ui-lb'
                  aria-pressed={muted || !volume}
                  onClick={() => {
                    if (!volume) setVolume(0.7);
                    setMuted(!muted && !!volume);
                  }}
                >
                  {muted || !volume ? (
                    <VolumeX className='ui-ic' aria-hidden />
                  ) : (
                    <Volume2 className='ui-ic' aria-hidden />
                  )}
                  靜音
                </button>
                <input
                  type='range'
                  min={0}
                  max={100}
                  value={muted ? 0 : volume * 100}
                  aria-label='音量'
                  style={
                    {
                      '--p': `${muted ? 0 : volume * 100}%`,
                    } as React.CSSProperties
                  }
                  onChange={(e) => {
                    setMuted(false);
                    setVolume(Number(e.target.value) / 100);
                  }}
                />
              </span>
              {canFullscreen && (
                <button
                  type='button'
                  aria-label={isFullscreen ? '離開全螢幕' : '全螢幕'}
                  onClick={toggleFullscreen}
                >
                  {isFullscreen ? (
                    <Minimize className='ui-ic' aria-hidden />
                  ) : (
                    <Maximize className='ui-ic' aria-hidden />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className='ui-dj-p ui-only-d'>
          <h1>{title}</h1>
          {detail && (
            <p className='ui-dim'>
              {[detail.year, detail.type_name]
                .filter(Boolean)
                .map((text) => `${text}\u3000`)}
              全 <span className='ui-num'>{total}</span> 集{'\u3000'}
              {detail.source_name || detail.source}
            </p>
          )}
          {detail?.desc && <p>{detail.desc}</p>}
          <div className='ui-tools'>
            <Tool icon={Heart} on={fav} disabled={!detail} onClick={toggleFav}>
              {favText}
            </Tool>
            <Tool
              icon={Download}
              disabled={!detail}
              onClick={() => setPanel('download')}
            >
              下載
            </Tool>
            <Tool icon={Replace} onClick={() => setPanel('sources')}>
              換來源
            </Tool>
            <Tool icon={Ellipsis} onClick={() => setPanel('more')}>
              更多
            </Tool>
          </div>
          {loading && !recs.length && <Skel count={5} rail />}
          {total > 0 && (
            <>
              <div className='ui-row ui-dj-h'>
                <h2>選集</h2>
                <span className='ui-sp' />
                <Btn
                  icon={ChevronUp}
                  disabled={epNo <= 1}
                  onClick={previous}
                >
                  上一集
                </Btn>
                <Btn
                  icon={ChevronDown}
                  disabled={epNo >= total}
                  onClick={next}
                >
                  下一集
                </Btn>
              </div>
              <p className='ui-dim'>
                滑鼠滾輪也能換集。鍵盤按「上」是下一集，按「下」是上一集。播完會自動接著播。
              </p>
              <Episodes
                total={total}
                current={epNo}
                failed={failed}
                watched={watched}
                onPick={pickEpisode}
              />
            </>
          )}
          <Recommends items={recs} />
        </div>
      </div>

      <Sheet
        open={panel === 'episodes'}
        onClose={closePanel}
        title='選集'
        sub={`${title}，共 ${total} 集`}
      >
        <Episodes
          total={total}
          current={epNo}
          failed={failed}
          watched={watched}
          onPick={pickEpisode}
        />
      </Sheet>
      {sourcesSheet}
      <MoreSheet
        open={panel === 'more'}
        onClose={closePanel}
        speed={speed}
        onSpeed={applySpeed}
        onDownload={() => setPanel('download')}
        adBlock={adFilter}
        onAdBlock={(on) => {
          setAdFilter(on);
          restart();
        }}
        onClean={() => {
          closePanel();
          toggleClean();
        }}
        playerHref={playerHref(detail ? episodeIndex : episodeParam)}
        onPlayer={saveCurrentProgress}
      />
      <AboutSheet
        open={panel === 'about'}
        onClose={closePanel}
        title={title}
        detail={detail}
        recommends={recs}
      />
      <DownloadEpisodeSelector
        isOpen={panel === 'download'}
        onClose={closePanel}
        totalEpisodes={total}
        episodesTitles={detail?.episodes_titles || []}
        videoTitle={title}
        currentEpisodeIndex={episodeIndex}
        onDownload={handleDownload}
        enableOfflineDownload={canUseServer()}
        hasOfflinePermission
      />
    </PageLayout>
  );
}

function DuanjuPlayFallback() {
  return (
    <div className='ui'>
      <div className='ui-dj-v'>
        <p className='ui-dj-w' role='status'>
          <LoaderCircle className='ui-ic' aria-hidden />
          <span className='ui-vh'>載入中</span>
        </p>
      </div>
    </div>
  );
}

export default function DuanjuPlayPage() {
  return (
    <Suspense fallback={<DuanjuPlayFallback />}>
      <DuanjuPlayClient />
    </Suspense>
  );
}
