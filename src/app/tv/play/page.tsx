'use client';

import {
  Check,
  Heart,
  Info,
  ListVideo,
  Pause,
  Play,
  RefreshCw,
  Replace,
  Settings,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import {
  loadDanmakuDisplayState,
  saveDanmakuDisplayState,
} from '@/lib/danmaku/api';
import {
  type PlayRecord,
  generateStorageKey,
  getAllPlayRecords,
  getSkipConfig,
  savePlayRecord,
} from '@/lib/db.client';
import { goBack } from '@/lib/layers';
import { loadTVPlayerUpDownAction } from '@/lib/tv-preferences';
import {
  mergeTVBoxBridgePlaybackSources,
  restoreTVBoxBridgePlaybackLine,
} from '@/lib/tvbox-bridge.playback';
import {
  getActiveTVBoxBridgeLine,
  getTVBoxBridgeLines,
  resolveEpisodeIndexForLine,
} from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';
import { useTVFavorite } from '@/hooks/useTVFavorite';

import { useTVKeys } from '@/components/tv/keys';
import { loadTVDetail } from '@/components/tv/loadDetail';
import {
  TVBanner,
  TVBuffering,
  TVFail,
  TVLowKeys,
  TVTime,
  TVVolume,
  TVWait,
} from '@/components/tv/player/overlays';
import TVDanmaku, {
  type DanmakuState,
  loadDanmakuLook,
  saveDanmakuLook,
} from '@/components/tv/player/TVDanmaku';
import TVNativeVideo from '@/components/tv/player/TVNativeVideo';
import {
  type TVPlayerTab,
  TVEpisodes,
  TVPlayerAbout,
  TVPlayerPane,
  TVPlayerSettings,
} from '@/components/tv/player/TVPlayerPane';
import { useTVVolume } from '@/components/tv/player/useTVVolume';
import {
  type TVEpisodePlayback,
  formatTVTime,
  getTVEpisodeName,
  getTVErrorMessage,
  resolveTVEpisodePlayback,
} from '@/components/tv/player/utils';
import TVLayout from '@/components/tv/TVLayout';
import TVSources, {
  loadPlayable,
  sortSources,
  sourceKey,
  speedText,
  useSourceTests,
} from '@/components/tv/TVSources';
import { TVBtn, TVKeyHint } from '@/components/tv/ui';

/** 左右鍵一次跳幾秒 */
const SEEK_STEP = 30;
/** 按住不放時，每隔多久才算一下 */
const REPEAT_MS = 120;
/** 多久沒按就收起按鈕 */
const IDLE_MS = 10000;
/** 播到一半卡多久，就問要不要換來源 */
const STALL_MS = 10000;

const DANMAKU_NOTES: Record<DanmakuState, string | undefined> = {
  loading: '讀取中',
  ready: undefined,
  none: '這一集找不到彈幕',
  error: '現在拿不到彈幕，等一下再打開',
};

const readRecord = (source: string, id: string) =>
  getAllPlayRecords().then(
    (records): PlayRecord | undefined =>
      records[generateStorageKey(source, id)],
    // 讀不到紀錄就照網址指定的集數和線路播
    () => undefined
  );

function TVPlayClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [detail, setDetail] = useState<SearchResult | null>(null);
  /** 找得到這部片的來源；會邊播邊補 */
  const [found, setFound] = useState<SearchResult[]>([]);
  const [episodeIndex, setEpisodeIndex] = useState(0);
  const [playback, setPlayback] = useState<TVEpisodePlayback | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playbackError, setPlaybackError] = useState(false);
  const [videoLoading, setVideoLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [startTime, setStartTime] = useState(0);
  const [time, setTime] = useState({ current: 0, duration: 0 });
  /** 正要換過去、還沒換好的來源 */
  const [target, setTarget] = useState<SearchResult | null>(null);
  /** 播不出來、或使用者不想等的來源，找下一個時跳過 */
  const [tried, setTried] = useState<string[]>([]);
  /** 進頁時看到第幾集，前面的都算看完 */
  const [watched, setWatched] = useState(0);

  const [bar, setBar] = useState(true);
  /** 按鈕出來時先停在哪一顆 */
  const [button, setButton] = useState<'play' | TVPlayerTab>('play');
  const [pane, setPane] = useState<TVPlayerTab | null>(null);
  /** 快轉要跳去第幾秒；null 是沒在快轉 */
  const [seek, setSeek] = useState<number | null>(null);
  const [digits, setDigits] = useState('');
  const [said, setSaid] = useState('');
  const [hint, setHint] = useState(false);
  const [touched, setTouched] = useState(0);
  const [full, setFull] = useState(false);

  const volume = useTVVolume();
  const { tests, testing, run: runTests } = useSourceTests();
  const { favorited, toggleFavorite: updateFavorite } = useTVFavorite(
    detail?.source,
    detail?.id
  );
  const [upDownAction] = useState(loadTVPlayerUpDownAction);
  const [adFilterEnabled, setAdFilterEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem('enable_blockad');
    return saved === null ? true : saved === 'true';
  });
  const [danmakuEnabled, setDanmakuEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    const saved = loadDanmakuDisplayState();
    if (saved !== null) return saved;
    const legacySaved = localStorage.getItem('tv_danmaku_enabled');
    return legacySaved === null ? true : legacySaved === 'true';
  });
  const [danmakuState, setDanmakuState] = useState<DanmakuState>('loading');
  const [danmakuLook, setDanmakuLook] = useState(loadDanmakuLook);
  const [playbackRate, setPlaybackRate] = useState(() => {
    if (typeof window === 'undefined') return 1;
    return Number(localStorage.getItem('tv_playback_rate') || '1') || 1;
  });
  const [skipConfig, setSkipConfig] = useState<{
    enable?: boolean;
    intro_time?: number;
    outro_time?: number;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const timeRef = useRef(time);
  /** 這次載入真的播出來過 */
  const playedRef = useRef(false);
  const lastRepeatRef = useRef(0);
  /** 換來源的號碼牌：又換了一次、或離開了，舊的就作廢 */
  const switchRef = useRef(0);
  const loadRef = useRef<AbortController>();
  const urlTimerRef = useRef(0);
  const skippedIntroRef = useRef('');
  const skippedOutroRef = useRef('');
  const manualPlaybackParamsRef = useRef<string | null>(null);
  const progressSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastSavedRef = useRef<{
    source: string;
    id: string;
    index: number;
    playTime: number;
    totalTime: number;
    line?: string;
  } | null>(null);

  const source = searchParams.get('source');
  const id = searchParams.get('id');
  const title = searchParams.get('title');
  const fileName = searchParams.get('fileName');
  const initialIndex = Number(searchParams.get('index') || '0');
  const explicitIndex = searchParams.has('index');
  const requestedLine = searchParams.get('line');
  const year = searchParams.get('year');
  const stype = searchParams.get('stype');
  const searchQuery = searchParams.get('q');
  const playbackParams = searchParams.toString();
  const bridgeLines = getTVBoxBridgeLines(detail || {});
  const activeBridgeLine = getActiveTVBoxBridgeLine(detail || {});

  const total = detail?.episodes.length ?? 0;
  const movie = total <= 1;
  const number = episodeIndex + 1;
  const name = getTVEpisodeName(
    detail?.episodes_titles?.[episodeIndex],
    episodeIndex
  );
  const showTitle = detail?.title || title || '';
  const failed = !loading && (Boolean(error) || playbackError);
  const waiting =
    !failed && (loading || Boolean(target) || videoLoading || stalled);
  /** 畫面上只有影片 */
  const clear = !bar && seek === null && !pane && !waiting && !failed;
  const canSeek = Number.isFinite(time.duration) && time.duration > 0;
  const ended = canSeek && !isPlaying && time.current >= time.duration - 0.5;

  // 正在播的那個來源，線路以現在用的為準
  const sources = useMemo(
    () => mergeTVBoxBridgePlaybackSources(found, detail),
    [found, detail]
  );
  // 現在要播（或正要換過去）的來源，以及它不行時換哪一個
  const active = target ?? detail;
  const activeKey = active ? sourceKey(active) : `${source}-${id}`;
  const others = sources.filter((item) => sourceKey(item) !== activeKey);
  const next = sortSources(others, tests).find(
    (item) =>
      !tried.includes(sourceKey(item)) &&
      tests.get(sourceKey(item))?.status !== 'bad'
  );
  const resumeAt = time.current > 1 ? formatTVTime(time.current) : '';
  /** 正在打開的這部片有幾集；還不知道就是 0 */
  const coming = active?.episodes?.length || total;

  useEffect(
    () => () => {
      switchRef.current += 1;
      loadRef.current?.abort();
      window.clearTimeout(urlTimerRef.current);
    },
    []
  );

  useEffect(() => {
    // 手动切源/线路已经更新详情，URL 同步后无需再加载默认线路。
    if (manualPlaybackParamsRef.current === playbackParams) {
      manualPlaybackParamsRef.current = null;
      return;
    }
    manualPlaybackParamsRef.current = null;
    // 只是換來源時不會走到這裡，別的來源就能繼續找完
    loadRef.current?.abort();
    loadRef.current = new AbortController();
    const mine = (switchRef.current += 1);
    let begun = false;
    let recalling: Promise<unknown> | undefined;
    setLoading(true);
    setVideoLoading(true);
    setError('');
    setPlaybackError(false);
    setDetail(null);
    setTarget(null);
    setTried([]);
    setPlayback(null);
    setFound([]);
    setEpisodeIndex(Number.isFinite(initialIndex) ? initialIndex : 0);

    const fail = (message: string) => {
      if (mine !== switchRef.current) return;
      setError(message);
      setLoading(false);
    };
    /** 上次看到哪裡。先記著，這個來源播不出來時，換過去也從這裡接著播 */
    const recall = async (oldSource: string, oldId: string) => {
      const record = await readRecord(oldSource, oldId);
      if (mine !== switchRef.current) return record;
      const saved = explicitIndex ? undefined : record;
      if (saved) setEpisodeIndex(saved.index - 1);
      timeRef.current = { current: saved?.play_time ?? 0, duration: 0 };
      setTime(timeRef.current);
      return record;
    };
    const begin = async (first: SearchResult) => {
      const record = await recall(first.source, first.id);
      if (mine !== switchRef.current) return;
      setTarget(first);
      const whole = await loadPlayable(first);
      const ready = await restoreTVBoxBridgePlaybackLine(
        whole,
        requestedLine,
        async () => record?.line
      );
      if (mine !== switchRef.current) return;
      const desiredIndex = explicitIndex
        ? initialIndex
        : record?.index
        ? record.index - 1
        : ready.initialEpisodeIndex || 0;
      const safeIndex = resolveEpisodeIndexForLine(
        ready.episodes.length,
        Number.isFinite(desiredIndex) ? desiredIndex : 0
      );
      setTarget(null);
      setDetail(ready);
      setEpisodeIndex(safeIndex);
      setWatched(record?.index ? record.index - 1 : 0);
      setStartTime(
        !explicitIndex &&
          record?.index === safeIndex + 1 &&
          record.play_time > 1
          ? record.play_time
          : 0
      );
      setLoading(false);
    };

    // 找到第一個就開始播，其他來源邊播邊補進清單
    loadTVDetail(
      {
        source,
        id,
        title,
        fileName,
        line: requestedLine,
        year,
        stype,
        searchQuery,
      },
      (list, pending) => {
        setFound(list);
        if (begun) return;
        const [first] = list;
        const other =
          source && id && (first.source !== source || first.id !== id);
        if (other) recalling ??= recall(source, id);
        // 指定的來源很慢：繼續等它，等待畫面這時會多一顆「不等了」
        if (other && pending) return;
        begun = true;
        // 指定的來源壞了，但找得到別的：不自己換，讓人決定
        if (other) void recalling?.then(() => fail('原本的來源現在連不上'));
        else
          begin(first).catch((reason) =>
            fail(getTVErrorMessage(reason, '這個來源現在連不上'))
          );
      },
      loadRef.current.signal
    ).catch((reason) => {
      if (!begun)
        fail(getTVErrorMessage(reason, '現在讀不到這部片，等一下再試一次'));
    });
  }, [
    source,
    id,
    title,
    fileName,
    initialIndex,
    explicitIndex,
    requestedLine,
    year,
    stype,
    searchQuery,
    playbackParams,
    reloadNonce,
  ]);

  useEffect(() => {
    let alive = true;
    async function resolve() {
      setPlayback(null);
      if (loading || !detail) return;
      setError('');
      setPlaybackError(false);
      setVideoLoading(true);
      setIsPlaying(false);
      setIsBuffering(false);
      playedRef.current = false;
      timeRef.current = { current: startTime, duration: 0 };
      setTime(timeRef.current);
      if (!detail.episodes?.[episodeIndex]) {
        setError('這條線路沒有這一集，換一條線路或換來源試試');
        return;
      }
      try {
        const result = await resolveTVEpisodePlayback(
          detail.episodes[episodeIndex],
          detail.source,
          detail.proxyMode
        );
        if (alive) setPlayback(result);
      } catch (err) {
        if (alive)
          setError(
            getTVErrorMessage(err, '拿不到播放網址，換一條線路或換來源試試')
          );
      }
    }
    resolve();
    return () => {
      alive = false;
    };
  }, [detail, episodeIndex, retryNonce, loading, startTime]);

  useEffect(() => {
    localStorage.setItem('enable_blockad', String(adFilterEnabled));
  }, [adFilterEnabled]);

  useEffect(() => {
    saveDanmakuDisplayState(danmakuEnabled);
    localStorage.setItem('tv_danmaku_enabled', String(danmakuEnabled));
  }, [danmakuEnabled]);

  useEffect(() => saveDanmakuLook(danmakuLook), [danmakuLook]);

  useEffect(() => {
    localStorage.setItem('tv_playback_rate', String(playbackRate));
  }, [playbackRate]);

  useEffect(() => {
    if (!detail?.source || !detail?.id) return;
    getSkipConfig(detail.source, detail.id)
      .then(setSkipConfig)
      .catch(() => setSkipConfig(null));
  }, [detail?.source, detail?.id]);

  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const switchEpisode = (index: number) => {
    if (index < 0 || index >= total) return;
    setBar(true);
    setButton('play');
    setSeek(null);
    // 最後一集播到片尾、或選到正在看的那一集：不要從頭來
    if (index === episodeIndex) return;
    setStartTime(0);
    setEpisodeIndex(index);
  };

  const onTime = (current: number, duration: number) => {
    timeRef.current = { current, duration };
    playedRef.current = true;
    setTime(timeRef.current);

    const video = videoRef.current;
    if (!skipConfig?.enable || !duration || !video) return;
    const episodeKey = `${detail?.source || ''}-${detail?.id || ''}-${
      detail?.activeLine || ''
    }-${episodeIndex}`;
    const intro = Math.max(0, skipConfig.intro_time || 0);
    if (
      intro > 1 &&
      current > 0.5 &&
      current < intro &&
      skippedIntroRef.current !== episodeKey
    ) {
      skippedIntroRef.current = episodeKey;
      video.currentTime = intro;
      return;
    }
    const outroRaw = skipConfig.outro_time || 0;
    const outroStart =
      outroRaw < 0 ? duration - Math.abs(outroRaw) : duration - outroRaw;
    if (
      outroRaw !== 0 &&
      outroStart > 0 &&
      current >= outroStart &&
      skippedOutroRef.current !== episodeKey
    ) {
      skippedOutroRef.current = episodeKey;
      switchEpisode(episodeIndex + 1);
    }
  };

  useEffect(() => {
    if (loading || !detail) return;
    const line = getActiveTVBoxBridgeLine(detail)?.name;
    const saveProgress = (saveLine = false) => {
      // 換過來就播不出來的來源不要蓋掉之前的紀錄
      if (!saveLine && !playedRef.current) return;
      const playTime = Number.isFinite(timeRef.current.current)
        ? Math.floor(timeRef.current.current || 0)
        : 0;
      const totalTime = Number.isFinite(timeRef.current.duration)
        ? Math.floor(timeRef.current.duration || 0)
        : 0;

      // 参考 /play：无有效进度时不保存；同一秒/同一集重复触发不保存，避免网络里刷 /api/playrecords。
      if (!saveLine && playTime <= 0 && totalTime <= 0) return;

      const last = lastSavedRef.current;
      if (
        last &&
        last.source === detail.source &&
        last.id === detail.id &&
        last.index === episodeIndex + 1 &&
        last.line === line &&
        last.playTime === playTime &&
        last.totalTime === totalTime
      ) {
        return;
      }

      lastSavedRef.current = {
        source: detail.source,
        id: detail.id,
        index: episodeIndex + 1,
        playTime,
        totalTime,
        line,
      };

      const record: PlayRecord = {
        title: detail.title,
        source_name: detail.source_name,
        year: detail.year || '',
        cover: detail.poster || '',
        index: episodeIndex + 1,
        total_episodes: detail.episodes?.length || 1,
        play_time: playTime,
        total_time: totalTime,
        save_time: Date.now(),
        search_title: title || detail.title,
        is_anime: isAnimeCategoryText(detail.type_name, detail.class),
        line,
      };
      // 旧线路的清理保存先完成，避免覆盖刚选中的线路记录。
      progressSaveQueueRef.current = progressSaveQueueRef.current
        .then(() => savePlayRecord(detail.source, detail.id, record))
        .catch(() => undefined);
    };

    if (line) saveProgress(true);
    const timer = window.setInterval(() => {
      saveProgress();
    }, 20000);
    return () => {
      window.clearInterval(timer);
      saveProgress();
    };
  }, [detail, episodeIndex, title, startTime, loading]);

  const toggleFavorite = () => {
    if (!detail) return;
    updateFavorite({
      title: detail.title,
      source_name: detail.source_name || detail.source,
      year: detail.year || '',
      cover: detail.poster || '',
      total_episodes: detail.episodes?.length || 1,
      save_time: Date.now(),
      search_title: title || detail.title,
      vod_remarks: detail.vod_remarks,
    });
  };

  const updatePlaybackUrl = (item: SearchResult, index: number) => {
    const nextUrl = new URL(window.location.href);
    const previousParams = nextUrl.searchParams.toString();
    if (
      nextUrl.searchParams.get('source') !== item.source ||
      nextUrl.searchParams.get('id') !== item.id
    ) {
      nextUrl.searchParams.delete('fileName');
    }
    nextUrl.searchParams.set('source', item.source);
    nextUrl.searchParams.set('id', item.id);
    nextUrl.searchParams.set('title', title || item.title);
    const line = getActiveTVBoxBridgeLine(item)?.name;
    if (line) nextUrl.searchParams.set('line', line);
    else nextUrl.searchParams.delete('line');
    if (nextUrl.searchParams.has('index'))
      nextUrl.searchParams.set('index', String(index));
    const nextParams = nextUrl.searchParams.toString();
    if (nextParams === previousParams) return;
    manualPlaybackParamsRef.current = nextParams;
    // Next.js 会保留内部 history 状态，并把外部 URL 更新同步到 useSearchParams。
    // uiPage、uiLayer 是 layers.ts 的記號，要自己帶著，不然返回會認不得這一頁
    const { uiPage, uiLayer } = window.history.state ?? {};
    window.history.replaceState({ uiPage, uiLayer }, '', nextUrl.toString());
  };

  /** 換好來源或線路：同一集、同一個時間接著播 */
  const playFrom = (item: SearchResult, at: number, label: string) => {
    const index = resolveEpisodeIndexForLine(
      item.episodes.length,
      episodeIndex
    );
    const from = index === episodeIndex ? at : 0;
    setDetail(item);
    setEpisodeIndex(index);
    setStartTime(from);
    setSaid(
      `已換成${label}${from > 1 ? `，從 ${formatTVTime(from)} 接著播` : ''}`
    );
    // 面板那筆瀏覽紀錄先退完再改網址，不然會改到要退掉的那一筆
    window.clearTimeout(urlTimerRef.current);
    urlTimerRef.current = window.setTimeout(
      () => updatePlaybackUrl(item, index),
      300
    );
  };

  /** 準備換來源、換線路：收起面板、忘掉上一次的錯誤，回傳現在播到哪裡 */
  const beginSwitch = () => {
    switchRef.current += 1;
    setLoading(false);
    setPane(null);
    setSeek(null);
    setBar(true);
    setButton('play');
    setError('');
    setPlaybackError(false);
    setIsBuffering(false);
    return timeRef.current.current;
  };

  const switchLine = (lineName: string) => {
    const line = bridgeLines.find((item) => item.name === lineName);
    if (!detail || !line?.episodes.length) return;
    if (activeBridgeLine?.name === lineName && !failed) {
      setPane(null);
      return;
    }
    const at = beginSwitch();
    setTarget(null);
    setPlayback(null);
    playFrom(
      {
        ...detail,
        activeLine: line.name,
        episodes: line.episodes,
        episodes_titles: line.episodes_titles,
        vod_total: line.episodes.length,
      },
      at,
      line.name
    );
  };

  const switchSource = async (item: SearchResult) => {
    const same = detail && sourceKey(detail) === sourceKey(item);
    if (same && !target && !failed) {
      setPane(null);
      return;
    }
    const at = beginSwitch();
    if (same) {
      setTarget(null);
      setStartTime(at);
      setRetryNonce((value) => value + 1);
      return;
    }
    const mine = switchRef.current;
    setTarget(item);
    setPlayback(null);
    try {
      const whole = await loadPlayable(
        tests.get(sourceKey(item))?.item ?? item
      );
      const ready = await restoreTVBoxBridgePlaybackLine(
        whole,
        null,
        async () => (await readRecord(whole.source, whole.id))?.line
      );
      if (mine !== switchRef.current) return;
      setTarget(null);
      playFrom(ready, at, ready.source_name || ready.source);
    } catch (err) {
      if (mine !== switchRef.current) return;
      setError(getTVErrorMessage(err, '這個來源現在連不上，換一個試試'));
    }
  };

  /** 這個來源不行，換下一個 */
  const giveUp = () => {
    if (!next) return;
    setTried((keys) => [...keys, activeKey]);
    void switchSource(next);
  };

  const retry = () => {
    if (active) void switchSource(active);
    else setReloadNonce((value) => value + 1);
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => undefined);
    else video.pause();
  };

  const toggleFullscreen = () => {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.();
    change?.catch(() => undefined);
  };

  const openPane = (tab: TVPlayerTab) => {
    setButton(tab);
    setPane(tab);
  };

  const moveSeek = (step: number) => {
    if (!canSeek) return;
    setSeek((from) =>
      Math.max(
        0,
        Math.min(time.duration - 1, (from ?? timeRef.current.current) + step)
      )
    );
  };

  const commitSeek = () => {
    const video = videoRef.current;
    if (video && seek !== null) {
      video.currentTime = seek;
      timeRef.current = { ...timeRef.current, current: seek };
      setTime(timeRef.current);
      video.play().catch(() => undefined);
    }
    setSeek(null);
    setBar(false);
  };

  useTVKeys((key, { repeat }) => {
    if (repeat) {
      const now = performance.now();
      if (now - lastRepeatRef.current < REPEAT_MS) return true;
      lastRepeatRef.current = now;
    }
    setTouched((count) => count + 1);

    if (/^\d$/.test(key)) {
      if (!movie && (!pane || pane === 'episodes')) {
        setDigits((typed) => `${typed}${key}`.slice(-3));
      }
      return true;
    }
    if (pane) {
      if (key === 'menu') setPane(null);
      return key === 'menu';
    }
    if (key === 'PageUp' || key === 'PageDown') {
      if (!loading) switchEpisode(episodeIndex + (key === 'PageUp' ? -1 : 1));
      return true;
    }
    if (waiting || failed) return key === 'menu';
    if (key === 'menu') {
      setButton('play');
      setBar(seek !== null || !bar);
      setSeek(null);
      return true;
    }
    const side = { left: -1, right: 1 }[key];
    if (seek !== null) {
      if (side) moveSeek(side * SEEK_STEP);
      else if (key === 'ok') commitSeek();
      else if (key === 'back' || key === 'down') {
        setSeek(null);
        setBar(key === 'down');
      } else return key === 'up';
      return true;
    }
    if (bar) {
      if (key === 'up') moveSeek(0);
      else if (key === 'back') setBar(false);
      else return false;
      return true;
    }
    if (side) moveSeek(side * SEEK_STEP);
    else if (key === 'ok') togglePlay();
    else if (key === 'up' || key === 'down') {
      if (upDownAction === 'volume') volume.step(key === 'up' ? 1 : -1);
      else {
        setButton('play');
        setBar(true);
      }
    } else return false;
    return true;
  });

  // 一陣子沒按，按鈕和快轉就收起來
  const counting = (bar || seek !== null) && !pane && !waiting && !failed;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setTimeout(() => {
      setBar(false);
      setSeek(null);
    }, IDLE_MS);
    return () => window.clearTimeout(timer);
  }, [counting, touched]);

  // 收起來之後，底下的按鍵說明再留 5 秒
  useEffect(() => {
    setHint(clear);
    if (!clear) return;
    const timer = window.setTimeout(() => setHint(false), 5000);
    return () => window.clearTimeout(timer);
  }, [clear]);

  useEffect(() => {
    setStalled(false);
    if (!isBuffering) return;
    const timer = window.setTimeout(() => setStalled(true), STALL_MS);
    return () => window.clearTimeout(timer);
  }, [isBuffering]);

  useEffect(() => {
    if (!said || waiting || failed) return;
    const timer = window.setTimeout(() => setSaid(''), 6000);
    return () => window.clearTimeout(timer);
  }, [said, waiting, failed]);

  // 按數字跳集：停一下沒再按就跳
  const digitsDone = useRef(() => undefined as void);
  digitsDone.current = () => {
    const index = Number(digits) - 1;
    if (index >= 0 && index < total) {
      setPane(null);
      switchEpisode(index);
    }
    setDigits('');
  };
  useEffect(() => {
    if (!digits) return;
    const timer = window.setTimeout(() => digitsDone.current(), 1200);
    return () => window.clearTimeout(timer);
  }, [digits]);

  // 打開換來源、或播不出來時才測速
  const wantTests = pane === 'source' || (failed && others.length > 0);
  useEffect(() => {
    if (wantTests) void runTests(sources);
  }, [wantTests, sources, runTests]);

  const typed = Number(digits);
  const typedOk = typed >= 1 && typed <= total;
  const nextTest = next && tests.get(sourceKey(next));

  const failText = () => {
    if (next) {
      const how =
        nextTest?.status === 'ok'
          ? `，剛才測試${speedText(nextTest).text}`
          : '';
      return `換一個來源${
        resumeAt ? `，會從 ${resumeAt} 接著播` : '試試'
      }。下一個是${next.source_name || next.source}${how}。`;
    }
    if (others.length)
      return '其他來源也都試過了，還是播不出來。可以再試一次，或晚點再回來看。';
    return active
      ? `${
          error || '影片讀不出來'
        }。這部片只有這一個來源，可以再試一次，或晚點再回來看。`
      : error;
  };

  return (
    <TVLayout bare className='ui-tv-pl'>
      {playback && !target && (
        <TVNativeVideo
          key={`${playback.url}-${retryNonce}`}
          url={playback.url}
          videoRef={videoRef}
          sourceType={playback.sourceType}
          live={playback.live}
          title={showTitle}
          volume={volume.volume}
          muted={volume.muted}
          adFilterEnabled={adFilterEnabled}
          playbackRate={playbackRate}
          startTime={startTime}
          onTime={onTime}
          onPlayingChange={setIsPlaying}
          onBufferingChange={setIsBuffering}
          onLoadingChange={(value) => {
            setVideoLoading(value);
            const duration = videoRef.current?.duration;
            if (value || !duration) return;
            timeRef.current = { ...timeRef.current, duration };
            setTime(timeRef.current);
          }}
          onError={() => setPlaybackError(true)}
        />
      )}
      {danmakuEnabled && detail && (
        <TVDanmaku
          title={detail.title}
          searchTitle={title || detail.title}
          episodeIndex={episodeIndex}
          current={time.current}
          playing={isPlaying && !isBuffering && !waiting}
          look={danmakuLook}
          onState={setDanmakuState}
        />
      )}

      {isBuffering && !waiting && !failed && <TVBuffering />}

      {!waiting && !failed && !pane && seek === null && !isPlaying && (
        <div className='ui-tv-hold' role='status'>
          {ended ? (
            <Check className='ui-ic' aria-hidden />
          ) : (
            <Pause className='ui-ic' aria-hidden />
          )}
          {ended ? '播完了' : '暫停中'}
        </div>
      )}

      {clear && (hint || !isPlaying) && (
        <TVLowKeys>
          <TVKeyHint name='左右'>倒轉、快轉</TVKeyHint>
          {upDownAction === 'volume' ? (
            <>
              <TVKeyHint name='上下'>調音量</TVKeyHint>
              <TVKeyHint name='長按確定'>叫出按鈕</TVKeyHint>
            </>
          ) : (
            <TVKeyHint name='上下'>叫出按鈕</TVKeyHint>
          )}
          <TVKeyHint name='確定'>
            {ended ? '從頭播' : isPlaying ? '暫停' : '繼續播'}
          </TVKeyHint>
          <TVKeyHint name='返回'>離開播放</TVKeyHint>
        </TVLowKeys>
      )}

      {seek !== null && !waiting && !failed && !pane && (
        <div className='ui-tv-foot'>
          <div className='ui-tv-now'>
            <h1>
              {seek > time.current + 1
                ? '快轉到'
                : seek < time.current - 1
                ? '倒轉到'
                : '現在播到'}{' '}
              <span className='ui-num' role='status'>
                {formatTVTime(seek)}
              </span>
            </h1>
            <span className='ui-tv-end'>
              <TVKeyHint name='左右'>倒轉、快轉 {SEEK_STEP} 秒</TVKeyHint>
              <TVKeyHint name='確定'>從這裡播</TVKeyHint>
              <TVKeyHint name='返回'>取消</TVKeyHint>
            </span>
          </div>
          <TVTime at={seek} duration={time.duration}>
            <button
              type='button'
              className='ui-tv-knob'
              aria-label='從這裡播'
              data-tv-first
              onClick={commitSeek}
            />
          </TVTime>
        </div>
      )}

      {bar && seek === null && !waiting && !failed && !pane && detail && (
        <div className='ui-tv-foot'>
          <div className='ui-tv-now'>
            <h1>{detail.title}</h1>
            {!movie && (
              <p>
                第 <span className='ui-num'>{number}</span> 集
                {name && '　' + name}
              </p>
            )}
            <span className='ui-tv-end'>
              {canSeek && <TVKeyHint name='上'>調進度</TVKeyHint>}
              <TVKeyHint name='返回'>收起按鈕</TVKeyHint>
            </span>
          </div>
          <TVTime at={time.current} duration={time.duration} />
          <div className='ui-tv-btns' data-tv-row>
            {!movie && (
              <TVBtn
                icon={SkipBack}
                disabled={!episodeIndex}
                onClick={() => switchEpisode(episodeIndex - 1)}
              >
                上一集
              </TVBtn>
            )}
            <TVBtn
              icon={isPlaying ? Pause : Play}
              data-tv-first={button === 'play' || undefined}
              onClick={() => {
                // 暫停或繼續之後都把按鈕收起來，畫面才看得清楚
                togglePlay();
                setBar(false);
              }}
            >
              {isPlaying ? '暫停' : ended ? '從頭播' : '播放'}
            </TVBtn>
            {!movie && (
              <>
                <TVBtn
                  icon={SkipForward}
                  disabled={number >= total}
                  onClick={() => switchEpisode(episodeIndex + 1)}
                >
                  下一集
                </TVBtn>
                <TVBtn
                  icon={ListVideo}
                  data-tv-first={button === 'episodes' || undefined}
                  onClick={() => openPane('episodes')}
                >
                  選集
                </TVBtn>
              </>
            )}
            <TVBtn
              icon={Replace}
              data-tv-first={button === 'source' || undefined}
              onClick={() => openPane('source')}
            >
              換來源
            </TVBtn>
            <TVBtn
              icon={Settings}
              data-tv-first={button === 'settings' || undefined}
              onClick={() => openPane('settings')}
            >
              設定
            </TVBtn>
            <TVBtn
              icon={Info}
              data-tv-first={button === 'about' || undefined}
              onClick={() => openPane('about')}
            >
              介紹
            </TVBtn>
            <TVBtn icon={Heart} on={favorited} onClick={toggleFavorite}>
              {favorited ? '已收藏' : '收藏'}
            </TVBtn>
          </div>
        </div>
      )}

      {waiting && (
        <TVWait
          title={
            stalled
              ? '影片還在讀取'
              : !coming
              ? '正在打開影片'
              : coming === 1
              ? '正在打開電影'
              : `正在打開第 ${number} 集`
          }
          text={[showTitle, active && resumeAt && `會從 ${resumeAt} 接著播`]
            .filter(Boolean)
            .join('　')}
          note={active ? `正在連${active.source_name || '來源'}` : '正在找來源'}
        >
          {next && (
            <TVBtn icon={Replace} data-tv-first onClick={giveUp}>
              不等了，換下一個來源
            </TVBtn>
          )}
          {/* 找到別的來源時換一顆新的，焦點才會移到「不等了」 */}
          <TVBtn
            key={next ? 'back' : 'only-back'}
            onClick={() => goBack(router, '/tv')}
          >
            返回
          </TVBtn>
        </TVWait>
      )}

      {failed && (
        <TVFail
          title={
            active || others.length
              ? `${active?.source_name || '這個來源'}播不出來`
              : '這部片現在打不開'
          }
          text={failText()}
        >
          {next && (
            <TVBtn icon={Replace} data-tv-first onClick={giveUp}>
              換下一個來源
            </TVBtn>
          )}
          {/* 說播不出來之後才找到別的來源：也換一顆新的，焦點才會移過去 */}
          <TVBtn
            key={next ? 'retry' : 'only-retry'}
            icon={RefreshCw}
            data-tv-first={!next || undefined}
            onClick={retry}
          >
            再試一次
          </TVBtn>
          {(others.length > 0 || bridgeLines.length > 1) && (
            <TVBtn onClick={() => openPane('source')}>
              {others.length ? '自己選來源' : '自己選線路'}
            </TVBtn>
          )}
          <TVBtn onClick={() => goBack(router, '/tv')}>返回</TVBtn>
        </TVFail>
      )}

      {volume.showing && <TVVolume level={volume.level} />}
      {said && !waiting && !failed && !pane && (
        <div className='ui-tv-said' role='status'>
          <Check className='ui-ic' aria-hidden />
          <span>{said}</span>
        </div>
      )}
      {digits && (
        <TVBanner
          number={typed}
          name={typedOk ? `第 ${typed} 集` : `沒有第 ${typed} 集`}
          note={
            typedOk
              ? getTVEpisodeName(
                  detail?.episodes_titles?.[typed - 1],
                  typed - 1
                )
              : `這部片到第 ${total} 集`
          }
        />
      )}

      {pane && (
        <TVPlayerPane
          tab={pane}
          movie={movie}
          onTab={setPane}
          onClose={() => setPane(null)}
        >
          {pane === 'episodes' && detail && (
            <TVEpisodes
              detail={detail}
              now={episodeIndex}
              seen={Math.max(episodeIndex, watched)}
              progress={canSeek ? time.current / time.duration : 0}
              onPick={(index) => {
                setPane(null);
                switchEpisode(index);
              }}
            />
          )}
          {pane === 'source' && (
            <TVSources
              sources={sources}
              current={activeKey}
              tests={tests}
              testing={testing}
              note={
                resumeAt ? `換了會從 ${resumeAt} 接著播` : '換了會從頭開始播'
              }
              onRetest={() => void runTests(sources, true)}
              onPick={switchSource}
              lines={bridgeLines.length > 1 && !target ? bridgeLines : []}
              line={activeBridgeLine?.name}
              onPickLine={switchLine}
            />
          )}
          {pane === 'settings' && (
            <TVPlayerSettings
              rate={playbackRate}
              onRate={setPlaybackRate}
              danmaku={danmakuEnabled}
              danmakuNote={
                danmakuEnabled ? DANMAKU_NOTES[danmakuState] : undefined
              }
              onDanmaku={() => setDanmakuEnabled(!danmakuEnabled)}
              look={danmakuLook}
              onLook={setDanmakuLook}
              skipAds={adFilterEnabled}
              onSkipAds={() => {
                // 去廣告要重新載入，先記住現在播到哪裡
                setStartTime(timeRef.current.current);
                setAdFilterEnabled(!adFilterEnabled);
              }}
              muted={volume.muted}
              onMuted={volume.toggleMute}
              full={full}
              onFull={toggleFullscreen}
            />
          )}
          {pane === 'about' && detail && (
            <TVPlayerAbout detail={detail} now={episodeIndex} movie={movie} />
          )}
        </TVPlayerPane>
      )}
    </TVLayout>
  );
}

export default function TVPlayPage() {
  return (
    <Suspense fallback={null}>
      <TVPlayClient />
    </Suspense>
  );
}
