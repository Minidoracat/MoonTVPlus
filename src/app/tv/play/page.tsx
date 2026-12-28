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
  migratePlayRecord,
  savePlayRecord,
} from '@/lib/db.client';
import { isDuanjuTypeName } from '@/lib/duanju.client';
import { isDubSet, isOtherVoice, sameFile } from '@/lib/dub';
import { isRemake, spaced, splitKey } from '@/lib/film';
import { goBack, replaceUrl } from '@/lib/layers';
import { type Spot, fewerText, landOn, resumeSpot } from '@/lib/play-link';
import {
  isTooShort,
  shouldBlockSuspiciousAutoNext,
} from '@/lib/playback-auto-next';
import { loadTVPlayerUpDownAction } from '@/lib/tv-preferences';
import { getTVSearchYear } from '@/lib/tv-search';
import {
  mergeTVBoxBridgePlaybackSources,
  restoreTVBoxBridgePlaybackLine,
} from '@/lib/tvbox-bridge.playback';
import {
  getActiveTVBoxBridgeLine,
  getTVBoxBridgeLines,
} from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';
import { isAdultType } from '@/lib/yellow';
import { dubPlaying, knownPlays } from '@/hooks/useDubs';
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
  const [time, setTime] = useState({ current: 0, duration: 0 });
  /** 這個來源沒有原本那一集、先播別集時，記著原本看到哪裡 */
  const [kept, setKept] = useState<Spot | null>(null);
  /** 正要換過去、還沒換好的來源 */
  const [target, setTarget] = useState<SearchResult | null>(null);
  /** 換不過去的來源；現在用的還是 detail */
  const [missed, setMissed] = useState<SearchResult | null>(null);
  /** 換過去要播第幾個檔（一筆來源放了幾種配音時）；再試一次也播這個 */
  const fileRef = useRef<number>();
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
  /** 影片載入時從第幾秒開始 */
  const startRef = useRef(0);
  /** 這次載入真的播出來過 */
  const playedRef = useRef(false);
  /** 把現在看到哪裡寫進紀錄 */
  const saveRef = useRef(() => undefined as void);
  /** 換來源前的那筆紀錄；新的來源真的播出來才搬過去，首頁不會同一部出現兩張 */
  const movingRef = useRef<string | null>(null);
  /** 直接連不上、改由伺服器轉播的來源 */
  const relayRef = useRef('');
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
  const initialIndex = Math.max(0, Number(searchParams.get('index')) || 0);
  const explicitIndex = searchParams.has('index');
  /** 詳情頁換了來源、要接著看時，跟 index 一起帶來從第幾秒播 */
  const carried = explicitIndex && searchParams.has('t');
  const initialTime = carried
    ? Math.max(0, Number(searchParams.get('t')) || 0)
    : 0;
  const requestedLine = searchParams.get('line');
  /** 詳情頁換了來源時，原本那個來源的紀錄 */
  const recordFrom = searchParams.get('from');
  const year = searchParams.get('year');
  const stype = searchParams.get('stype');
  const searchQuery = searchParams.get('q');
  const playbackParams = searchParams.toString();
  const bridgeLines = getTVBoxBridgeLines(detail || {});
  const activeBridgeLine = getActiveTVBoxBridgeLine(detail || {});

  /** 短劇一集本來就短，不用防「只播了廣告」 */
  const isDuanju = isDuanjuTypeName(detail?.type_name || detail?.class || '');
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
  // 現在用的（或正要換過去的）來源，以及播不出來的是哪一個
  const active = target ?? detail;
  const activeKey = active ? sourceKey(active) : `${source}-${id}`;
  const broken = missed ?? active;
  const brokenKey = broken ? sourceKey(broken) : activeKey;
  const others = sources.filter((item) => sourceKey(item) !== brokenKey);
  /** 換不過去，但原本那個還好好的：先換回去 */
  const back = Boolean(missed && detail && !tried.includes(activeKey));
  const playing = detail?.episodes_titles;
  const dub = dubPlaying(detail ?? { title: title ?? '' }, episodeIndex);
  /** 推薦的下一個；配音不一樣的不推薦，那要自己選 */
  const better = sortSources(others, tests)
    .filter(
      (item) =>
        !tried.includes(sourceKey(item)) &&
        tests.get(sourceKey(item))?.status !== 'bad'
    )
    .flatMap((item) =>
      knownPlays(item, episodeIndex, playing).map((play) => ({ ...play, item }))
    )
    .find((play) => !isOtherVoice(play.dub, dub));
  const next = (back && detail) || better?.item;
  const nextFile = back ? undefined : better?.file;
  /** 原本的來源連不上時，找到的可能是同名的翻拍 */
  const isOther = (item: SearchResult) =>
    isRemake(detail ? detail.year : year, item.year);
  /** 真的看到哪裡；換來源、換線路都從這裡接，翻拍是另一部，從頭播 */
  const place = kept ?? { index: episodeIndex, at: time.current };
  const placeIn = (item?: SearchResult): Spot =>
    item && isOther(item) ? { index: 0, at: 0 } : place;
  const { at: nextAt } = placeIn(next);
  const resumeAt =
    nextAt > 1
      ? `${kept ? `第 ${kept.index + 1} 集 ` : ''}${formatTVTime(nextAt)}`
      : '';
  /** 正在打開的是第幾集、從第幾秒開始 */
  const opening = target
    ? placeIn(target)
    : { index: episodeIndex, at: time.current };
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
    // 換成另一部片：先把這一部看到哪裡寫好，下面會換成新的時間
    saveRef.current();
    playedRef.current = false;
    movingRef.current = recordFrom;
    timeRef.current = { current: initialTime, duration: 0 };
    setTime(timeRef.current);
    setLoading(true);
    setVideoLoading(true);
    setError('');
    setPlaybackError(false);
    setDetail(null);
    setTarget(null);
    setMissed(null);
    setTried([]);
    setPlayback(null);
    setFound([]);
    setKept(null);
    setEpisodeIndex(initialIndex);

    const fail = (message: string) => {
      if (mine !== switchRef.current) return;
      setError(message);
      setLoading(false);
    };
    /** 上次看到哪裡。先記著，這個來源播不出來時，換過去也從這裡接著播 */
    const recall = async (oldSource: string, oldId: string) => {
      const record = await readRecord(oldSource, oldId);
      if (mine !== switchRef.current || explicitIndex || !record?.index)
        return record;
      const { index, at } = resumeSpot(record);
      setEpisodeIndex(index);
      timeRef.current = { current: at, duration: 0 };
      setTime(timeRef.current);
      return record;
    };
    const begin = async (first: SearchResult) => {
      const record = await recall(first.source, first.id);
      if (mine !== switchRef.current) return;
      setTarget(first);
      let ready: SearchResult;
      try {
        ready = await restoreTVBoxBridgePlaybackLine(
          await loadPlayable(first),
          requestedLine,
          async () => record?.line
        );
      } catch (reason) {
        if (mine !== switchRef.current) return;
        setTarget(null);
        setMissed(first);
        fail(getTVErrorMessage(reason, '這個來源現在連不上'));
        return;
      }
      if (mine !== switchRef.current) return;
      const count = ready.episodes.length;
      // 看完一種配音，下次不接另一種
      const last = record?.index
        ? resumeSpot(
            record,
            isDubSet(ready.episodes_titles) ? record.index : count
          )
        : undefined;
      const seen = last?.index ?? 0;
      const land = landOn(
        count,
        explicitIndex
          ? { index: initialIndex, at: initialTime }
          : last ?? { index: ready.initialEpisodeIndex || 0, at: 0 }
      );
      startRef.current = land.startTime;
      setTarget(null);
      setDetail(ready);
      setEpisodeIndex(land.index);
      setKept(land.kept);
      if (land.kept) setSaid(fewerText(count, land.index));
      setWatched(carried ? Math.max(seen, initialIndex) : seen);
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
        else void begin(first);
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
    initialTime,
    carried,
    requestedLine,
    recordFrom,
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
      setMissed(null);
      setError('');
      setPlaybackError(false);
      setVideoLoading(true);
      setIsPlaying(false);
      setIsBuffering(false);
      playedRef.current = false;
      timeRef.current = { current: startRef.current, duration: 0 };
      setTime(timeRef.current);
      if (!detail.episodes?.[episodeIndex]) {
        setError('這條線路沒有這一集，換一條線路或換來源試試');
        return;
      }
      try {
        const result = await resolveTVEpisodePlayback(
          detail.episodes[episodeIndex],
          detail.source,
          detail.proxyMode || relayRef.current === sourceKey(detail)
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
  }, [detail, episodeIndex, retryNonce, loading]);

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
    // 正在換來源時不跳：換好會從原本那一集接著播
    if (target || index < 0 || index >= total) return;
    setBar(true);
    setButton('play');
    setSeek(null);
    // 自己選了集數，之後就照這一集記；原本看到哪裡的那筆留著
    if (kept && detail) {
      movingRef.current = null;
      // 選的就是正在播的那一集：不會重新播，網址在這裡清
      if (index === episodeIndex) syncUrl(detail, null);
    }
    setKept(null);
    // 最後一集播到片尾、或選到正在看的那一集：不要從頭來
    if (index === episodeIndex) return;
    startRef.current = 0;
    // 先收掉舊影片，它晚到的時間才不會算到新的這一集
    setPlayback(null);
    setEpisodeIndex(index);
  };

  const onTime = (current: number, duration: number) => {
    timeRef.current = { current, duration };
    setTime(timeRef.current);

    const video = videoRef.current;
    if (!video) return;
    if (!playedRef.current && !video.paused) {
      // 真的播出來了：馬上寫一次，集數和線路才會記住
      playedRef.current = true;
      saveRef.current();
      // 看到哪裡已經有紀錄了，網址不能還寫著一開始選的那一集
      if (detail && explicitIndex && !kept) syncUrl(detail, null);
    }
    if (!skipConfig?.enable || !duration) return;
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
      (isDuanju || !isTooShort(current)) &&
      skippedOutroRef.current !== episodeKey &&
      !isDubSet(playing)
    ) {
      skippedOutroRef.current = episodeKey;
      switchEpisode(episodeIndex + 1);
    }
  };

  const onEnded = () => {
    const { current, duration } = timeRef.current;
    // 後面那個檔是另一種配音，不是下一集
    if (isDubSet(playing)) return;
    // 只播了廣告就結束的不接
    if (isDuanju || !shouldBlockSuspiciousAutoNext(current, duration)) {
      switchEpisode(episodeIndex + 1);
    }
  };

  useEffect(() => {
    // 先播別集的這段時間不寫，不然原本看到第幾集就沒了
    if (loading || !detail || kept) return;
    const line = getActiveTVBoxBridgeLine(detail)?.name;
    const saveProgress = () => {
      // 還沒播出來、或根本播不出來時不要蓋掉之前的紀錄
      if (!playedRef.current) return;
      const playTime = Number.isFinite(timeRef.current.current)
        ? Math.floor(timeRef.current.current || 0)
        : 0;
      const totalTime = Number.isFinite(timeRef.current.duration)
        ? Math.floor(timeRef.current.duration || 0)
        : 0;

      // 参考 /play：无有效进度时不保存；同一秒/同一集重复触发不保存，避免网络里刷 /api/playrecords。
      if (playTime <= 0 && totalTime <= 0) return;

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
        is_duanju: isDuanju || undefined,
        is_adult: isAdultType(detail.type_name) || undefined,
        line,
      };
      const from = movingRef.current;
      // 換走之前最後一次寫的還是原本那個來源，那次不用搬
      const move =
        from && from !== generateStorageKey(detail.source, detail.id);
      const old = move ? splitKey(from) : null;
      if (move) movingRef.current = null;
      // 旧线路的清理保存先完成，避免覆盖刚选中的线路记录。
      progressSaveQueueRef.current = progressSaveQueueRef.current
        .then(() =>
          old
            ? migratePlayRecord(
                old.source,
                old.id,
                detail.source,
                detail.id,
                record
              )
            : savePlayRecord(detail.source, detail.id, record)
        )
        .catch(() => undefined);
    };

    saveRef.current = saveProgress;
    // 先播別集時選了正在播的這一集，從這時候開始記；暫停著也要記
    saveProgress();
    const timer = window.setInterval(saveProgress, 20000);
    return () => {
      window.clearInterval(timer);
      saveProgress();
      saveRef.current = () => undefined;
    };
  }, [detail, episodeIndex, title, loading, kept, isDuanju]);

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
      is_adult: isAdultType(detail.type_name) || undefined,
    });
  };

  /** spot 是 null：看到哪裡已經寫進紀錄，網址就不用再帶 */
  const updatePlaybackUrl = (item: SearchResult, spot: Spot | null) => {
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
    // 換成翻拍就是看那一部了，重新整理才會找到同一年的來源
    if (isRemake(nextUrl.searchParams.get('year'), item.year))
      nextUrl.searchParams.set('year', getTVSearchYear(item));
    const line = getActiveTVBoxBridgeLine(item)?.name;
    if (line) nextUrl.searchParams.set('line', line);
    else nextUrl.searchParams.delete('line');
    if (!spot) {
      nextUrl.searchParams.delete('index');
      nextUrl.searchParams.delete('t');
      nextUrl.searchParams.delete('from');
    } else if (
      nextUrl.searchParams.has('index') ||
      spot.index >= item.episodes.length
    ) {
      // 先播別集的這段時間不寫紀錄，重新整理要靠網址接回原本看到的地方
      nextUrl.searchParams.set('index', String(spot.index));
      nextUrl.searchParams.set('t', String(Math.floor(spot.at)));
      if (movingRef.current)
        nextUrl.searchParams.set('from', movingRef.current);
      else nextUrl.searchParams.delete('from');
    }
    const nextParams = nextUrl.searchParams.toString();
    if (nextParams === previousParams) return;
    manualPlaybackParamsRef.current = nextParams;
    // Next.js 会保留内部 history 状态，并把外部 URL 更新同步到 useSearchParams。
    replaceUrl(nextUrl.href);
  };

  /** 面板那筆瀏覽紀錄先退完再改網址，不然會改到要退掉的那一筆 */
  const syncUrl = (item: SearchResult, spot: Spot | null) => {
    window.clearTimeout(urlTimerRef.current);
    urlTimerRef.current = window.setTimeout(() => {
      if (window.history.state?.uiLayer) syncUrl(item, spot);
      else updatePlaybackUrl(item, spot);
    }, 300);
  };

  /** 換好來源或線路：同一集、同一個時間接著播 */
  const playFrom = (item: SearchResult, label: string, file?: number) => {
    const count = item.episodes.length;
    const now = placeIn(item);
    const spot = { ...now, index: file ?? sameFile(count, now.index, playing) };
    const land = landOn(count, spot);
    const old = detail ?? { source, id };
    // 翻拍另外記一筆，原本那部看到哪裡不能動
    if (isOther(item)) movingRef.current = null;
    else if (old.source && old.id)
      movingRef.current ??= generateStorageKey(old.source, old.id);
    startRef.current = land.startTime;
    setDetail(item);
    setEpisodeIndex(land.index);
    setKept(land.kept);
    setSaid(
      `已換成${spaced(label)}${
        land.kept
          ? `，${fewerText(count, land.index)}`
          : land.startTime
          ? `，從 ${formatTVTime(land.startTime)} 接著播`
          : ''
      }`
    );
    syncUrl(item, spot);
  };

  /** 準備換來源、換線路：收起面板、忘掉上一次的錯誤 */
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
    setTarget(null);
    setMissed(null);
    setPlayback(null);
  };

  const switchLine = (lineName: string) => {
    const line = bridgeLines.find((item) => item.name === lineName);
    if (!detail || !line?.episodes.length) return;
    if (activeBridgeLine?.name === lineName && !failed) {
      setPane(null);
      return;
    }
    beginSwitch();
    playFrom(
      {
        ...detail,
        activeLine: line.name,
        episodes: line.episodes,
        episodes_titles: line.episodes_titles,
        vod_total: line.episodes.length,
      },
      line.name
    );
  };

  const switchSource = async (item: SearchResult, file?: number) => {
    const same = detail && sourceKey(detail) === sourceKey(item);
    if (same && file !== undefined && file !== episodeIndex) {
      beginSwitch();
      playFrom(detail, detail.source_name || detail.source, file);
      return;
    }
    if (same && !target && !failed) {
      setPane(null);
      return;
    }
    // 播不出來、不想等才換掉的，之後就不再推薦它
    if ((failed || waiting) && sourceKey(item) !== brokenKey)
      setTried((keys) => [...keys, brokenKey]);
    beginSwitch();
    if (same) {
      startRef.current = timeRef.current.current;
      setRetryNonce((value) => value + 1);
      return;
    }
    const mine = switchRef.current;
    fileRef.current = file;
    setTarget(item);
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
      playFrom(ready, ready.source_name || ready.source, file);
    } catch (err) {
      if (mine !== switchRef.current) return;
      // 現在用的還是原本那個來源，它的線路才選得到
      setTarget(null);
      setMissed(item);
      setError(getTVErrorMessage(err, '這個來源現在連不上，換一個試試'));
    }
  };

  const retry = () => {
    if (broken) void switchSource(broken, missed ? fileRef.current : undefined);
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

    if (key === 'playpause') {
      if (!waiting && !failed) togglePlay();
      return true;
    }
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
    if (back) {
      return `原本的${active?.source_name || '來源'}還在${
        resumeAt ? `，會從 ${resumeAt} 接著播` : ''
      }。`;
    }
    if (next) {
      const how =
        nextTest?.status === 'ok'
          ? `，剛才測試${speedText(nextTest).text}`
          : '';
      return `換一個來源${
        resumeAt ? `，會從 ${resumeAt} 接著播` : '試試'
      }。下一個是${next.source_name || next.source}${how}${
        isOther(next) ? `，片名一樣，不過是 ${next.year} 年的版本` : ''
      }。`;
    }
    if (others.length)
      return '其他來源也都試過了，還是播不出來。可以再試一次，或晚點再回來看。';
    return broken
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
          startTime={startRef.current}
          onTime={onTime}
          onEnded={onEnded}
          onPlayingChange={setIsPlaying}
          onBufferingChange={setIsBuffering}
          onLoadingChange={(value) => {
            setVideoLoading(value);
            const duration = videoRef.current?.duration;
            if (value || !duration) return;
            timeRef.current = { ...timeRef.current, duration };
            setTime(timeRef.current);
          }}
          onError={() => {
            // 還沒播出來就失敗，多半是這裡直接連不上：改由伺服器轉播再試一次
            if (
              detail &&
              !playedRef.current &&
              relayRef.current !== sourceKey(detail) &&
              /^https?:.*\.m3u/i.test(playback.url)
            ) {
              relayRef.current = sourceKey(detail);
              setRetryNonce((value) => value + 1);
              return;
            }
            setPlaybackError(true);
          }}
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
              : `正在打開第 ${opening.index + 1} 集`
          }
          text={[
            showTitle,
            active &&
              opening.at > 1 &&
              `會從 ${formatTVTime(opening.at)} 接著播`,
          ]
            .filter(Boolean)
            .join('　')}
          note={active ? `正在連${active.source_name || '來源'}` : '正在找來源'}
        >
          {next && (
            <TVBtn
              icon={Replace}
              data-tv-first
              onClick={() => void switchSource(next, nextFile)}
            >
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
            broken || others.length
              ? `${broken?.source_name || '這個來源'}播不出來`
              : '這部片現在打不開'
          }
          text={failText()}
        >
          {next && (
            <TVBtn
              icon={Replace}
              data-tv-first
              onClick={() => void switchSource(next, nextFile)}
            >
              {back
                ? `換回${next.source_name || '原本的來源'}`
                : '換下一個來源'}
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
          {(others.length > 0 ||
            bridgeLines.length > 1 ||
            isDubSet(playing)) && (
            <TVBtn onClick={() => openPane('source')}>
              {bridgeLines.length > 1 && !others.length
                ? '自己選線路'
                : '自己選來源'}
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
              file={episodeIndex}
              tests={tests}
              testing={testing}
              note={
                resumeAt ? `換了會從 ${resumeAt} 接著播` : '換了會從頭開始播'
              }
              onRetest={() => void runTests(sources, true)}
              onPick={switchSource}
              lines={bridgeLines.length > 1 ? bridgeLines : []}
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
                startRef.current = timeRef.current.current;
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
