/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import type Artplayer from 'artplayer';
import clsx from 'clsx';
import {
  Download,
  Ellipsis,
  Film,
  HardDrive,
  Heart,
  Link as LinkIcon,
  Pencil,
  RefreshCw,
  Replace,
  ScreenShare,
  Search,
  SearchX,
  Tv,
  Users,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/play.css';

import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import { createAnime4KRenderer } from '@/lib/anime4k';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  clearDanmakuCacheByTitle,
  convertDanmakuFormat,
  getDanmakuById,
  getDanmakuFromCache,
  getEpisodes,
  initDanmakuModule,
  loadDanmakuDisplayState,
  loadDanmakuSettings,
  saveDanmakuDisplayState,
  saveDanmakuSettings,
  searchAnime,
} from '@/lib/danmaku/api';
import {
  getCachedDanmakuEpisodes,
  setCachedDanmakuEpisodes,
} from '@/lib/danmaku/episodes-cache';
import { cleanEpisodeDisplayName } from '@/lib/danmaku/format';
import {
  getDanmakuAnimeId,
  getDanmakuSearchKeyword,
  getDanmakuSourceIndex,
  getManualDanmakuSelection,
  saveDanmakuAnimeId,
  saveDanmakuSearchKeyword,
  saveDanmakuSourceIndex,
  saveManualDanmakuSelection,
} from '@/lib/danmaku/selection-memory';
import type { DanmakuAnime, DanmakuComment, DanmakuSelection, DanmakuSettings } from '@/lib/danmaku/types';
import {
  deleteFavorite,
  deleteSkipConfig,
  generateStorageKey,
  getAllPlayRecords,
  getCachedPlayRecordsSnapshot,
  getDanmakuFilterConfig,
  getEpisodeFilterConfig,
  getLatestPlayRecords,
  getSkipConfig,
  isFavorited,
  keepMarks,
  migratePlayRecord,
  saveFavorite,
  savePlayRecord,
  saveSkipConfig,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { getDoubanDetail } from '@/lib/douban.client';
import { downloadDB } from '@/lib/download-db';
import {
  isDuanjuTypeName,
  isDuanjuVerticalDisabled,
} from '@/lib/duanju.client';
import { isDubSet, isOtherDub, sameFile, splitDub } from '@/lib/dub';
import { isEpisodeHiddenByFilter, normalizeEpisodeFilterConfig } from '@/lib/episode-filter';
import {
  buildEpisodeProgressContentKey,
  loadLocalEpisodeProgress,
  pruneLocalEpisodeProgressStorage,
  saveLocalEpisodeProgress,
} from '@/lib/episode-progress';
import type { EpisodeTitleCorrection } from '@/lib/episode-title-correction';
import {
  EPISODE_TITLE_CORRECTION_EVENT,
  getEpisodeTitleCorrection,
} from '@/lib/episode-title-correction';
import { findSaved, spaced, splitKey } from '@/lib/film';
import { closeness, otherDubs, sameTitles, titleKey } from '@/lib/film-title-match';
import { dropHidden } from '@/lib/hide-rules';
import {
  createAdFilteringHlsLoader,
  loadCustomAdFilterCode,
} from '@/lib/hls-ad-filter.client';
import { seiFixLoader } from '@/lib/hls-sei-fix';
import { getIndexedDBVideoPlaybackUrl } from '@/lib/indexeddb-video-cache';
import {
  isIOSDevice,
  isIOSStandaloneWebApp,
  supportsProgrammaticPictureInPicture,
} from '@/lib/ios-pwa';
import { replaceUrl, useLayer } from '@/lib/layers';
import { isNetdiskSource, normalizeNetdiskSource } from '@/lib/netdisk/source';
import {
  type Spot,
  fewerText,
  goPlay,
  landOn,
  playHref,
  resumeSpot,
} from '@/lib/play-link';
import { episodeLabel } from '@/lib/play-panel';
import {
  isTooShort,
  shouldBlockSuspiciousAutoNext,
} from '@/lib/playback-auto-next';
import {
  calculateSeekTime,
  DEFAULT_QUICK_FORWARD_SECONDS,
  DEFAULT_SEEK_STEP_SECONDS,
  loadStoredSeconds,
  QUICK_FORWARD_STORAGE_KEY,
  SEEK_STEP_STORAGE_KEY,
} from '@/lib/player-seek-settings';
import {
  getRecommendationCache,
  recommendationCacheKeys,
  setRecommendationCache,
} from '@/lib/recommendations/cache';
import { adultBlockedNotice, searchCacheKey } from '@/lib/safe-mode.client';
import { searchAgain } from '@/lib/search-again';
import { appendSpecialSourceParam, isSpecialSourceContext, searchHref } from '@/lib/special-source.client';
import {
  convertSubtitleFileToVttObjectUrl,
  CUSTOM_SUBTITLE_ACCEPT,
} from '@/lib/subtitle-converter';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import {
  type CastMedia,
  type CastTV,
  castNexts,
  castUrl,
  looksHls,
} from '@/lib/tv-cast';
import {
  probeTVBoxBridgePlaybackLines,
  resolveTVBoxBridgePlaybackUrl,
} from '@/lib/tvbox-bridge.client';
import {
  mergeTVBoxBridgePlaybackSources,
  restoreTVBoxBridgePlaybackLine,
} from '@/lib/tvbox-bridge.playback';
import {
  buildSourceTestKey,
  getActiveTVBoxBridgeLine,
  getTVBoxBridgeLines,
  isTVBoxBridgeSource,
  resolveEpisodeIndexForLine,
  TVBOX_BRIDGE_MAX_SEARCH_SOURCES,
  TVBOX_BRIDGE_MAX_TEST_LINES,
} from '@/lib/tvbox-bridge.shared';
import { DanmakuFilterConfig, EpisodeFilterConfig, SearchResult, SourceVideoInfo } from '@/lib/types';
import { base58Decode, getVideoResolutionFromM3u8, processImageUrl, SpeedTestError } from '@/lib/utils';
import { isAdultType } from '@/lib/yellow';
import { castAt, findCastTV, useCastTV } from '@/hooks/useCastTV';
import { dubPlaying } from '@/hooks/useDubs';
import { useEnableAIComments } from '@/hooks/useEnableAIComments';
import { useEnableComments } from '@/hooks/useEnableComments';
import {
  getRoomRemotePlaybackRate,
  isRemoteRoomRateActive,
  usePlaySync,
} from '@/hooks/usePlaySync';

import AIComments from '@/components/AIComments';
import CorrectDialog from '@/components/CorrectDialog';
import DanmakuFilterSettings from '@/components/DanmakuFilterSettings';
import DoubanComments from '@/components/DoubanComments';
import DownloadEpisodeSelector from '@/components/DownloadEpisodeSelector';
import EpisodeSelector, { type PlayTab } from '@/components/EpisodeSelector';
import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import PageLayout from '@/components/PageLayout';
import PansouSearch from '@/components/PansouSearch';
import AboutTab from '@/components/play/AboutTab';
import CastRemote from '@/components/play/CastRemote';
import CastSheet from '@/components/play/CastSheet';
import { clock } from '@/components/play/clock';
import MoreSheet from '@/components/play/MoreSheet';
import { findNextSource } from '@/components/play/next-source';
import PlayerBar, {
  BAR_CONTROL,
  OVER_LAYER,
  PLAYER_WORDS,
} from '@/components/play/PlayerBar';
import PlayerNotice from '@/components/play/PlayerNotice';
import SettingsSheet from '@/components/play/SettingsSheet';
import {
  EpisodesSheet,
  ExternalSheet,
  FullscreenSheet,
  KeysSheet,
} from '@/components/play/SmallSheets';
import TogetherSheet from '@/components/play/TogetherSheet';
import PwaSafariPrompt from '@/components/PwaSafariPrompt';
import { useSite } from '@/components/SiteProvider';
import SmartRecommendations from '@/components/SmartRecommendations';
import {
  Btn,
  Empty,
  Field,
  Note,
  Pic,
  Poster,
  Rail,
  Rate,
  Sec,
  Sheet,
  toast,
  Tool,
} from '@/components/ui';
import { unreadText } from '@/components/watch-room/room';
import {
  RoomChat,
  RoomPeople,
  RoomTools,
  RoomWho,
} from '@/components/watch-room/RoomParts';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import { useDownload } from '@/contexts/DownloadContext';

const AIChatPanel = dynamic(() => import('@/components/AIChatPanel'));
const DetailPanel = dynamic(() => import('@/components/DetailPanel'));

// 扩展 HTMLVideoElement 类型以支持 hls 属性
declare global {
  interface HTMLVideoElement {
    hls?: any;
  }
}

// Wake Lock API 类型声明
interface WakeLockSentinel {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
  removeEventListener(type: 'release', listener: () => void): void;
}

interface PlayFallbackRecommendation {
  key: string;
  item: SearchResult;
  year?: string;
  type: 'movie' | 'tv';
  /** 集數最多的那一筆：各來源切法不同，有的只放一季 */
  fullest: SearchResult;
  sourceNames: string[];
  doubanId?: number;
  /** 像到可以問「是不是這部」 */
  near?: boolean;
  /** 整部不分季，全放在這一筆 */
  whole?: boolean;
}

interface SearchCachePayload {
  status: 'complete' | 'partial';
  results: SearchResult[];
  query: string;
  updatedAt: number;
}

type CustomSubtitleEngine = 'native' | 'jassub' | 'bitsub';
type PlaybackSourceBadge = 'local' | 'offline' | null;
/** from：紀錄在哪個來源。null 是接手別人投的，自己原本那一筆不能搬走 */
type KeptSpot = Spot & { from?: [source: string, id: string] | null };
type HarmonyHlsPlaybackMode = 'hlsjs' | 'native';
type NetdiskHlsPlaybackMode = 'hlsjs' | 'native';

interface CustomSubtitleState {
  name: string;
  format: string;
  episodeIndex: number;
  engine: CustomSubtitleEngine;
  url?: string;
  content?: string;
  /** bitsub 引擎（PGS 位图字幕）的原始二进制内容 */
  binaryContent?: ArrayBuffer;
}

interface SourceSubtitleItem {
  label: string;
  url: string;
  fallbackUrl?: string;
  fallbackFormat?: string;
  format?: string;
  sourceFormat?: string;
  codec?: string;
  renderMode?: 'native' | 'jassub' | 'bitsub';
}

interface BitsubRendererInstance {
  dispose?: () => void;
}

interface JassubSubtitleInstance {
  setTrack?: (content: string) => void | Promise<void>;
  setTrackByUrl?: (url: string) => void | Promise<void>;
  freeTrack?: () => void | Promise<void>;
  destroy?: () => void | Promise<void>;
}

const PLAYBACK_RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const HARMONY_HLS_PLAYBACK_MODE_KEY = 'harmony_hls_playback_mode';
const NETDISK_HLS_PLAYBACK_MODE_KEY = 'netdisk_hls_playback_mode';
const JASSUB_ASSET_BASE = '/assets/jassub';
const JASSUB_CJK_FONT_FAMILY = 'noto sans cjk sc';
const JASSUB_CJK_FONT_URL = `${JASSUB_ASSET_BASE}/NotoSansCJK-Regular.ttc`;
const ADVANCED_SUBTITLE_FORMATS = new Set(['ass', 'ssa']);
const BITSUB_SUBTITLE_FORMATS = new Set(['pgs', 'sup']);
// libbitsub 以原生 ESM 形式自托管在 public/libbitsub/（由 next.config.js 从
// node_modules 拷贝），运行时绕过 webpack 加载，避免 wasm 胶水被 swc 压缩破坏。
// 注意必须运行时构造 URL：字面量 import('/libbitsub/...') 会被 OpenNext 的
// esbuild 在 server 产物里当作可解析模块而报 Could not resolve
const getBitsubModuleUrl = () =>
  new URL('/libbitsub/dist/index.js', window.location.href).href;

const isHlsPlaybackUrl = (url: string) =>
  /\.m3u8?(?:$|[/?#])/i.test(url) ||
  url.includes('/api/proxy-m3u8') ||
  url.includes('/api/proxy/vod/m3u8');

// AirPlay 代理令牌有效期 2 小时；剩余不足 1 小时就在下次初始化前换新，
// 保证投屏地址里的 pt 至少还能撑过一集。
const PLAYBACK_TOKEN_MIN_REMAINING_MS = 60 * 60 * 1000;
const PLAYBACK_TOKEN_RETRY_COOLDOWN_MS = 60 * 1000;

const SUBTITLE_OFF = '不顯示';
/** 還沒有集名時共用同一份，選集才不會一直重畫 */
const NO_TITLES: string[] = [];

/** 是哪一集：來源、影片、集數、線路 */
const spotOf = (film: SearchResult | null, index: number) =>
  `${film?.source}|${film?.id}|${index}|${film?.activeLine || ''}`;

/** 同時只開一張面板 */
type Panel =
  | 'more'
  | 'cast'
  | 'settings'
  | 'episodes'
  | 'episodeSettings'
  | 'fullscreen'
  | 'external'
  | 'keys'
  | 'together'
  | 'download'
  | 'netdisk'
  | 'correct'
  | 'detail'
  | 'ai'
  | 'rules'
  | 'safari';

function printLinePreferenceLog(event: string, data: Record<string, unknown>) {
  // 电视浏览器和部分日志面板会把额外的对象参数转成 [object Object]。
  console.log(`[线路优选] ${event} ${JSON.stringify(data)}`);
}

function PlayPageClient() {
  const LOCAL_TRANSCODER_BASE_URL = 'http://localhost:19080';
  const router = useRouter();
  const searchParams = useSearchParams();
  const enableComments = useEnableComments();
  const enableAIComments = useEnableAIComments();
  const { addDownloadTask } = useDownload();
  const { siteName } = useSite();

  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);
  // 讀資料要時間，這時人可能已經按返回離開了，不能改到別頁的網址
  const rewriteUrl = (edit: (params: URLSearchParams) => void) => {
    if (!openRef.current || window.location.pathname !== '/play') return;
    const url = new URL(window.location.href);
    edit(url.searchParams);
    replaceUrl(url.href);
  };

  // 获取 Proxy M3U8 Token
  const proxyToken = typeof window !== 'undefined' ? process.env.NEXT_PUBLIC_PROXY_M3U8_TOKEN || '' : '';

  // 获取用户认证信息
  const authInfo = typeof window !== 'undefined' ? getAuthInfoFromBrowserCookie() : null;

  // 离线下载功能配置
  const enableOfflineDownload = typeof window !== 'undefined'
    ? (window as any).RUNTIME_CONFIG?.ENABLE_OFFLINE_DOWNLOAD || false
    : false;
  const hasOfflinePermission = authInfo?.role === 'owner' || authInfo?.role === 'admin';

  // -----------------------------------------------------------------------------
  // 状态变量（State）
  // -----------------------------------------------------------------------------
  const [loading, setLoading] = useState(true);
  // 初始阶段/文案按入口定：带 source+id 是「获取详情」，directplay 是「准备直链」，
  // 都不该在首帧闪一下「搜索」（详见 initAll 里对应的赋值点）。
  const [loadingStage, setLoadingStage] = useState<
    'searching' | 'renaming' | 'preferring' | 'fetching' | 'ready'
  >(() =>
    searchParams.get('source') && searchParams.get('id')
      ? 'fetching'
      : 'searching'
  );
  // initAll 拿到详情后会把 source/id 写回 URL、删掉 prefer，进入时的参数先留一份
  const [initialLoadParams] = useState(() => ({
    source: searchParams.get('source'),
    id: searchParams.get('id'),
    prefer: searchParams.get('prefer'),
    line: searchParams.get('line'),
    reload: searchParams.get('_reload'),
  }));
  /** 挑來源時試到第幾個 */
  const [testing, setTesting] = useState<{ done: number; total: number } | null>(null);
  /** none：每個來源都沒有這部片；source：指定的來源拿不到，其他的還在找；其他是發生了什麼事 */
  const [error, setError] = useState<
    'none' | 'source' | { title: string; text: string } | null
  >(null);
  const [detail, setDetail] = useState<SearchResult | null>(null);
  // TMDB 分集名称（按 episode_number-1 索引），复用背景请求解析出的 tmdbId 获取
  const [tmdbEpisodeNames, setTmdbEpisodeNames] = useState<string[]>([]);
  // 背景请求解析出的 tmdbId 字符串（形如 "tv:123"），供拉取分集名复用
  const [resolvedTmdbIdStr, setResolvedTmdbIdStr] = useState<string | null>(
    null
  );
  // 已发起 TMDB 分集名请求的 id，避免重复拉取
  const tmdbEpisodesFetchedIdRef = useRef<string | null>(null);
  // 「禁用集数标题获取并切换」全局开关（本地设置，进入播放页时读取一次）
  const [globalTitleFetchDisabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('disableEpisodeTitleFetch') === 'true';
  });
  // 「手动矫正标题」按剧集配置：随当前标题 / 用户矫正而更新
  const [titleCorrection, setTitleCorrection] = useState<EpisodeTitleCorrection>(
    {}
  );

  // 收藏状态
  const [favorited, setFavorited] = useState(false);

  const [panel, setPanel] = useState<Panel | null>(null);
  const closePanel = () => setPanel(null);
  const [tab, setTab] = useState<PlayTab | null>(null);

  const [netdiskSearchEnabled, setNetdiskSearchEnabled] = useState(false);

  // AI问片状态
  // 開過就留著，關掉再開才接得上剛剛的對話
  const [hasOpenedAIChat, setHasOpenedAIChat] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiDefaultMessageWithVideo, setAiDefaultMessageWithVideo] = useState('');

  const [hasOpenedDetailPanel, setHasOpenedDetailPanel] = useState(false);

  // 電腦版的介紹、推薦放在別的位置，兩邊只畫一份，不然會抓兩次資料
  const [isWide, setIsWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)');
    const update = () => setIsWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // 检查AI功能是否启用
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const enabled =
        (window as any).RUNTIME_CONFIG?.AI_ENABLED &&
        (window as any).RUNTIME_CONFIG?.AI_ENABLE_PLAYPAGE_ENTRY;
      setAiEnabled(enabled);

      // 加载AI默认消息配置
      const defaultMsg = (window as any).RUNTIME_CONFIG?.AI_DEFAULT_MESSAGE_WITH_VIDEO;
      if (defaultMsg) {
        setAiDefaultMessageWithVideo(defaultMsg);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setNetdiskSearchEnabled(
        !!(window as any).RUNTIME_CONFIG?.NETDISK_SEARCH_ENABLED
      );
    }
  }, []);

  // 网页全屏状态 - 控制导航栏的显示隐藏
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);
  // 原生全屏状态
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  // 监听浏览器原生全屏事件
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFullscreen = !!document.fullscreenElement;
      setIsNativeFullscreen(isFullscreen);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  // 组件卸载时清理定时器
  useEffect(() => {
    return () => {
      clearRefreshTimer();
    };
  }, []);

  // 跳过片头片尾配置
  const [skipConfig, setSkipConfig] = useState<{
    enable: boolean;
    intro_time: number;
    outro_time: number;
  }>({
    enable: false,
    intro_time: 0,
    outro_time: 0,
  });
  const skipConfigRef = useRef(skipConfig);
  useEffect(() => {
    skipConfigRef.current = skipConfig;
  }, [
    skipConfig,
    skipConfig.enable,
    skipConfig.intro_time,
    skipConfig.outro_time,
  ]);

  // 快捷快进（P 键和控制栏按钮，默认 90 秒）
  const [quickForwardSeconds, setQuickForwardSeconds] = useState(() =>
    loadStoredSeconds(
      QUICK_FORWARD_STORAGE_KEY,
      DEFAULT_QUICK_FORWARD_SECONDS
    )
  );
  const quickForwardSecondsRef = useRef(quickForwardSeconds);
  useEffect(() => {
    quickForwardSecondsRef.current = quickForwardSeconds;
  }, [quickForwardSeconds]);

  // 左右方向键快进/倒退（默认 10 秒）
  const [seekStepSeconds, setSeekStepSeconds] = useState(() =>
    loadStoredSeconds(SEEK_STEP_STORAGE_KEY, DEFAULT_SEEK_STEP_SECONDS)
  );
  const seekStepSecondsRef = useRef(seekStepSeconds);
  useEffect(() => {
    seekStepSecondsRef.current = seekStepSeconds;
  }, [seekStepSeconds]);

  // 跳过检查的时间间隔控制
  const lastSkipCheckRef = useRef(0);

  // 去广告开关（从 localStorage 继承，默认 true）
  const [blockAdEnabled, setBlockAdEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('enable_blockad');
      if (v !== null) return v === 'true';
    }
    return true;
  });
  const blockAdEnabledRef = useRef(blockAdEnabled);
  useEffect(() => {
    blockAdEnabledRef.current = blockAdEnabled;
  }, [blockAdEnabled]);

  // 本地设置「禁用短剧竖屏模式」：影响是否渲染「短剧模式」入口，
  // 所以挂载后再读 localStorage，别让 SSR/CSR 首屏不一致
  const [duanjuVerticalDisabled, setDuanjuVerticalDisabled] = useState(false);
  useEffect(() => {
    setDuanjuVerticalDisabled(isDuanjuVerticalDisabled());
  }, []);

  // 工具栏去广告开关：用于外部播放器及鸿蒙原生 HLS，默认 false
  const [externalPlayerAdBlock, setExternalPlayerAdBlock] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('external_player_adblock');
      if (v !== null) return v === 'true';
    }
    return false;
  });
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('external_player_adblock', String(externalPlayerAdBlock));
    }
  }, [externalPlayerAdBlock]);

  // 自定义去广告代码（从服务器获取并缓存）
  const customAdFilterCodeRef = useRef<string>('');

  // 初始化时获取自定义去广告代码（缓存/版本校验都在 lib/hls-ad-filter.client 里）
  useEffect(() => {
    let cancelled = false;
    loadCustomAdFilterCode().then((code) => {
      if (!cancelled) customAdFilterCodeRef.current = code;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Anime4K超分相关状态
  const [webGPUSupported, setWebGPUSupported] = useState<boolean>(false);
  const [anime4kEnabled, setAnime4kEnabled] = useState<boolean>(false);
  const [anime4kMode, setAnime4kMode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('anime4k_mode');
      if (v !== null) return v;
    }
    return 'ModeA';
  });
  const [anime4kScale, setAnime4kScale] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('anime4k_scale');
      if (v !== null) return parseFloat(v);
    }
    return 2.0;
  });
  const anime4kRef = useRef<any>(null);
  const anime4kEnabledRef = useRef(anime4kEnabled);
  const anime4kModeRef = useRef(anime4kMode);
  const anime4kScaleRef = useRef(anime4kScale);
  useEffect(() => {
    anime4kEnabledRef.current = anime4kEnabled;
    anime4kModeRef.current = anime4kMode;
    anime4kScaleRef.current = anime4kScale;
  }, [anime4kEnabled, anime4kMode, anime4kScale]);

  // 检测WebGPU支持
  useEffect(() => {
    const checkWebGPUSupport = async () => {
      if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
        setWebGPUSupported(false);
        console.log('WebGPU不支持：浏览器不支持WebGPU API');
        return;
      }

      try {
        // 修复anime4k-webgpu库的buffer size限制问题
        // 在全局层面patch requestAdapter，确保所有adapter都有正确的limits
        const originalRequestAdapter = (navigator as any).gpu.requestAdapter.bind((navigator as any).gpu);

        (navigator as any).gpu.requestAdapter = async (options?: any) => {
          const adapter = await originalRequestAdapter(options);
          if (!adapter) return adapter;

          // 保存原始的requestDevice方法
          const originalRequestDevice = adapter.requestDevice.bind(adapter);

          // 重写requestDevice方法，添加必要的buffer size限制
          adapter.requestDevice = async (descriptor?: any) => {
            const adapterLimits = adapter.limits;

            // 合并用户提供的descriptor和我们需要的limits
            const enhancedDescriptor = {
              ...descriptor,
              requiredLimits: {
                ...descriptor?.requiredLimits,
                // 使用adapter支持的最大值，但不超过2GB
                maxBufferSize: Math.min(adapterLimits.maxBufferSize || 2147483648, 2147483648),
                maxStorageBufferBindingSize: Math.min(adapterLimits.maxStorageBufferBindingSize || 1073741824, 1073741824),
              }
            };

            console.log('WebGPU设备请求配置:', enhancedDescriptor.requiredLimits);
            return originalRequestDevice(enhancedDescriptor);
          };

          return adapter;
        };

        const adapter = await (navigator as any).gpu.requestAdapter();
        if (!adapter) {
          setWebGPUSupported(false);
          console.log('WebGPU不支持：无法获取GPU适配器');
          return;
        }

        setWebGPUSupported(true);
        console.log('WebGPU支持检测：✅ 支持');
        console.log('Adapter limits:', {
          maxBufferSize: adapter.limits.maxBufferSize,
          maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize
        });
      } catch (err) {
        setWebGPUSupported(false);
        console.log('WebGPU不支持：', err);
      }
    };

    checkWebGPUSupport();
  }, []);

  // 弹幕相关状态
  const [danmakuSettings, setDanmakuSettings] = useState<DanmakuSettings>(
    loadDanmakuSettings()
  );
  const [danmakuFilterConfig, setDanmakuFilterConfig] = useState<DanmakuFilterConfig | null>(null);
  const danmakuFilterConfigRef = useRef<DanmakuFilterConfig | null>(null);
  const [episodeFilterConfig, setEpisodeFilterConfig] = useState<EpisodeFilterConfig | null>(null);
  const episodeFilterConfigRef = useRef<EpisodeFilterConfig | null>(null);
  const [currentDanmakuSelection, setCurrentDanmakuSelection] =
    useState<DanmakuSelection | null>(null);
  const [danmakuEpisodesList, setDanmakuEpisodesList] = useState<
    Array<{ episodeId: number; episodeTitle: string }>
  >([]);
  // 弹幕自动装填是否已「尘埃落定」（搜索完成/无源/已禁用）。
  // 动漫优先用弹幕，需等它落定后再决定是否降级拉取 TMDB 分集名。
  const [danmakuAutoLoadSettled, setDanmakuAutoLoadSettled] = useState(false);
  const [danmakuLoading, setDanmakuLoading] = useState(false);
  const [danmakuCount, setDanmakuCount] = useState(0);
  const [danmakuOriginalCount, setDanmakuOriginalCount] = useState(0);
  const danmakuPluginRef = useRef<any>(null);
  const danmakuSettingsRef = useRef(danmakuSettings);

  // 弹幕显示状态：初始化时从 localStorage 读取，null 或 true 都算显示
  const [danmakuShown, setDanmakuShown] = useState(
    () => loadDanmakuDisplayState() !== false
  );
  const danmakuDisplayStateRef = useRef(danmakuShown);

  // 弹幕热力图完全禁用开关（默认不禁用，即启用热力图功能）
  const [danmakuHeatmapDisabled, setDanmakuHeatmapDisabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('danmaku_heatmap_disabled');
      if (v !== null) return v === 'true';
    }
    return false; // 默认不禁用
  });
  const danmakuHeatmapDisabledRef = useRef(danmakuHeatmapDisabled);
  useEffect(() => {
    danmakuHeatmapDisabledRef.current = danmakuHeatmapDisabled;
  }, [danmakuHeatmapDisabled]);

  // 弹幕热力图开关（默认开启）
  const [danmakuHeatmapEnabled, setDanmakuHeatmapEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('danmaku_heatmap_enabled');
      if (v !== null) return v === 'true';
    }
    return true; // 默认开启
  });
  const danmakuHeatmapEnabledRef = useRef(danmakuHeatmapEnabled);
  useEffect(() => {
    danmakuHeatmapEnabledRef.current = danmakuHeatmapEnabled;
  }, [danmakuHeatmapEnabled]);

  // 多条弹幕匹配结果
  const [danmakuMatches, setDanmakuMatches] = useState<DanmakuAnime[]>([]);
  const [currentSearchKeyword, setCurrentSearchKeyword] = useState<string>(''); // 当前搜索使用的关键词
  const [isTranscoding, setIsTranscoding] = useState(false);

  useEffect(() => {
    danmakuSettingsRef.current = danmakuSettings;
  }, [danmakuSettings]);

  // 初始化弹幕模块（清理过期缓存）
  useEffect(() => {
    initDanmakuModule();
  }, []);

  // 加载弹幕过滤配置
  useEffect(() => {
    const loadFilterConfig = async () => {
      try {
        const config = await getDanmakuFilterConfig();
        if (config) {
          setDanmakuFilterConfig(config);
          danmakuFilterConfigRef.current = config;
        } else {
          // 如果没有配置，设置默认空配置
          const defaultConfig: DanmakuFilterConfig = { rules: [] };
          setDanmakuFilterConfig(defaultConfig);
          danmakuFilterConfigRef.current = defaultConfig;
        }

        // 加载集数过滤配置
        const episodeConfig = await getEpisodeFilterConfig();
        if (episodeConfig) {
          const normalizedEpisodeConfig = normalizeEpisodeFilterConfig(episodeConfig);
          setEpisodeFilterConfig(normalizedEpisodeConfig);
          episodeFilterConfigRef.current = normalizedEpisodeConfig;
        } else {
          const defaultEpisodeConfig: EpisodeFilterConfig = normalizeEpisodeFilterConfig();
          setEpisodeFilterConfig(defaultEpisodeConfig);
          episodeFilterConfigRef.current = defaultEpisodeConfig;
        }
      } catch (error) {
        console.error('加载过滤配置失败:', error);
      }
    };
    loadFilterConfig();
  }, []);

  // 同步弹幕过滤配置到ref
  useEffect(() => {
    danmakuFilterConfigRef.current = danmakuFilterConfig;
  }, [danmakuFilterConfig]);

  // 同步集数过滤配置到ref
  useEffect(() => {
    episodeFilterConfigRef.current = episodeFilterConfig;
  }, [episodeFilterConfig]);

  // 视频基本信息
  const [videoTitle, setVideoTitle] = useState(searchParams.get('title') || '');
  const [videoYear, setVideoYear] = useState(searchParams.get('year') || '');
  const [videoCover, setVideoCover] = useState('');
  const [videoDoubanId, setVideoDoubanId] = useState(0);

  // 更新浏览器标题
  useEffect(() => {
    if (videoTitle) {
      document.title = `${siteName} - ${videoTitle}`;
    } else {
      document.title = siteName;
    }
  }, [videoTitle, siteName]);
  /** 豆瓣給的演員名字 */
  const [doubanActors, setDoubanActors] = useState<string[]>([]);
  // 豆瓣评分数据
  const [doubanRating, setDoubanRating] = useState<{
    value: number;
    count: number;
    star_count: number;
  } | null>(null);
  // 豆瓣额外信息
  const [doubanCardSubtitle, setDoubanCardSubtitle] = useState<string>('');
  const [doubanAka, setDoubanAka] = useState<string[]>([]);
  const [doubanYear, setDoubanYear] = useState<string>(''); // 从 pubdate 提取的年份
  const [doubanDetailFailed, setDoubanDetailFailed] = useState(false);

  // 纠错后的描述信息（用于显示，不触发 detail 更新）
  const [correctedDesc, setCorrectedDesc] = useState<string>('');
  const [netdiskTMDBMeta, setNetdiskTMDBMeta] = useState<{
    desc?: string;
    poster?: string;
    year?: string;
    tmdbId?: number;
  } | null>(null);
  const [pendingNetdiskTMDBData, setPendingNetdiskTMDBData] = useState<any | null>(null);

  // 当前源和ID - source 直接存储完整格式（如 'emby_wumei' 或 'emby'）
  const [currentSource, setCurrentSource] = useState(normalizeNetdiskSource(searchParams.get('source')) || '');
  const [currentId, setCurrentId] = useState(searchParams.get('id') || '');
  const [fileName] = useState(searchParams.get('fileName') || ''); // 小雅源：用户点击的文件名
  const isDirectPlay = currentSource === 'directplay';

  useEffect(() => {
    setNetdiskTMDBMeta(null);
    setPendingNetdiskTMDBData(null);
  }, [currentSource, currentId]);

  // 解析 source 参数以获取 embyKey（仅用于 API 调用）
  const parseSourceForApi = (source: string): { source: string; embyKey?: string } => {
    source = normalizeNetdiskSource(source);
    if (source.startsWith('emby_')) {
      const key = source.substring(5);
      return { source: 'emby', embyKey: key };
    }
    return { source };
  };

  const isLazyDetailSource = (source?: string) => {
    if (!source) return false;
    return (
      source === 'openlist' ||
      source === 'emby' ||
      source.startsWith('emby_') ||
      source.startsWith('script:') ||
      // TVBox 桥接源的线路只有 /api/detail 才知道，一律详情懒加载
      isTVBoxBridgeSource(source)
    );
  };

  /** 网盘挂载类源：openlist / xiaoya / netdisk-* 等挂载网盘，视频无广告，可用原生 HLS 直连播放 */
  const isNetdiskMountSource = (source?: string | null) => {
    if (!source) return false;
    return source === 'openlist' || source === 'xiaoya' || isNetdiskSource(source);
  };

  /** 网盘挂载视频是否启用原生 HLS（仅支持原生 HLS 的浏览器且用户开启时生效） */
  const isNetdiskNativeHlsActive = (source?: string | null) =>
    isNetdiskMountSource(source) &&
    supportsNativeHls &&
    netdiskHlsPlaybackMode === 'native';

  /** 私人影库/网盘类源：配合 moontvplus-extension 跨域媒体模块，供 Anime4K 等读帧 */
  const needsPrivateSourceCrossOrigin = (source?: string | null) => {
    if (!source) return false;
    return (
      source === 'openlist' ||
      source === 'xiaoya' ||
      source === 'emby' ||
      source.startsWith('emby_') ||
      isNetdiskSource(source)
    );
  };

  const applyVideoCrossOrigin = (
    video: HTMLVideoElement | null,
    source?: string | null
  ) => {
    if (!video) return;
    // 私人影库/网盘类直链先乐观 CORS 模式加载：配「moontvplus 扩展」注入 ACAO，
    // Anime4K 才能读帧超分。单文件直链（openlist file）/网盘挂载原生 HLS 也先试
    // CORS，无 ACAO 的 CDN 首次播放 error 时一次性回退 no-cors（见 error 处理器）。
    if (
      needsPrivateSourceCrossOrigin(source ?? currentSourceRef.current) &&
      !mediaCorsFallbackRef.current
    ) {
      if (video.crossOrigin !== 'anonymous') {
        video.crossOrigin = 'anonymous';
      }
    } else if (video.crossOrigin) {
      // 切回普通源时去掉，避免无 CORS 的 CDN 在 CORS 模式下播挂
      video.crossOrigin = null;
    }
  };

  const isM3u8LikeUrl = (url?: string) => {
    if (!url) return false;
    const normalizedUrl = url.toLowerCase();
    return normalizedUrl.includes('.m3u8') || normalizedUrl.includes('/m3u8/');
  };

  const buildAbsoluteUrl = (url: string) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    return `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  // 搜索所需信息
  const [searchTitle] = useState(searchParams.get('stitle') || '');
  const [searchType] = useState(searchParams.get('stype') || '');
  const [initialEpisodeProgressTitle] = useState(
    searchTitle || searchParams.get('title') || ''
  );
  const [initialEpisodeProgressYear] = useState(
    searchParams.get('year') || ''
  );

  // 全局开关或「本剧集被禁用」任一命中即禁用集数标题获取；
  // 矫正配置按标题（与传给 EpisodeSelector 的 videoTitle 一致）读取，随标题变化与矫正事件同步
  const episodeTitleFetchDisabled =
    globalTitleFetchDisabled || !!titleCorrection.disabled;
  useEffect(() => {
    const key = searchTitle || videoTitle;
    const sync = () => setTitleCorrection(getEpisodeTitleCorrection(key));
    sync();
    window.addEventListener(EPISODE_TITLE_CORRECTION_EVENT, sync);
    return () =>
      window.removeEventListener(EPISODE_TITLE_CORRECTION_EVENT, sync);
  }, [searchTitle, videoTitle]);
  const episodeProgressContentKey = useMemo(
    () =>
      buildEpisodeProgressContentKey({
        doubanId: videoDoubanId || detail?.douban_id,
        tmdbId: detail?.tmdb_id,
        title: initialEpisodeProgressTitle,
        year: initialEpisodeProgressYear,
        searchType,
      }),
    [
      detail?.douban_id,
      detail?.tmdb_id,
      initialEpisodeProgressTitle,
      initialEpisodeProgressYear,
      searchType,
      videoDoubanId,
    ]
  );

  // 是否需要优选
  const [needPrefer, setNeedPrefer] = useState(
    searchParams.get('prefer') === 'true'
  );
  const needPreferRef = useRef(needPrefer);
  useEffect(() => {
    needPreferRef.current = needPrefer;
  }, [needPrefer]);
  // 集数相关
  const [currentEpisodeIndex, setCurrentEpisodeIndex] = useState(() => {
    const episodeParam = searchParams.get('episode');
    if (episodeParam) {
      const episode = parseInt(episodeParam, 10);
      return episode > 0 ? episode - 1 : 0; // URL 中是 1-based，内部是 0-based
    }
    return 0;
  });

  /** 上次看到第幾秒，問要不要從那裡接著看 */
  const [resumeAt, setResumeAt] = useState<number | null>(null);

  useEffect(() => {
    // 用户主动切集/自动下一集时不再弹“上次播放到 xx”。
    // 首次进入页面仍保留检查能力，用于展示继续播放提示。
    if (suppressPlayRecordJumpOnNextEpisodeChangeRef.current) {
      playRecordJumpInitialCheckRef.current = false;
      playRecordJumpDismissedRef.current = true;
      suppressPlayRecordJumpOnNextEpisodeChangeRef.current = false;
      // 這一集播不出來的來源，別集可能可以
      failedSourcesRef.current.clear();
      return;
    }

    playRecordJumpInitialCheckRef.current = true;
    playRecordJumpDismissedRef.current = false;
  }, [currentEpisodeIndex]);

  // 监听 URL 参数变化，当切换到不同视频时重新加载页面
  useEffect(() => {
    const urlTitle = searchParams.get('title') || '';
    const reloadParam = searchParams.get('_reload');

    // 当前入口的 _reload 已经生效；详情回填标题时不能再次触发它。
    // 初始化期间 URL 更新通过路由 transition 同步，旧参数也不能触发重载。
    if (
      !loading &&
      reloadParam &&
      reloadParam !== initialLoadParams.reload &&
      urlTitle &&
      urlTitle !== videoTitle &&
      !isSourceChangingRef.current
    ) {
      console.log('[PlayPage] User clicked recommendation, reloading page');
      window.location.reload();
    }

    // 重置换源标记
    isSourceChangingRef.current = false;
  }, [searchParams, videoTitle, loading, initialLoadParams.reload]);

  const currentSourceRef = useRef(currentSource);
  const currentIdRef = useRef(currentId);
  const videoTitleRef = useRef(videoTitle);
  const videoYearRef = useRef(videoYear);
  const detailRef = useRef<SearchResult | null>(detail);
  const currentEpisodeIndexRef = useRef(currentEpisodeIndex);
  const isSourceChangingRef = useRef(false); // 标记是否正在换源

  // 同步最新值到 refs
  useEffect(() => {
    currentSourceRef.current = currentSource;
    currentIdRef.current = currentId;
    detailRef.current = detail;
    currentEpisodeIndexRef.current = currentEpisodeIndex;
    videoTitleRef.current = videoTitle;
    videoYearRef.current = videoYear;
  }, [
    currentSource,
    currentId,
    detail,
    currentEpisodeIndex,
    videoTitle,
    videoYear,
  ]);

  // 当集数改变时，重置下集预缓存标记
  useEffect(() => {
    nextEpisodePreCacheTriggeredRef.current = false;
    nextEpisodeDanmakuPreloadTriggeredRef.current = false;
    // 清理之前的预缓存 HLS 实例
    if (nextEpisodePreCacheHlsRef.current) {
      try {
        nextEpisodePreCacheHlsRef.current.destroy();
      } catch (e) {
        console.error('清理预缓存 HLS 实例失败:', e);
      }
      nextEpisodePreCacheHlsRef.current = null;
    }
  }, [currentEpisodeIndex]);

  // 监听剧集切换，自动加载对应的弹幕
  const lastLoadedEpisodeIndexForDanmakuRef = useRef<number | null>(null);
  const loadingDanmakuEpisodeIdRef = useRef<number | null>(null);
  // 正在进行的弹幕加载（同一集并发去重，避免换集重建播放器时重复搜索导致选择弹窗弹出两次）
  const danmakuLoadInFlightRef = useRef<{ episodeIndex: number; promise: Promise<'done' | 'retry'> } | null>(null);
  // 弹幕自动加载逻辑的最新引用（由下方 effect 赋值，供播放器插件就绪后重入同一流程）
  const danmakuEpisodeLoaderRef = useRef<((episodeIndex: number) => Promise<'done' | 'retry'>) | null>(null);

  // 统一写入弹幕完整分集列表：更新 state，并按视频标题做 LRU 缓存，供下次进入复用
  const applyDanmakuEpisodes = useCallback(
    (episodes: Array<{ episodeId: number; episodeTitle: string }>) => {
      setDanmakuEpisodesList(episodes);
      setCachedDanmakuEpisodes(videoTitleRef.current, episodes);
    },
    []
  );

  // 自动加载指定集数弹幕的统一入口（剧集切换与播放器插件就绪共用，内部去重）
  // 返回 'done' 表示该集已处理（含已弹出选择弹窗）；'retry' 表示因弹幕插件未就绪等原因放弃，待插件就绪后可重新触发
  const loadDanmakuForEpisode = async (episodeIndex: number, retryCount = 0): Promise<'done' | 'retry'> => {
    if (isDirectPlay) return 'done';

    // 检查是否禁用了自动加载弹幕
    if (isDanmakuAutoLoadDisabled()) {
      console.log('[弹幕] 已禁用自动加载弹幕，跳过自动加载');
      setDanmakuLoading(false);
      // 已禁用自动装填：弹幕不会自动到来，视为落定，允许动漫降级到 TMDB
      setDanmakuAutoLoadSettled(true);
      return 'done';
    }

    if (episodeIndex == null || episodeIndex < 0) {
      return 'done';
    }

    // 如果该集已处理完毕，跳过
    if (lastLoadedEpisodeIndexForDanmakuRef.current === episodeIndex) {
      return 'done';
    }

    // 同一集已有加载在进行中：等待其结果，避免并发重复搜索（选择弹窗弹出两次的根源）
    const inFlight = danmakuLoadInFlightRef.current;
    if (inFlight && inFlight.episodeIndex === episodeIndex) {
      const result = await inFlight.promise;
      // 此前因弹幕插件未就绪而放弃，而本调用发生在插件就绪之后，重试一次
      if (result === 'retry' && danmakuPluginRef.current && retryCount < 2) {
        return loadDanmakuForEpisode(episodeIndex, retryCount + 1);
      }
      return result;
    }

    const loader = danmakuEpisodeLoaderRef.current;
    if (!loader) {
      return 'done';
    }

    const run = loader(episodeIndex);
    danmakuLoadInFlightRef.current = { episodeIndex, promise: run };
    const result = await run;
    if (danmakuLoadInFlightRef.current?.promise === run) {
      danmakuLoadInFlightRef.current = null;
    }
    if (result === 'done') {
      // 标记该集已处理完毕
      lastLoadedEpisodeIndexForDanmakuRef.current = episodeIndex;
      // 弹幕自动装填流程已完成（含无源/已弹出选择器），标记落定
      setDanmakuAutoLoadSettled(true);
      return 'done';
    }
    // 'retry'：因弹幕插件未就绪而放弃；若此刻插件已就绪（本调用来自插件就绪回调等场景），重试一次
    if (danmakuPluginRef.current && retryCount < 2) {
      return loadDanmakuForEpisode(episodeIndex, retryCount + 1);
    }
    return result;
  };

  useEffect(() => {
    // 等待初始化完成（播放记录恢复完成）
    if (loading) {
      return;
    }

    if (isDirectPlay) {
      return;
    }

    // 检查集数是否有效
    if (currentEpisodeIndex < 0 || !videoTitle) {
      return;
    }

    console.log(`[弹幕] 剧集切换到第 ${currentEpisodeIndex + 1} 集，自动加载弹幕`);

    // 自动加载弹幕的逻辑（挂到 ref 上，供播放器插件就绪后通过 loadDanmakuForEpisode 重入）
    const loadDanmakuForCurrentEpisode = async (episodeIndex: number): Promise<'done' | 'retry'> => {
      const title = videoTitleRef.current;
      if (!title) {
        console.warn('[弹幕] 视频标题为空，无法加载弹幕');
        return 'retry';
      }

      console.log(`[弹幕] 开始加载第 ${episodeIndex + 1} 集弹幕`);

      // 立即清空当前弹幕（使用 reset 方法，不触发显示/隐藏事件）
      if (danmakuPluginRef.current) {
        danmakuPluginRef.current.reset();
        // reset() 不会清空 option.danmuku，这里显式清空，
        // 避免换集后下一集无弹幕/加载失败时热力图残留上一集数据
        danmakuPluginRef.current.config({ danmuku: [] });
        danmakuPluginRef.current.load();
        setDanmakuCount(0);
        // 通知热力图立即擦除上一集曲线
        if (artPlayerRef.current) {
          artPlayerRef.current.emit('danmaku:loaded');
        }
      }

      // 先尝试从 IndexedDB 缓存加载
      try {
        const cachedData = await getDanmakuFromCache(title, episodeIndex);
        if (cachedData && cachedData.comments.length > 0) {
          console.log(`[弹幕] 使用缓存: title="${title}", episodeIndex=${episodeIndex}, 数量=${cachedData.comments.length}`);

          // 如果弹幕插件还未初始化，放弃并等待插件就绪后重新触发
          if (!danmakuPluginRef.current) {
            console.log('[弹幕] 弹幕插件未初始化，等待插件就绪后重新加载');
            return 'retry';
          }

          setDanmakuLoading(true);

          // 转换弹幕格式
          let danmakuData = await convertDanmakuFormat(cachedData.comments);

          danmakuData = await dropHidden(
            danmakuData,
            danmakuFilterConfigRef.current?.rules
          );

          // 应用弹幕数量限制
          const maxCount = typeof window !== 'undefined' ? parseInt(localStorage.getItem('danmakuMaxCount') || '5000', 10) : 0;
          let calculatedOriginalCount = 0;
          if (maxCount > 0 && danmakuData.length > maxCount) {
            const originalCount = danmakuData.length;
            const step = danmakuData.length / maxCount;
            const limitedData = [];
            for (let i = 0; i < maxCount; i++) {
              limitedData.push(danmakuData[Math.floor(i * step)]);
            }
            danmakuData = limitedData;
            calculatedOriginalCount = originalCount;
            setDanmakuOriginalCount(originalCount);
            console.log(`弹幕数量限制: 原始 ${originalCount} 条，限制到 ${danmakuData.length} 条`);
          } else {
            // 没有应用限制，不显示原始数量
            setDanmakuOriginalCount(0);
          }

          // 加载弹幕到插件
          const currentSettings = danmakuSettingsRef.current;
          danmakuPluginRef.current.config({
            danmuku: danmakuData,
            speed: currentSettings.speed,
            opacity: currentSettings.opacity,
            fontSize: currentSettings.fontSize,
            margin: [currentSettings.marginTop, currentSettings.marginBottom],
            synchronousPlayback: currentSettings.synchronousPlayback,
          });
          danmakuPluginRef.current.load();

          // 触发自定义事件通知热力图更新
          if (artPlayerRef.current) {
            artPlayerRef.current.emit('danmaku:loaded');
          }

          // 根据保存的显示状态来决定显示或隐藏弹幕
          const savedDisplayState = loadDanmakuDisplayState();
          if (savedDisplayState === false) {
            danmakuPluginRef.current.hide();
          } else {
            danmakuPluginRef.current.show();
          }

          setDanmakuCount(danmakuData.length);
          console.log(`[弹幕] 缓存加载成功，共 ${danmakuData.length} 条`);

          // 更新当前选择状态（使用实时计算的数量）
          if (cachedData.metadata) {
            setCurrentDanmakuSelection({
              animeId: cachedData.metadata.animeId || 0,
              episodeId: cachedData.metadata.episodeId || 0,
              animeTitle: cachedData.metadata.animeTitle || '',
              episodeTitle: cachedData.metadata.episodeTitle || '',
              searchKeyword: cachedData.metadata.searchKeyword,
              danmakuCount: danmakuData.length,
              danmakuOriginalCount: calculatedOriginalCount > 0 ? calculatedOriginalCount : undefined,
            });
          }

          await new Promise((resolve) => setTimeout(resolve, 1500));
          setDanmakuLoading(false);

          return 'done'; // 使用缓存成功，直接返回
        }
      } catch (error) {
        console.error('[弹幕] 读取缓存失败:', error);
      }

      // 没有缓存，先检查是否有手动选择的剧集 ID
      console.log(`[弹幕] 第 ${episodeIndex + 1} 集缓存未命中`);

      // 检查是否有手动选择的剧集 ID
      const manualEpisodeId = getManualDanmakuSelection(title, episodeIndex);
      if (manualEpisodeId) {
        console.log(`[弹幕记忆] 使用手动选择的剧集 ID: ${manualEpisodeId}`);
        if (!danmakuPluginRef.current) {
          console.log('[弹幕] 弹幕插件未初始化，等待插件就绪后重新加载');
          return 'retry';
        }
        try {
          // 需要获取完整的 selection 信息来调用 handleDanmakuSelect
          // 但这里只有 episodeId，所以保持直接调用 loadDanmaku
          setDanmakuLoading(true);
          await loadDanmaku(manualEpisodeId);
          console.log('[弹幕记忆] 使用手动选择的弹幕成功');
          return 'done'; // 使用手动选择成功，直接返回
        } catch (error) {
          console.error('[弹幕记忆] 使用手动选择的弹幕失败:', error);
          // 继续执行自动搜索
        }
      }

      // 尝试使用保存的动漫ID自动匹配剧集
      const savedAnimeId = getDanmakuAnimeId(title);
      if (savedAnimeId) {
        console.log(`[弹幕记忆] 尝试使用保存的动漫ID: ${savedAnimeId}`);
        if (!danmakuPluginRef.current) {
          console.log('[弹幕] 弹幕插件未初始化，等待插件就绪后重新加载');
          return 'retry';
        }
        setDanmakuLoading(true);
        try {
          const episodesResult = await getEpisodes(savedAnimeId);

          if (episodesResult.success && episodesResult.bangumi.episodes.length > 0) {
            // 根据当前集数选择对应的弹幕
            const videoEpTitle = detailRef.current?.episodes_titles?.[episodeIndex];
            const episode = matchDanmakuEpisode(episodeIndex, episodesResult.bangumi.episodes, videoEpTitle);

            if (episode) {
              console.log(`[弹幕记忆] 使用保存的动漫ID匹配成功: ${episode.episodeTitle}`);

              const selection: DanmakuSelection = {
                animeId: savedAnimeId,
                episodeId: episode.episodeId,
                animeTitle: episodesResult.bangumi.animeTitle,
                episodeTitle: episode.episodeTitle,
              };

              applyDanmakuEpisodes(episodesResult.bangumi.episodes);

              // 通过统一的 handleDanmakuSelect 处理弹幕加载
              await handleDanmakuSelect(selection);
              return 'done'; // 匹配成功，直接返回
            } else {
              console.log('[弹幕记忆] 使用保存的动漫ID匹配失败，降级到关键词搜索');
            }
          }
        } catch (error) {
          console.error('[弹幕记忆] 使用保存的动漫ID失败:', error);
        }
      }

      // 执行自动搜索弹幕（优先使用保存的关键词）
      console.log(`[弹幕] 开始自动搜索`);
      setDanmakuLoading(true);

      // 优先使用保存的搜索关键词，否则使用视频标题
      const savedKeyword = getDanmakuSearchKeyword(title);
      const searchKeyword = savedKeyword || title;
      console.log(`[弹幕] 搜索关键词: ${searchKeyword}${savedKeyword ? ' (使用保存的关键词)' : ' (使用视频标题)'}`);

      try {
        const searchResult = await searchAnime(searchKeyword);

        if (searchResult.success && searchResult.animes.length > 0) {
          // 应用智能过滤：优先匹配年份和标题
          const videoYear = detailRef.current?.year;
          const filteredAnimes = filterDanmakuSources(
            searchResult.animes,
            title,
            videoYear
          );

          // 如果有多个匹配结果，先检查是否有记忆的选择
          if (filteredAnimes.length > 1) {
            console.log(`找到 ${filteredAnimes.length} 个弹幕源`);

            // 检查是否有上次选择的下标
            const rememberedIndex = getDanmakuSourceIndex(title);
            if (rememberedIndex !== null && rememberedIndex < filteredAnimes.length) {
              console.log(`[弹幕记忆] 使用上次选择的弹幕源，下标: ${rememberedIndex}`);
              const anime = filteredAnimes[rememberedIndex];

              // 获取剧集列表
              const episodesResult = await getEpisodes(anime.animeId);

              if (
                episodesResult.success &&
                episodesResult.bangumi.episodes.length > 0
              ) {
                // 根据当前集数选择对应的弹幕
                const videoEpTitle = detailRef.current?.episodes_titles?.[episodeIndex];
                const episode = matchDanmakuEpisode(episodeIndex, episodesResult.bangumi.episodes, videoEpTitle);

                if (episode) {
                  const selection: DanmakuSelection = {
                    animeId: anime.animeId,
                    episodeId: episode.episodeId,
                    animeTitle: anime.animeTitle,
                    episodeTitle: episode.episodeTitle,
                  };

                  // 设置剧集列表
                  applyDanmakuEpisodes(episodesResult.bangumi.episodes);

                  console.log('使用记忆的弹幕源成功:', selection);

                  // 通过统一的 handleDanmakuSelect 处理弹幕加载
                  await handleDanmakuSelect(selection);
                  setDanmakuLoading(false);
                  return 'done';
                }
              }
            }

            // 没有记忆或记忆失效，让用户选择
            console.log(`等待用户选择弹幕源`);
            setDanmakuMatches(filteredAnimes);
            setCurrentSearchKeyword(searchKeyword); // 保存当前搜索关键词
            setDanmakuLoading(false);
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = `找到 ${filteredAnimes.length} 組彈幕，到「彈幕」選一組`;
            }
            return 'done';
          }

          // 只有一个结果，直接使用
          if (!danmakuPluginRef.current) {
            console.log('[弹幕] 弹幕插件未初始化，等待插件就绪后重新加载');
            setDanmakuLoading(false);
            return 'retry';
          }

          const anime = filteredAnimes[0];

          // 获取剧集列表
          const episodesResult = await getEpisodes(anime.animeId);

          if (
            episodesResult.success &&
            episodesResult.bangumi.episodes.length > 0
          ) {
            // 根据当前集数选择对应的弹幕
            const videoEpTitle = detailRef.current?.episodes_titles?.[episodeIndex];
            const episode = matchDanmakuEpisode(episodeIndex, episodesResult.bangumi.episodes, videoEpTitle);

            if (episode) {
              const selection: DanmakuSelection = {
                animeId: anime.animeId,
                episodeId: episode.episodeId,
                animeTitle: anime.animeTitle,
                episodeTitle: episode.episodeTitle,
              };

              // 设置剧集列表
              applyDanmakuEpisodes(episodesResult.bangumi.episodes);

              console.log('自动搜索弹幕成功:', selection);

              // 通过统一的 handleDanmakuSelect 处理弹幕加载
              await handleDanmakuSelect(selection);
            }
          } else {
            console.warn('未找到剧集信息');
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = '這一集沒有彈幕';
            }
          }
        } else {
          console.warn('未找到匹配的弹幕');
          if (artPlayerRef.current) {
            artPlayerRef.current.notice.show = '沒有找到彈幕，可以到「彈幕」自己找';
          }
        }
      } catch (error) {
        console.error('自动搜索弹幕失败:', error);
        if (artPlayerRef.current) {
          artPlayerRef.current.notice.show = '彈幕現在抓不到，等一下再到「彈幕」試一次';
        }
      } finally {
        setDanmakuLoading(false);
      }

      return 'done';
    };

    danmakuEpisodeLoaderRef.current = loadDanmakuForCurrentEpisode;

    loadDanmakuForEpisode(currentEpisodeIndex);
  }, [currentEpisodeIndex, videoTitle, loading, isDirectPlay]);

  // 获取豆瓣评分数据
  useEffect(() => {
    const fetchDoubanRating = async () => {
      if (isDirectPlay) {
        setDoubanRating(null);
        setDoubanCardSubtitle('');
        setDoubanAka([]);
        setDoubanYear('');
        setDoubanDetailFailed(false);
        return;
      }

      if (!videoDoubanId || videoDoubanId === 0) {
        setDoubanRating(null);
        setDoubanCardSubtitle('');
        setDoubanAka([]);
        setDoubanYear('');
        setDoubanDetailFailed(false);
        return;
      }

      try {
        setDoubanDetailFailed(false);
        const doubanData = await getDoubanDetail(videoDoubanId.toString(), {
          suppressGlobalError: true,
        });
        setDoubanActors((doubanData.actors ?? []).map((actor) => actor.name));

        // 设置评分
        if (doubanData.rating) {
          setDoubanRating({
            value: doubanData.rating.value,
            count: doubanData.rating.count,
            star_count: doubanData.rating.star_count,
          });
        } else {
          setDoubanRating(null);
        }

        // 设置 card_subtitle
        if (doubanData.card_subtitle) {
          setDoubanCardSubtitle(doubanData.card_subtitle);
        }

        // 设置 aka（别名）
        if (doubanData.aka && doubanData.aka.length > 0) {
          setDoubanAka(doubanData.aka);
        }

        // 处理 pubdate 获取年份
        if (doubanData.pubdate && doubanData.pubdate.length > 0) {
          const pubdateStr = doubanData.pubdate[0];
          // 删除括号中的内容，包括括号
          const yearMatch = pubdateStr.replace(/\([^)]*\)/g, '').trim();
          if (yearMatch) {
            setDoubanYear(yearMatch);
          }
        }
      } catch (error) {
        console.error('获取豆瓣评分失败:', error);
        setDoubanRating(null);
        setDoubanCardSubtitle('');
        setDoubanAka([]);
        setDoubanYear('');
        setDoubanDetailFailed(true);
      }
    };

    fetchDoubanRating();
  }, [videoDoubanId, isDirectPlay]);

  // 获取TMDB资料
  useEffect(() => {
    const fetchTMDBDetails = async () => {
      if (isDirectPlay || !videoTitle) {
        setTmdbEpisodeNames([]);
        setResolvedTmdbIdStr(null);
        return;
      }

      try {
        const mappingCacheKey = recommendationCacheKeys.tmdbTitleMapping(videoTitle);
        const cachedId = getRecommendationCache<string>(mappingCacheKey);

        if (cachedId) {
          console.log('使用缓存的TMDB ID映射');
          // 记录 tmdbId，交由懒加载按需拉取分集名称（弹幕优先，降级 TMDB）
          setResolvedTmdbIdStr(cachedId);

          const detailsCacheKey = recommendationCacheKeys.tmdbDetails(cachedId);
          const detailsCache = getRecommendationCache<any>(detailsCacheKey);

          if (detailsCache) {
            if (!videoDoubanId || videoDoubanId === 0 || doubanDetailFailed) {
              populateDoubanFieldsFromTMDB(detailsCache);
            }
            populatePlayMetadataFromTMDB(detailsCache);
            return;
          }
        }

        // 构建请求URL
        const url = cachedId
          ? `/api/tmdb-details?cachedId=${encodeURIComponent(cachedId)}`
          : `/api/tmdb-details?title=${encodeURIComponent(videoTitle)}`;

        const response = await fetch(url);

        if (!response.ok) {
          return;
        }

        const result = await response.json();

        // 如果没有豆瓣ID或豆瓣详情失败，使用TMDb数据补充
        if (!videoDoubanId || videoDoubanId === 0 || doubanDetailFailed) {
          populateDoubanFieldsFromTMDB(result);
        }
        populatePlayMetadataFromTMDB(result);

        // 保存title到tmdbId的映射到localStorage（1个月）
        if (result.tmdbId) {
          // 记录 tmdbId，交由懒加载按需拉取分集名称
          setResolvedTmdbIdStr(String(result.tmdbId));
          try {
            setRecommendationCache(mappingCacheKey, String(result.tmdbId));

            const detailsCacheKey = recommendationCacheKeys.tmdbDetails(result.tmdbId);
            setRecommendationCache(detailsCacheKey, result);
          } catch (e) {
            console.error('保存缓存失败:', e);
          }
        }
      } catch (error) {
        console.error('获取TMDB资料失败:', error);
      }
    };

    const populatePlayMetadataFromTMDB = (tmdbData: any) => {
      const currentDetail = detailRef.current;
      if (!currentDetail || !isNetdiskSource(currentDetail.source)) {
        setPendingNetdiskTMDBData(tmdbData);
        return;
      }

      const tmdbYear = tmdbData.releaseDate?.split('-')[0] || '';
      const shouldReplaceDesc =
        !currentDetail.desc ||
        currentDetail.desc.startsWith('临时播放目录：') ||
        currentDetail.desc.startsWith('移动云盘分享：');

      const resolvedTmdbId = typeof tmdbData.tmdbId === 'string'
        ? Number(String(tmdbData.tmdbId).split(':')[1] || 0)
        : tmdbData.tmdbId;

      setNetdiskTMDBMeta({
        desc: shouldReplaceDesc ? (tmdbData.overview || currentDetail.desc) : currentDetail.desc,
        poster: currentDetail.poster || tmdbData.poster || '',
        year: currentDetail.year || tmdbYear,
        tmdbId: currentDetail.tmdb_id || resolvedTmdbId,
      });

      setDetail((prev) => {
        if (!prev || !isNetdiskSource(prev.source)) {
          return prev;
        }

        return {
          ...prev,
          poster: prev.poster || tmdbData.poster || '',
          year: prev.year || tmdbYear,
          desc: shouldReplaceDesc ? (tmdbData.overview || prev.desc) : prev.desc,
          tmdb_id: prev.tmdb_id || resolvedTmdbId,
        };
      });

      if (tmdbData.overview && (!correctedDesc || currentDetail.desc?.startsWith('临时播放目录：'))) {
        setCorrectedDesc(tmdbData.overview);
      }

      if (tmdbData.poster && !currentDetail.poster) {
        setVideoCover(processImageUrl(tmdbData.poster));
      }

      if (tmdbYear && !currentDetail.year) {
        setVideoYear(tmdbYear);
      }
    };

    // 辅助函数：使用TMDb数据填充豆瓣字段
    const populateDoubanFieldsFromTMDB = (tmdbData: any) => {
      // 设置评分
      if (tmdbData.rating) {
        const ratingValue = parseFloat(tmdbData.rating);
        setDoubanRating({
          value: ratingValue,
          count: 0, // TMDb不提供评分人数
          star_count: Math.round(ratingValue / 2), // 转换为5星制
        });
      }

      // 设置年份
      if (tmdbData.releaseDate) {
        const year = tmdbData.releaseDate.split('-')[0];
        setDoubanYear(year);
      }

      // 设置card_subtitle（优先使用genres标签，否则使用年份和类型）
      if (tmdbData.genres && Array.isArray(tmdbData.genres) && tmdbData.genres.length > 0) {
        const genreNames = tmdbData.genres.map((g: any) => g.name).join(' / ');
        setDoubanCardSubtitle(genreNames);
      } else if (tmdbData.mediaType && tmdbData.releaseDate) {
        // 兜底：如果没有genres，使用年份和类型
        const year = tmdbData.releaseDate.split('-')[0];
        const typeText = tmdbData.mediaType === 'movie' ? '電影' : '劇集';
        setDoubanCardSubtitle(`${year} / ${typeText}`);
      }
    };

    fetchTMDBDetails();
  }, [videoTitle, videoDoubanId, doubanDetailFailed, isDirectPlay]);

  // 复用背景请求解析出的 tmdbId，拉取该剧集当前季的分集名称（懒加载，按需触发）
  const loadTmdbEpisodeNames = useCallback(
    async (tmdbIdStr: string, seasonOverride?: number) => {
      try {
        const [mediaType, idPart] = tmdbIdStr.split(':');
        const id = parseInt(idPart, 10);
        if (mediaType !== 'tv' || !id) {
          return;
        }

        // 季度：优先手动指定，否则从标题解析，缺省第 1 季
        let seasonNumber = seasonOverride;
        if (!seasonNumber || seasonNumber < 1) {
          const seasonMatch =
            videoTitle?.match(/第\s*(\d+)\s*[季部]/) ||
            videoTitle?.match(/[Ss]eason\s*(\d+)/) ||
            videoTitle?.match(/\bS(\d+)\b/);
          const parsedSeason = seasonMatch ? parseInt(seasonMatch[1], 10) : NaN;
          seasonNumber =
            Number.isNaN(parsedSeason) || parsedSeason < 1 ? 1 : parsedSeason;
        }

        // 指纹含 id + 季，避免重复拉取；手动改季时可重新拉取
        const fingerprint = `${tmdbIdStr}#s${seasonNumber}`;
        if (tmdbEpisodesFetchedIdRef.current === fingerprint) {
          return;
        }
        tmdbEpisodesFetchedIdRef.current = fingerprint;

        const resp = await fetch(
          `/api/tmdb/episodes?id=${id}&season=${seasonNumber}`
        );
        if (!resp.ok) return;
        const season = await resp.json();
        const eps = season?.episodes;
        if (!Array.isArray(eps) || eps.length === 0) return;

        const names: string[] = [];
        eps.forEach((ep: any) => {
          const num =
            typeof ep?.episode_number === 'number' ? ep.episode_number : NaN;
          if (!Number.isNaN(num) && num >= 1 && ep?.name) {
            names[num - 1] = String(ep.name);
          }
        });
        if (names.some((n) => n && n.trim() !== '')) {
          setTmdbEpisodeNames(names);
        }
      } catch (err) {
        console.error('获取TMDB分集名称失败:', err);
      }
    },
    [videoTitle]
  );

  // 换剧时重置分集名相关状态
  useEffect(() => {
    tmdbEpisodesFetchedIdRef.current = null;
    setTmdbEpisodeNames([]);
    setDanmakuMatches([]);
    setDanmakuAutoLoadSettled(false);
  }, [videoTitle]);

  // 换剧时用弹幕完整分集列表缓存（LRU）预填 danmakuEpisodesList，
  // 使命中缓存时无需重新搜索即可展示列表视图；无缓存则清空。
  useEffect(() => {
    if (episodeTitleFetchDisabled) {
      setDanmakuEpisodesList([]);
      return;
    }
    const cached = getCachedDanmakuEpisodes(videoTitle);
    setDanmakuEpisodesList(cached ?? []);
  }, [videoTitle, episodeTitleFetchDisabled]);

  // 总集数
  const totalEpisodes = detail?.episodes?.length || 0;

  // 是否为动漫内容（决定分集名来源优先级：动漫弹幕优先，非动漫 TMDB 优先）
  const isAnimeContent = useMemo(
    () => isAnimeCategoryText(detail?.type_name, detail?.class),
    [detail?.type_name, detail?.class]
  );

  // 分集标题里出现多个季度（SxxExx 中含 ≥2 个不同季号）时，弹幕（按番剧单季编号）无法跨季对齐、不可靠，
  // 此时无论是否动漫都改用 TMDB。
  const hasMultipleSeasons = useMemo(() => {
    const titles = detail?.episodes_titles;
    if (!titles || titles.length === 0) return false;
    const seasons = new Set<number>();
    for (const t of titles) {
      const m = t?.match(/[Ss](\d+)[Ee]\d+/);
      if (m) seasons.add(parseInt(m[1], 10));
      if (seasons.size >= 2) return true;
    }
    return false;
  }, [detail?.episodes_titles]);

  // 分集名是否 TMDB 优先：手动矫正优先（弹幕优先→false / 指定 TMDB→true），
  // 否则默认按类型：非动漫，或虽是动漫但含多个季度（弹幕不可靠）
  const preferTmdbNames = titleCorrection.preferDanmaku
    ? false
    : titleCorrection.tmdbId
    ? true
    : !isAnimeContent || hasMultipleSeasons;

  // 手动指定的 TMDB 剧集串（覆盖自动解析）
  const effectiveTmdbIdStr = titleCorrection.tmdbId
    ? `tv:${titleCorrection.tmdbId}`
    : resolvedTmdbIdStr;

  // 弹幕分集名（按番号对齐视频集，需完整分集列表；由 LRU 缓存或主动搜索提供）。
  // 去掉来源标记与集号后仍有实质内容才返回，否则返回 null（视为不可用）。
  const danmakuRichNames = useMemo<(string | undefined)[] | null>(() => {
    if (totalEpisodes <= 1) return null;
    if (episodeTitleFetchDisabled) return null;
    if (danmakuEpisodesList.length === 0) return null;

    const extractEpNum = (title?: string): number | null => {
      if (!title) return null;
      const emby = title.match(/[Ss]\d+[Ee](\d+)/);
      if (emby) return parseInt(emby[1], 10);
      const zh = title.match(/^(\d+)$|第?\s*(\d+)\s*[集话話]?/);
      return zh ? parseInt(zh[1] || zh[2], 10) : null;
    };

    // 番号 -> 弹幕标题，便于按集数对齐；无番号时回退索引对齐
    const byNumber = new Map<number, string>();
    danmakuEpisodesList.forEach((ep) => {
      const num = extractEpNum(ep.episodeTitle);
      if (num !== null && !byNumber.has(num)) {
        byNumber.set(num, ep.episodeTitle);
      }
    });

    const names: (string | undefined)[] = [];
    for (let i = 0; i < totalEpisodes; i += 1) {
      const videoNum = extractEpNum(detail?.episodes_titles?.[i]) ?? i + 1;
      const matched = byNumber.get(videoNum);
      const fallback = danmakuEpisodesList[i]?.episodeTitle;
      const name = cleanEpisodeDisplayName(matched || fallback);
      names[i] = name || undefined;
    }
    return names.some((n) => n) ? names : null;
  }, [
    totalEpisodes,
    episodeTitleFetchDisabled,
    danmakuEpisodesList,
    detail?.episodes_titles,
  ]);

  // 拉取 TMDB 分集名。TMDB 优先（非动漫或多季度动漫）：解析出 tmdbId 后即请求；
  // 弹幕优先（单季动漫）：先等弹幕自动装填「尘埃落定」，且仅在弹幕未产出可用标题时才降级拉 TMDB。
  // 手动「弹幕优先」时完全不搜 TMDB；手动指定 TMDB 时用指定的 id/季。
  useEffect(() => {
    if (isDirectPlay) return;
    if (episodeTitleFetchDisabled) return;
    if (titleCorrection.preferDanmaku) return; // 弹幕优先：不搜 TMDB
    if (!detail) return; // 等类型判定就绪，避免误判非动漫而抢先拉 TMDB
    if (!effectiveTmdbIdStr) return;
    if (!preferTmdbNames) {
      if (danmakuRichNames) return; // 弹幕已够用，无需 TMDB
      if (!danmakuAutoLoadSettled) return; // 弹幕优先：先等弹幕落定再决定是否降级
    }
    loadTmdbEpisodeNames(effectiveTmdbIdStr, titleCorrection.season);
  }, [
    isDirectPlay,
    episodeTitleFetchDisabled,
    titleCorrection.preferDanmaku,
    titleCorrection.season,
    detail,
    effectiveTmdbIdStr,
    preferTmdbNames,
    danmakuRichNames,
    danmakuAutoLoadSettled,
    loadTmdbEpisodeNames,
  ]);

  useEffect(() => {
    if (
      pendingNetdiskTMDBData &&
      isNetdiskSource(detail?.source)
    ) {
      const currentDetail = detail;
      if (!currentDetail) {
        return;
      }
      const pending = pendingNetdiskTMDBData;
      setPendingNetdiskTMDBData(null);
      const tmdbYear = pending.releaseDate?.split('-')[0] || '';
      const shouldReplaceDesc =
        !currentDetail.desc ||
        currentDetail.desc.startsWith('临时播放目录：') ||
        currentDetail.desc.startsWith('移动云盘分享：');
      const resolvedTmdbId = typeof pending.tmdbId === 'string'
        ? Number(String(pending.tmdbId).split(':')[1] || 0)
        : pending.tmdbId;

      setNetdiskTMDBMeta({
        desc: shouldReplaceDesc ? (pending.overview || currentDetail.desc) : currentDetail.desc,
        poster: currentDetail.poster || pending.poster || '',
        year: currentDetail.year || tmdbYear,
        tmdbId: currentDetail.tmdb_id || resolvedTmdbId,
      });

      setDetail((prev) => prev && isNetdiskSource(prev.source) ? {
        ...prev,
        poster: prev.poster || pending.poster || '',
        year: prev.year || tmdbYear,
        desc: shouldReplaceDesc ? (pending.overview || prev.desc) : prev.desc,
        tmdb_id: prev.tmdb_id || resolvedTmdbId,
      } : prev);

      if (pending.poster && !currentDetail.poster) {
        setVideoCover(processImageUrl(pending.poster));
      }
      if (tmdbYear && !currentDetail.year) {
        setVideoYear(tmdbYear);
      }
      if (pending.overview) {
        setCorrectedDesc(pending.overview);
      }
    }
  }, [pendingNetdiskTMDBData, detail]);

  // 视频播放地址
  const [videoUrl, setVideoUrl] = useState('');
  const [playbackSourceBadge, setPlaybackSourceBadge] = useState<PlaybackSourceBadge>(null);

  // 鸿蒙 / iOS / Safari 使用原生 HLS 时，video 保留真实 m3u8 地址，才能投屏 / AirPlay
  // （hls.js 走 MediaSource 只有 blob: 地址，电视端无法拉流）。
  const [isSafariBrowser] = useState(
    () =>
      typeof navigator !== 'undefined' &&
      /Safari/i.test(navigator.userAgent) &&
      !/Chrome|Chromium|Edg|OPR|Android|CriOS|FxiOS/i.test(navigator.userAgent)
  );
  const [canToggleNativeHls] = useState(
    () =>
      typeof navigator !== 'undefined' &&
      (/OpenHarmony/i.test(navigator.userAgent) ||
        isIOSDevice() ||
        isSafariBrowser)
  );
  const [harmonyHlsPlaybackMode, setHarmonyHlsPlaybackMode] =
    useState<HarmonyHlsPlaybackMode>(() => {
      if (!canToggleNativeHls) {
        return 'hlsjs';
      }

      // 桌面 Safari 未保存过偏好时默认原生 HLS，直接可用 AirPlay
      const defaultMode: HarmonyHlsPlaybackMode =
        isSafariBrowser && !isIOSDevice() ? 'native' : 'hlsjs';
      try {
        const savedMode = localStorage.getItem(HARMONY_HLS_PLAYBACK_MODE_KEY);
        if (savedMode === 'native' || savedMode === 'hlsjs') return savedMode;
        return defaultMode;
      } catch {
        return defaultMode;
      }
    });
  const nativeHlsAdBlockEnabled =
    canToggleNativeHls &&
    harmonyHlsPlaybackMode === 'native' &&
    externalPlayerAdBlock;

  // 桌面 Safari 原生 HLS：AirPlay 接收端（Fire TV 等）不带 Cookie / Referer，
  // 改用带签名令牌 pt 的全量代理地址，令牌需在播放器初始化前取得。
  const [isDesktopSafari] = useState(() => isSafariBrowser && !isIOSDevice());
  const airplayProxyActive =
    isDesktopSafari && canToggleNativeHls && harmonyHlsPlaybackMode === 'native';
  const playbackTokenRef = useRef<{ token: string; expiresAt: number } | null>(
    null
  );
  const playbackTokenRequestRef = useRef<Promise<void> | null>(null);
  const playbackTokenNextAttemptRef = useRef(0);
  const [playbackTokenVersion, setPlaybackTokenVersion] = useState(0);

  // 网盘挂载（openlist / xiaoya / netdisk-*）原生 HLS：Edge/Safari 可原生播放 m3u8，
  // 直连网盘 CDN，无需代理与去广告，播放更快。仅对支持原生 HLS 的浏览器启用。
  const [supportsNativeHls] = useState(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return false;
    }
    try {
      const video = document.createElement('video');
      const result = video.canPlayType?.('application/vnd.apple.mpegurl');
      return result === 'probably' || result === 'maybe';
    } catch {
      return false;
    }
  });
  const [netdiskHlsPlaybackMode, setNetdiskHlsPlaybackMode] =
    useState<NetdiskHlsPlaybackMode>(() => {
      if (!supportsNativeHls) return 'hlsjs';
      try {
        return localStorage.getItem(NETDISK_HLS_PLAYBACK_MODE_KEY) === 'hlsjs'
          ? 'hlsjs'
          : 'native';
      } catch {
        return 'native';
      }
    });

  // 视频清晰度列表
  const [videoQualities, setVideoQualities] = useState<Array<{ name: string, url: string }>>([]);

  // Xiaoya链接刷新相关状态
  const [isRefreshingUrl, setIsRefreshingUrl] = useState(false); // 是否正在刷新链接
  const retryCountRef = useRef(0); // 重试计数
  const lastRefreshTimeRef = useRef(0); // 上次刷新时间
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null); // 14分钟定时器
  const currentXiaoyaUrlRef = useRef<string>(''); // 当前xiaoya原始URL（用于刷新）
  const videoMediaTypeRef = useRef<'hls' | 'file' | ''>(''); // 播放链接媒体类型（openlist 探测后注入，用于单文件直连分流）
  // 当前视频是否已因 CORS 失败回退 no-cors（无扩展注入 ACAO 的 CDN 直链）。
  // 先乐观设置 crossOrigin（配 moontvplus-extension 注入 ACAO 供 Anime4K 读帧），
  // 首次播放 error 时一次性回退，之后不再恢复 crossOrigin。切集/换源时重置。
  const mediaCorsFallbackRef = useRef(false);
  const isInitialLoadRef = useRef(true); // 标记是否为首次加载
  // xiaoya 仅 m3u8 可续期；openlist 由 refresh14m 决定。用于 startRefreshTimer 自身兜底校验
  const linkRefreshEligibleRef = useRef(false);
  const suppressPlayRecordJumpOnNextEpisodeChangeRef = useRef(false); // 主动切集时不显示播放记录跳转提示

  // 视频源代理模式状态
  const [sourceProxyMode, setSourceProxyMode] = useState(false);

  const resolveCurrentExternalPlaybackUrl = async () => {
    let urlToUse = videoUrl;
    if (sourceProxyMode && detail?.episodes && currentEpisodeIndex < detail.episodes.length) {
      urlToUse = detail.episodes[currentEpisodeIndex];
    }

    if (!urlToUse) {
      return null;
    }

    return buildAbsoluteUrl(urlToUse);
  };

  /** 複製出去、交給別的播放器用的網址；拿不到時說明原因並回空字串 */
  const getShareUrl = async () => {
    const url = await resolveCurrentExternalPlaybackUrl();
    if (!url) {
      toast('影片網址還沒準備好，等影片開始播再試', { bad: true });
      return '';
    }
    const tokenParam = proxyToken ? `&token=${encodeURIComponent(proxyToken)}` : '';
    return externalPlayerAdBlock
      ? `${window.location.origin}/api/proxy-m3u8?url=${encodeURIComponent(url)}&source=${encodeURIComponent(currentSource)}${tokenParam}`
      : url;
  };

  const handleCreateTranscodeSession = async () => {
    if (isTranscoding) return;

    try {
      setIsTranscoding(true);
      const currentPlayTime = artPlayerRef.current?.currentTime || 0;

      const sourceUrl = await resolveCurrentExternalPlaybackUrl();
      if (!sourceUrl) {
        throw new Error('影片網址還沒準備好，等影片開始播再試');
      }

      const requestHeaders: Record<string, string> = {};
      if (sourceUrl.startsWith(window.location.origin)) {
        if (document.cookie) {
          requestHeaders.Cookie = document.cookie;
        }
        requestHeaders.Referer = `${window.location.origin}/`;
      }

      let response: Response;
      try {
        response = await fetch(`${LOCAL_TRANSCODER_BASE_URL}/v1/sessions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            url: sourceUrl,
            headers: Object.keys(requestHeaders).length > 0 ? requestHeaders : undefined,
            subtitle: {
              mode: 'burn_embedded',
              stream: 'auto',
            },
            refresh: false,
          }),
        });
      } catch {
        throw new Error('連不到這台電腦上的轉檔程式，先把它打開再試一次');
      }

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || data?.message || '轉檔程式沒有接受這部片，換一個來源試試');
      }

      const playUrl = data?.playlist_url || data?.play_url;
      if (!playUrl) {
        throw new Error('轉檔程式沒有給影片網址，把它重新打開再試一次');
      }

      await new Promise((resolve) => setTimeout(resolve, 3000));

      currentXiaoyaUrlRef.current = '';
      proxyAttemptedRef.current = false;
      resumeTimeRef.current = currentPlayTime > 0 ? currentPlayTime : null;
      setVideoQualities([]);
      videoErrorRetryRef.current = null;
      setVideoError(null);
      setCorsFailedUrl(null);
      setIsVideoLoading(true);
      setVideoLoadingStage('sourceChanging');
      setPlaybackSourceBadge(null);
      setVideoUrl(playUrl);
      toast('已經改播轉檔後的影片');
    } catch (error) {
      console.error('创建转码任务失败:', error);
      toast(error instanceof Error ? error.message : '沒有轉成，等一下再試一次', {
        bad: true,
      });
    } finally {
      setIsTranscoding(false);
    }
  };

  const showExternalTranscodeButton = Boolean(
    detail &&
    videoUrl &&
    !videoUrl.startsWith('blob:') &&
    !isM3u8LikeUrl(videoUrl) &&
    (
      detail.source === 'openlist' ||
      isNetdiskSource(detail.source) ||
      detail.source === 'xiaoya' ||
      detail.source.startsWith('emby')
    )
  );

  // TMDB 分集名。TMDB(zh-CN)对无本地化标题的集数会返回「第 N 集」占位，
  // 与弹幕一样用 cleanEpisodeDisplayName 去集号：整列去号后无实质内容视为无有效名字（null），
  // 避免占位名把选集面板误切到列表视图。
  // 起始集数（startEpisode）：视频第 1 集对应 TMDB 第 startEpisode 集，据此平移取名。
  const tmdbRichNames = useMemo<(string | undefined)[] | null>(() => {
    if (totalEpisodes <= 1) return null;
    if (episodeTitleFetchDisabled) return null;
    const offset = Math.max(1, titleCorrection.startEpisode ?? 1) - 1;
    const names = Array.from({ length: totalEpisodes }, (_, i) => {
      const cleaned = cleanEpisodeDisplayName(tmdbEpisodeNames[offset + i]);
      return cleaned || undefined;
    });
    return names.some((n) => n) ? names : null;
  }, [
    totalEpisodes,
    episodeTitleFetchDisabled,
    tmdbEpisodeNames,
    titleCorrection.startEpisode,
  ]);

  // 选集列表的分集名称。优先级：
  //   单季动漫：弹幕优先（可纠错性高、番剧标题更贴合），降级 TMDB
  //   非动漫 / 多季度动漫：TMDB 优先，降级弹幕
  const richEpisodeNames = useMemo<(string | undefined)[]>(() => {
    const ordered = preferTmdbNames
      ? [tmdbRichNames, danmakuRichNames]
      : [danmakuRichNames, tmdbRichNames];
    for (const names of ordered) {
      if (names) return names;
    }
    return [];
  }, [preferTmdbNames, danmakuRichNames, tmdbRichNames]);

  const loadSavedPlaybackRate = () => {
    if (typeof window === 'undefined') {
      return 1.0;
    }

    const raw = localStorage.getItem('preferredPlaybackRate');
    const parsed = raw ? Number(raw) : 1;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1.0;
  };

  const persistPlaybackRate = (rate: number) => {
    if (typeof window === 'undefined' || !Number.isFinite(rate) || rate <= 0) {
      return;
    }

    localStorage.setItem('preferredPlaybackRate', String(rate));
  };

  const adjustPlaybackRateByStep = (direction: 1 | -1) => {
    if (!artPlayerRef.current) {
      return false;
    }

    // 观影室房员不能自行调整倍速，由房主同步控制
    if (playSync.shouldDisableControls) {
      artPlayerRef.current.notice.show = '倍速由房主決定';
      return true;
    }

    const currentRate = artPlayerRef.current.playbackRate || 1;
    const currentIndex = PLAYBACK_RATE_OPTIONS.reduce((nearestIndex, rate, index) => {
      return Math.abs(rate - currentRate) < Math.abs(PLAYBACK_RATE_OPTIONS[nearestIndex] - currentRate)
        ? index
        : nearestIndex;
    }, 0);
    let nextIndex = -1;
    if (direction > 0) {
      nextIndex = PLAYBACK_RATE_OPTIONS.findIndex((rate) => rate > currentRate + 0.01);
    } else {
      for (let index = PLAYBACK_RATE_OPTIONS.length - 1; index >= 0; index--) {
        if (PLAYBACK_RATE_OPTIONS[index] < currentRate - 0.01) {
          nextIndex = index;
          break;
        }
      }
    }
    const boundedNextIndex = nextIndex === -1 ? currentIndex : nextIndex;
    const effectiveNextIndex = Math.min(
      Math.max(boundedNextIndex, 0),
      PLAYBACK_RATE_OPTIONS.length - 1
    );
    const nextRate = PLAYBACK_RATE_OPTIONS[effectiveNextIndex];

    artPlayerRef.current.playbackRate = nextRate;
    artPlayerRef.current.notice.show =
      effectiveNextIndex === currentIndex
        ? direction > 0
          ? `已經是最快了 ${nextRate}x`
          : `已經是最慢了 ${nextRate}x`
        : `倍速 ${nextRate}x`;
    return true;
  };

  const resetPlaybackRate = () => {
    if (!artPlayerRef.current) {
      return false;
    }

    // 观影室房员不能自行调整倍速，由房主同步控制
    if (playSync.shouldDisableControls) {
      artPlayerRef.current.notice.show = '倍速由房主決定';
      return true;
    }

    artPlayerRef.current.playbackRate = 1;
    artPlayerRef.current.notice.show = '倍速 1x';
    return true;
  };

  const formatQuickForwardDuration = (seconds: number) => {
    if (seconds >= 60) {
      const minutes = Math.floor(seconds / 60);
      const remainingSeconds = seconds % 60;
      return remainingSeconds ? `${minutes} 分 ${remainingSeconds} 秒` : `${minutes} 分鐘`;
    }
    return `${seconds} 秒`;
  };

  const seekQuickForward = () => {
    const player = artPlayerRef.current;
    if (!player) return false;

    const duration = Number.isFinite(player.duration) ? player.duration : Infinity;
    const nextTime = Math.min(duration, (player.currentTime || 0) + quickForwardSecondsRef.current);
    player.currentTime = nextTime;
    player.notice.show = `往後跳 ${formatQuickForwardDuration(quickForwardSecondsRef.current)}`;
    return true;
  };

  const isPlaybackThumbnailDisabled = () => {
    if (typeof window === 'undefined') {
      return true;
    }

    const saved = localStorage.getItem('disablePlaybackThumbnail');
    if (saved !== null) {
      return saved === 'true';
    }

    return true;
  };

  const isDanmakuAutoLoadDisabled = () => {
    if (typeof window === 'undefined') {
      return false;
    }

    const saved = localStorage.getItem('disableAutoLoadDanmaku');
    if (saved !== null) {
      return saved === 'true';
    }

    return (window as any).RUNTIME_CONFIG?.DANMAKU_AUTO_LOAD_DEFAULT === false;
  };

  // 用于记录是否需要在播放器 ready 后跳转到指定进度
  const resumeTimeRef = useRef<number | null>(null);
  // 這條線路沒有原本那一集、先播別集時，記著原本看到哪裡：紀錄不能被蓋掉，換回去還要接著播。
  // from 是紀錄還放在哪個來源底下。要改它用 keepSpot
  const keptSpotRef = useRef<KeptSpot | null>(null);
  // 切换鸿蒙 HLS 内核时，同时恢复切换前的播放/暂停状态。
  const resumePlayingAfterHlsModeSwitchRef = useRef<boolean | null>(null);
  // 播放记录跳转按钮状态
  const playRecordJumpDismissedRef = useRef(false); // 记录用户是否已经关闭过跳转按钮
  const playRecordJumpInitialCheckRef = useRef(true); // 记录是否是首次检查播放记录
  // 上次使用的音量，默认 0.7
  const lastVolumeRef = useRef<number>(0.7);
  // 上次使用的播放速率，默认 1.0
  const lastPlaybackRateRef = useRef<number>(loadSavedPlaybackRate());
  // Safari 切集时会短暂把 playbackRate 重置为 1，这里保留一段恢复窗口避免污染记忆值
  const playbackRateRestoreWindowUntilRef = useRef<number>(0);

  // 换源相关状态
  const [availableSources, setAvailableSources] = useState<SearchResult[]>([]);
  const setSearchedSources = useCallback((sources: SearchResult[]) => {
    setAvailableSources(() =>
      mergeTVBoxBridgePlaybackSources(sources, detailRef.current)
    );
  }, []);
  const [sourceSearchLoading, setSourceSearchLoading] = useState(false);
  const [sourceSearchError, setSourceSearchError] = useState<string | null>(
    null
  );
  // 换源面板的「重试」：搜索函数定义在初始化 effect 里，这里借 ref 拿到它
  const fetchSourcesDataRef = useRef<
    ((query: string) => Promise<SearchResult[]>) | null
  >(null);
  const sourceRetryInFlightRef = useRef(false);
  const playSyncRef = useRef<ReturnType<typeof usePlaySync> | null>(null);
  const handleRetrySourceActivate = useCallback(async () => {
    if (sourceRetryInFlightRef.current) return;
    // playSync 在下面才声明，用 ref 在回调执行时读取
    if (playSyncRef.current?.shouldDisableControls) return;
    const fetchSourcesData = fetchSourcesDataRef.current;
    if (!fetchSourcesData) return;
    sourceRetryInFlightRef.current = true;
    // 静默重搜：失败只在换源面板顶部提示一行，保留已列出的源
    setSourceSearchError(null);
    setSourceSearchLoading(true);
    try {
      const sources = await fetchSourcesData(splitDub(searchTitle || videoTitle).title);
      if (sources.length > 0) {
        setSearchedSources(applyCorrectionsToSources(sources));
      }
    } catch (err) {
      console.error('[Play] 重新搜索失败:', err);
    } finally {
      sourceRetryInFlightRef.current = false;
    }
  }, [searchTitle, setSearchedSources, videoTitle]);
  const [fallbackRecommendations, setFallbackRecommendations] = useState<PlayFallbackRecommendation[]>([]);
  const [hasCompletedSearchRequest, setHasCompletedSearchRequest] = useState(false);
  const [backgroundSourcesLoading, setBackgroundSourcesLoading] = useState(false);

  useEffect(() => {
    try {
      pruneLocalEpisodeProgressStorage();
    } catch (error) {
      console.warn('[Play] Failed to prune local episode progress:', error);
    }
  }, []);

  // 优选和测速开关
  const [optimizationEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('enableOptimization');
      if (saved !== null) {
        try {
          return JSON.parse(saved);
        } catch {
          /* ignore */
        }
      }
    }
    return true;
  });

  const shouldPreferCurrentTVBoxLines =
    optimizationEnabled &&
    !!initialLoadParams.id &&
    isTVBoxBridgeSource(initialLoadParams.source ?? undefined) &&
    !initialLoadParams.line &&
    initialLoadParams.prefer !== 'true';

  const [preferStrategy] = useState<'fast' | 'full'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('preferStrategy');
      if (saved === 'fast' || saved === 'full') {
        return saved;
      }
    }
    return 'fast';
  });

  // 优选偏好：综合判定(balanced) / 分辨率优先(resolution) / 网速优先(speed)
  const [preferMode] = useState<'balanced' | 'resolution' | 'speed'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('preferMode');
      if (saved === 'balanced' || saved === 'resolution' || saved === 'speed') {
        return saved;
      }
    }
    return 'balanced';
  });

  /** 還在挑來源時有值：呼叫它就直接用選的那一個 */
  const pickSourceRef = useRef<((picked: SearchResult) => void) | null>(null);
  /** 等的時候點的那一列指定了第幾個檔：網址寫的集數不算了 */
  const pickedFileRef = useRef(false);
  /** 換好來源、真的開始播時要說的話 */
  const switchedToastRef = useRef('');
  /** 這一輪試過不行的來源，「換下一個」不再換過去；播得出來就重新算 */
  const failedSourcesRef = useRef(new Set<string>());
  /** 正在換清晰度時，影片讀不出來就叫它 */
  const qualityFailedRef = useRef<(() => void) | null>(null);
  // 開始換清晰度之前放的網址和秒數。連著換幾個都播不出來時，要回到最早能播的那個。
  // goBack 是最後一次失敗的那一個
  const qualityBaseRef = useRef<{
    url: string;
    at: number;
    playing: boolean;
    goBack?: () => void;
  } | null>(null);
  // 保存优选时的测速结果，避免EpisodeSelector重复测速
  const [precomputedVideoInfo, setPrecomputedVideoInfo] = useState<
    Map<string, SourceVideoInfo>
  >(new Map());

  // 当前源的视频信息（用于标题旁边显示）
  const [currentSourceVideoInfo, setCurrentSourceVideoInfo] = useState<{
    quality: string;
    loadSpeed: string;
    pingTime: number;
    bitrate: string;
  } | null>(null);

  // 折叠状态（仅在 lg 及以上屏幕有效）
  const [isEpisodeSelectorCollapsed, setIsEpisodeSelectorCollapsed] =
    useState(false);

  // 换源加载状态
  const [isVideoLoading, setIsVideoLoading] = useState(true);
  const [videoLoadingStage, setVideoLoadingStage] = useState<
    'initing' | 'sourceChanging' | 'episodeChanging'
  >('initing');
  const [videoError, setVideoError] = useState<string | null>(null);
  const videoErrorRetryRef = useRef<(() => Promise<void>) | null>(null);
  // 直链播放时 CORS 失败的原始 URL，用于显示"使用代理播放"按钮
  const [corsFailedUrl, setCorsFailedUrl] = useState<string | null>(null);
  // 标记当前视频是否已经尝试过代理（防止 415→直连→失败→代理 的无限循环）
  const proxyAttemptedRef = useRef(false);
  /** 直接抓不到、改由伺服器轉播時記下原因；伺服器也抓不到就顯示這句 */
  const directErrorRef = useRef('');
  const videoUrlRequestSeqRef = useRef(0);
  const lastVideoRequestKeyRef = useRef<string | null>(null);

  // 直链代理域名记忆：检查某个域名是否需要代理
  const isDirectplayDomainProxied = (url: string): boolean => {
    try {
      const domain = new URL(url).hostname;
      const domains: string[] = JSON.parse(localStorage.getItem('directplay_proxy_domains') || '[]');
      return domains.includes(domain);
    } catch { return false; }
  };
  // 将域名记录到代理列表
  const addDirectplayProxyDomain = (url: string) => {
    try {
      const domain = new URL(url).hostname;
      const domains: string[] = JSON.parse(localStorage.getItem('directplay_proxy_domains') || '[]');
      if (!domains.includes(domain)) {
        domains.push(domain);
        localStorage.setItem('directplay_proxy_domains', JSON.stringify(domains));
      }
    } catch { /* ignore */ }
  };

  // 播放器就绪状态（用于触发 usePlaySync 的事件监听器设置）
  const [playerReady, setPlayerReady] = useState(false);
  /** 目前這一個播放器；控制列、設定面板畫在它身上 */
  const [playerArt, setPlayerArt] = useState<Artplayer | null>(null);

  // 播放进度保存相关
  const saveIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastSaveTimeRef = useRef<number>(0);
  /** videoUrl 是哪一集的（spotOf）。剛換集時還是上一集的 */
  const [videoFor, setVideoFor] = useState('');
  /** 換來源時，紀錄等電視換到那一集再搬：電視還在寫原本那一筆 */
  const castMoveRef = useRef<{
    spot: string;
    from: KeptSpot['from'];
    move: () => Promise<void>;
  } | null>(null);
  /** 換來源後還沒播出來，紀錄還放在這個來源底下；真的播了、第一次存進度時才搬 */
  const movingRef = useRef<KeptSpot['from']>(null);
  /** 換來源、換線路的號碼牌：後來又換了別的，先前那次就不算數 */
  const switchRef = useRef(0);
  const tv = useCastTV({
    open: panel === 'cast',
    getMedia: () => castMedia(),
    onSend: () => {
      const player = artPlayerRef.current;
      if (!player?.playing) return undefined;
      player.pause();
      return () => void player.play();
    },
  });
  /** 電視在播，或停了還沒回來這裡看。這時播放器收掉，不會兩邊一起出聲，進度也只有電視在寫 */
  const onTV = tv.casting?.phase === 'waiting' ? null : tv.casting;
  const onTVRef = useRef(onTV);
  onTVRef.current = onTV;
  /** 電視播完了；不是被停掉的 */
  const finished = Boolean(onTV?.phase === 'over' && onTV.now?.finished);
  /** 在這裡換集、換來源就是換電視上的。停掉以後換，是要在這裡看 */
  const tvFollows = onTV?.phase === 'on' || finished;
  const tvFollowsRef = useRef(tvFollows);
  tvFollowsRef.current = tvFollows;
  /** 送出去了、等電視開始：影片這時才載好，不要自己播 */
  const waitingTVRef = useRef(false);
  waitingTVRef.current = tv.busy || tv.casting?.phase === 'waiting';
  /** 打開頁面時電視正在播這部片：接手遙控，不要在這裡又播一份。回電視播到第幾集 */
  const attachTV = (playing: CastTV | undefined, film: SearchResult) => {
    const now = playing?.now;
    if (!playing || !now || now.index > film.episodes.length) return null;
    const index = now.index - 1;
    if (index !== (film.initialEpisodeIndex ?? index)) return null;
    resumeTimeRef.current = now.at;
    tv.attach(playing, spotOf(film, index));
    return index;
  };
  const lastSavedPlayRecordKeyRef = useRef<string | null>(null);
  /** 換集後影片還沒換過來，播放器上的秒數是上一集的，這時不能存 */
  const mediaReadyRef = useRef(false);
  useEffect(() => {
    mediaReadyRef.current = false;
  }, [currentEpisodeIndex, videoUrl]);
  /** 和 videoFor 一樣，但等上面收掉「已經讀好」才更新，舊影片不會被當成新的 */
  const videoForRef = useRef('');
  useEffect(() => {
    videoForRef.current = videoFor;
  }, [videoFor]);

  // 下集预缓存相关
  const nextEpisodePreCacheTriggeredRef = useRef<boolean>(false);
  const nextEpisodePreCacheHlsRef = useRef<any>(null);
  const nextEpisodeDanmakuPreloadTriggeredRef = useRef<boolean>(false);

  const artPlayerRef = useRef<any>(null);
  const artRef = useRef<HTMLDivElement | null>(null);
  // 换集重建播放器前记住网页全屏状态，新播放器 ready 后恢复
  const restoreWebFullscreenOnReadyRef = useRef(false);

  // iOS PWA 自绘全屏：见 globals.css 的 .ios-pwa-immersive。
  // 容器（artRef 的父级）是 JSX 里的固定节点，跨换集重建不换，所以类名能留着不丢全屏。
  const isImmersiveFullscreen = () =>
    !!artRef.current?.parentElement?.classList.contains('ios-pwa-immersive');
  const enterImmersiveFullscreen = () => {
    const wrap = artRef.current?.parentElement;
    if (!wrap) return;
    wrap.classList.add('ios-pwa-immersive');
    document.body.style.overflow = 'hidden';
    // 尺寸变了，催播放器重算（弹幕画布、Anime4K 画布都依赖 resize）
    window.dispatchEvent(new Event('resize'));
  };
  const exitImmersiveFullscreen = () => {
    artRef.current?.parentElement?.classList.remove('ios-pwa-immersive');
    document.body.style.removeProperty('overflow');
    window.dispatchEvent(new Event('resize'));
  };
  // 卸载兜底：用户在全屏里直接返回时，把 body 滚动锁和类名清掉
  useEffect(() => {
    return () => {
      artRef.current?.parentElement?.classList.remove('ios-pwa-immersive');
      document.body.style.removeProperty('overflow');
    };
  }, []);
  const activeHarmonyHlsPlaybackModeRef =
    useRef<HarmonyHlsPlaybackMode | null>(null);
  const activeNetdiskHlsPlaybackModeRef =
    useRef<NetdiskHlsPlaybackMode | null>(null);
  const activeNativeHlsAdBlockRef = useRef<boolean | null>(null);
  const syncAnime4KCanvasFlip = (flip?: string) => {
    const canvas = anime4kRef.current?.canvas as HTMLCanvasElement | undefined;
    if (!canvas) return;

    const currentFlip = flip || artPlayerRef.current?.flip || 'normal';
    canvas.style.transformOrigin = 'center center';
    canvas.style.transform =
      currentFlip === 'horizontal'
        ? 'scaleX(-1)'
        : currentFlip === 'vertical'
          ? 'scaleY(-1)'
          : 'none';
  };
  const customSubtitleInputRef = useRef<HTMLInputElement | null>(null);
  const customSubtitleRef = useRef<CustomSubtitleState | null>(null);
  const [subtitleLabel, setSubtitleLabel] = useState(SUBTITLE_OFF);
  const bitsubRendererRef = useRef<BitsubRendererInstance | null>(null);

  // Wake Lock 相关
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  // 观影室同步功能
  const playSync = usePlaySync({
    artPlayerRef,
    videoId: currentId || '',  // 使用 currentId 状态而不是 searchParams
    videoName: videoTitle || detail?.title || '正在加载...',
    videoYear: videoYear || detail?.year || '',
    searchTitle: searchTitle || '',
    currentEpisode: currentEpisodeIndex + 1,
    currentSource: currentSource || '',
    videoUrl: videoUrl || '',
    playerReady: playerReady,  // 传递播放器就绪状态
  });
  playSyncRef.current = playSync;

  // 監聽網址的集數。只在網址真的換了集數才套用，不然自己換集或播完接下一集會被
  // 拉回網址寫的那一集；房員不能自己換集，一律以網址（房主那一集）為準
  const urlEpisode = searchParams.get('episode');
  useEffect(() => {
    if (urlEpisode) {
      setCurrentEpisodeIndex(Math.max(parseInt(urlEpisode, 10) || 1, 1) - 1);
    }
  }, [urlEpisode, playSync.shouldDisableControls && currentEpisodeIndex]);

  const watchRoomContext = useWatchRoomContextSafe();

  // -----------------------------------------------------------------------------
  // 工具函数（Utils）
  // -----------------------------------------------------------------------------

  const getSubtitleStyle = () => ({
    color: '#fff',
    fontSize: typeof window !== 'undefined' ? localStorage.getItem('subtitleSize') || '2em' : '2em',
  });

  const getSubtitleFileExtension = (fileName: string) => {
    return fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
  };

  const isAdvancedSubtitleFormat = (format: string) => {
    return ADVANCED_SUBTITLE_FORMATS.has(format.toLowerCase());
  };

  const getSourceSubtitleFormat = (subtitle?: SourceSubtitleItem | null) => {
    return (
      subtitle?.format ||
      subtitle?.sourceFormat ||
      subtitle?.codec ||
      ''
    ).toLowerCase();
  };

  const isAdvancedSourceSubtitle = (subtitle?: SourceSubtitleItem | null) => {
    return subtitle?.renderMode === 'jassub' ||
      isAdvancedSubtitleFormat(getSourceSubtitleFormat(subtitle));
  };

  const isBitsubSourceSubtitle = (subtitle?: SourceSubtitleItem | null) => {
    return subtitle?.renderMode === 'bitsub' ||
      BITSUB_SUBTITLE_FORMATS.has(getSourceSubtitleFormat(subtitle));
  };

  // 位图字幕（PGS）无法走 Artplayer 原生 track / JASSUB，需要专用渲染器
  const isCustomRendererSourceSubtitle = (subtitle?: SourceSubtitleItem | null) => {
    return isAdvancedSourceSubtitle(subtitle) || isBitsubSourceSubtitle(subtitle);
  };

  const getJassubSubtitleInstance = (): JassubSubtitleInstance | null => {
    return artPlayerRef.current?.plugins?.artplayerPluginJassub?.instance || null;
  };

  const clearJassubSubtitle = () => {
    try {
      getJassubSubtitleInstance()?.freeTrack?.();
    } catch (error) {
      console.warn('[Subtitle] 清理高级字幕失败:', error);
    }
  };

  const revokeCustomSubtitle = () => {
    const customSubtitle = customSubtitleRef.current;
    if (customSubtitle?.engine === 'native' && customSubtitle.url) {
      URL.revokeObjectURL(customSubtitle.url);
    }

    if (customSubtitle?.engine === 'jassub') {
      clearJassubSubtitle();
    }

    if (customSubtitle?.engine === 'bitsub') {
      clearBitsubSubtitle();
    }

    customSubtitleRef.current = null;
  };

  const switchSubtitle = (url: string, label: string) => {
    if (!artPlayerRef.current) return;

    clearJassubSubtitle();
    clearBitsubSubtitle();
    artPlayerRef.current.subtitle.switch(url, {
      name: label,
      type: 'vtt',
      style: getSubtitleStyle(),
      encoding: 'utf-8',
    });
    artPlayerRef.current.subtitle.show = true;
    setSubtitleLabel(label);
  };

  const closeSubtitle = () => {
    if (!artPlayerRef.current) return;

    artPlayerRef.current.subtitle.show = false;
    clearJassubSubtitle();
    clearBitsubSubtitle();
    setSubtitleLabel(SUBTITLE_OFF);
  };

  const ensureJassubSubtitleInstance = async (
    initialTrack: { content?: string; url?: string }
  ): Promise<{ instance: JassubSubtitleInstance; created: boolean }> => {
    const existingInstance = getJassubSubtitleInstance();
    if (existingInstance) {
      return { instance: existingInstance, created: false };
    }

    if (!initialTrack.content && !initialTrack.url) {
      throw new Error('這份字幕是空的，換一份試試');
    }

    if (!artPlayerRef.current) {
      throw new Error('影片還沒準備好，等開始播再加字幕');
    }

    const JassubPluginModule = await import('artplayer-plugin-jassub');
    const artplayerPluginJassub =
      ((JassubPluginModule as any).default || JassubPluginModule) as any;

    artPlayerRef.current.plugins.add(
      artplayerPluginJassub({
        ...(initialTrack.content
          ? { subContent: initialTrack.content }
          : { subUrl: initialTrack.url }),
        workerUrl: `${JASSUB_ASSET_BASE}/jassub-worker.js`,
        wasmUrl: `${JASSUB_ASSET_BASE}/jassub-worker.wasm`,
        modernWasmUrl: `${JASSUB_ASSET_BASE}/jassub-worker-modern.wasm`,
        availableFonts: {
          [JASSUB_CJK_FONT_FAMILY]: JASSUB_CJK_FONT_URL,
          'liberation sans': `${JASSUB_ASSET_BASE}/default.woff2`,
        },
        fallbackFont: JASSUB_CJK_FONT_FAMILY,
      })
    );

    const instance = getJassubSubtitleInstance();
    if (!instance) {
      throw new Error('這份字幕放不出來，換另一份試試');
    }

    return { instance, created: true };
  };

  const switchAdvancedSubtitle = async (content: string, label: string) => {
    if (!artPlayerRef.current) return;

    artPlayerRef.current.subtitle.show = false;
    const { instance, created } = await ensureJassubSubtitleInstance({ content });

    // 新建实例时 subContent 已作为初始轨道传入；复用实例时需要显式切轨。
    if (!created) {
      await instance.setTrack?.(content);
    }

    setSubtitleLabel(label);
  };

  const switchAdvancedSubtitleByUrl = async (url: string, label: string) => {
    if (!artPlayerRef.current) return;

    artPlayerRef.current.subtitle.show = false;
    const { instance, created } = await ensureJassubSubtitleInstance({ url });

    // 新建实例时 subUrl 已作为初始轨道传入；复用实例时需要显式切轨。
    if (!created) {
      if (instance.setTrackByUrl) {
        await instance.setTrackByUrl(url);
      } else {
        const response = await fetch(url, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!response.ok) {
          throw new Error('拿不到這份字幕，換另一份試試');
        }
        await instance.setTrack?.(await response.text());
      }
    }

    setSubtitleLabel(label);
  };

  const clearBitsubSubtitle = () => {
    const renderer = bitsubRendererRef.current;
    if (!renderer) return;
    bitsubRendererRef.current = null;
    try {
      renderer.dispose?.();
    } catch (error) {
      console.warn('[Subtitle] 清理位图字幕失败:', error);
    }
  };

  // PgsRenderer 无 setTrack 换轨接口：切换位图字幕 = 销毁重建
  const ensureBitsubRenderer = async (source: { url?: string; content?: ArrayBuffer }) => {
    if (!source.url && !source.content) {
      throw new Error('這份字幕是空的，換一份試試');
    }

    const video = artPlayerRef.current?.video;
    if (!video) {
      throw new Error('影片還沒準備好，等開始播再加字幕');
    }

    clearBitsubSubtitle();

    // webpackIgnore：让浏览器原生 import public/ 下的 ESM 模块图，webpack 不介入；
    // 非字面量参数同时也让 esbuild（OpenNext）/swc 无法静态分析，避免 Cloudflare 构建报错
    const { PgsRenderer } = (await import(
      /* webpackIgnore: true */ getBitsubModuleUrl()
    )) as typeof import('libbitsub');

    // loadSubtitles 内部吞掉异常并通过 onError 回调（loadSubtitles 的 catch 不向上抛），
    // 用该回调把加载失败转成 promise 拒绝，以便上层统一走 catch 处理
    let rejectLoad: ((error: Error) => void) | null = null;
    const loadFailure = new Promise<never>((_, reject) => {
      rejectLoad = reject;
    });

    const renderer = new PgsRenderer({
      video,
      ...(source.content ? { subContent: source.content } : { subUrl: source.url }),
      onError: (error: Error) => {
        rejectLoad?.(error);
        rejectLoad = null;
      },
    });

    bitsubRendererRef.current = renderer as unknown as BitsubRendererInstance;
    try {
      // wasm 初始化 + 字幕数据索引完成（失败时回收实例）
      await (renderer as any).waitUntilInitialized();
      await loadFailure;
    } catch (error) {
      clearBitsubSubtitle();
      throw error instanceof Error ? error : new Error(String(error));
    }
    rejectLoad = null;
    return renderer;
  };

  const switchBitsubSubtitle = async (source: { url?: string; content?: ArrayBuffer }, label: string) => {
    if (!artPlayerRef.current) return;

    artPlayerRef.current.subtitle.show = false;
    clearJassubSubtitle();
    await ensureBitsubRenderer(source);
    setSubtitleLabel(label);
  };

  const switchSourceSubtitle = async (subtitle: SourceSubtitleItem) => {
    if (!subtitle.url) return;

    // 位图字幕（PGS）：走 libbitsub 渲染器，无法降级为文本字幕
    if (isBitsubSourceSubtitle(subtitle)) {
      await switchBitsubSubtitle({ url: subtitle.url }, subtitle.label);
      return;
    }

    if (isAdvancedSourceSubtitle(subtitle)) {
      try {
        await switchAdvancedSubtitleByUrl(subtitle.url, subtitle.label);
        return;
      } catch (error) {
        if (!subtitle.fallbackUrl) {
          throw error;
        }

        console.warn('[Subtitle] 高级字幕加载失败，尝试降级为普通字幕:', error);
        switchSubtitle(subtitle.fallbackUrl, subtitle.label);

        toast(`「${subtitle.label}」的特效放不出來，先只顯示文字`);
      }
      return;
    }

    switchSubtitle(subtitle.url, subtitle.label);
  };

  const customSubtitleLabel = (name: string) => '自己加的　' + name;

  const loadNativeCustomSubtitle = async (file: File) => {
    const convertedSubtitle = await convertSubtitleFileToVttObjectUrl(file);
    revokeCustomSubtitle();

    customSubtitleRef.current = {
      ...convertedSubtitle,
      engine: 'native',
      episodeIndex: currentEpisodeIndexRef.current,
    };

    switchSubtitle(
      convertedSubtitle.url,
      customSubtitleLabel(convertedSubtitle.name)
    );

    return convertedSubtitle;
  };

  const loadAdvancedCustomSubtitle = async (file: File, format: string) => {
    const content = await file.text();
    revokeCustomSubtitle();

    customSubtitleRef.current = {
      name: file.name,
      format,
      engine: 'jassub',
      content,
      episodeIndex: currentEpisodeIndexRef.current,
    };

    await switchAdvancedSubtitle(content, customSubtitleLabel(file.name));
  };

  const loadBitsubCustomSubtitle = async (file: File, format: string) => {
    const content = await file.arrayBuffer();
    revokeCustomSubtitle();

    customSubtitleRef.current = {
      name: file.name,
      format,
      engine: 'bitsub',
      binaryContent: content,
      episodeIndex: currentEpisodeIndexRef.current,
    };

    await switchBitsubSubtitle({ content }, customSubtitleLabel(file.name));
  };

  const handleCustomSubtitleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) return;

    const extension = getSubtitleFileExtension(file.name);

    try {
      if (isAdvancedSubtitleFormat(extension)) {
        await loadAdvancedCustomSubtitle(file, extension);
        toast('字幕加好了');
        return;
      }

      if (BITSUB_SUBTITLE_FORMATS.has(extension)) {
        await loadBitsubCustomSubtitle(file, extension);
        toast('字幕加好了');
        return;
      }

      await loadNativeCustomSubtitle(file);
      toast('字幕加好了');
    } catch (error) {
      let displayError = error;

      if (isAdvancedSubtitleFormat(extension)) {
        console.warn('[Subtitle] 高级字幕加载失败，尝试降级为普通字幕:', displayError);

        try {
          await loadNativeCustomSubtitle(file);
          toast('字幕加好了。特效放不出來，先只顯示文字');
          return;
        } catch (fallbackError) {
          console.warn('[Subtitle] 高级字幕降级加载失败:', fallbackError);
          displayError = fallbackError;
        }
      }

      console.warn('[Subtitle] 自定义字幕加载失败:', displayError);
      toast('這份字幕放不出來，確認檔案沒壞，或換另一份試試', { bad: true });
    }
  };

  // 判断剧集状态
  const getSeriesStatus = (detail: SearchResult | null): 'completed' | 'ongoing' | 'unknown' => {
    if (!detail) return 'unknown';

    // 方法1：通过 vod_remarks 判断
    if (detail.vod_remarks) {
      const remarks = detail.vod_remarks.toLowerCase();
      // 判定为完结的关键词
      const completedKeywords = ['全', '完结', '大结局', 'end', '完'];
      // 判定为连载的关键词
      const ongoingKeywords = ['更新至', '连载', '第', '更新到'];

      // 如果包含连载关键词，则为连载中
      if (ongoingKeywords.some(keyword => remarks.includes(keyword))) {
        return 'ongoing';
      }

      // 如果包含完结关键词，则为已完结
      if (completedKeywords.some(keyword => remarks.includes(keyword))) {
        return 'completed';
      }
    }

    // 方法2：通过 vod_total 和实际集数对比判断
    if (detail.vod_total && detail.vod_total > 0 && detail.episodes && detail.episodes.length > 0) {
      // 如果实际集数 >= 总集数，则为已完结
      if (detail.episodes.length >= detail.vod_total) {
        return 'completed';
      }
      // 如果实际集数 < 总集数，则为连载中
      return 'ongoing';
    }

    // 无法判断，返回 unknown
    return 'unknown';
  };

  // 获取当前源的视频信息（分辨率和码率）
  const fetchCurrentSourceVideoInfo = async (force = false) => {
    if (!detail || !detail.episodes || detail.episodes.length === 0) {
      return;
    }

    const cachedInfo = precomputedVideoInfo.get(buildSourceTestKey(
      detail.source,
      detail.id,
      getActiveTVBoxBridgeLine(detail)?.name
    ));
    if (!force && cachedInfo) {
      setCurrentSourceVideoInfo(cachedInfo.hasError || cachedInfo.unsupported ? null : cachedInfo);
      return;
    }

    // 获取当前集数的播放地址
    let episodeUrl = detail.episodes[currentEpisodeIndex];
    if (!episodeUrl) {
      return;
    }
    if (episodeUrl.startsWith('/api/tvbox-bridge/play')) {
      try {
        episodeUrl = (await resolveTVBoxBridgePlaybackUrl(episodeUrl)).url;
      } catch {
        setCurrentSourceVideoInfo(null);
        return;
      }
    }

    // openlist 的 lazy 播放地址或已确认的单文件直链（如 mkv），解析前无法探测分辨率（内部 hls.js XHR 还会触发 CORS 误报），跳过
    if (
      episodeUrl.startsWith('/api/openlist/play') ||
      videoMediaTypeRef.current === 'file'
    ) {
      setCurrentSourceVideoInfo(null);
      return;
    }

    // 简单的正则或者后缀判断，如果明确不是 m3u8 (比如 mp4)，则不走 m3u8 代理
    const isM3u8 = episodeUrl.toLowerCase().includes('.m3u') || !episodeUrl.toLowerCase().match(/\.(mp4|flv|webm|mkv|avi|mov)(\?.*)?$/);

    if (currentSource === 'directplay' && isM3u8) {
      // 仅当 localStorage 记忆了该域名需要代理时才走代理
      if (isDirectplayDomainProxied(episodeUrl)) {
        const tokenParam = proxyToken ? `&token=${encodeURIComponent(proxyToken)}` : '';
        episodeUrl = `/api/proxy-m3u8?url=${encodeURIComponent(episodeUrl)}&source=directplay${tokenParam}`;
      } else {
        // 直链模式且未走代理：跳过 HLS.js 探测。
        // getVideoResolutionFromM3u8 内部使用 HLS.js (XMLHttpRequest) 加载，
        // 而 XHR 受 CORS 限制，探测必然失败。实际播放器通过 <video src> 加载不受 CORS 影响。
        console.log('[视频信息] 直链直连模式，跳过分辨率探测（避免 CORS 误报）');
        setCurrentSourceVideoInfo(null);
        return;
      }
    } else if (sourceProxyMode && isM3u8) {
      episodeUrl = `/api/proxy/vod/m3u8?url=${encodeURIComponent(episodeUrl)}&source=${encodeURIComponent(currentSource)}`;
    }

    try {
      const info = await getVideoResolutionFromM3u8(episodeUrl, 6000);
      setCurrentSourceVideoInfo(info);
    } catch (error) {
      console.error('获取视频信息失败:', error);
      setCurrentSourceVideoInfo(null);
    }
  };

  // 播放源优选函数
  const preferBestSource = async (
    sources: SearchResult[],
    scope: 'sources' | 'current-source-lines' = 'sources'
  ): Promise<SearchResult> => {
    const allCurrentSourceLines = scope === 'current-source-lines';
    const quickCurrentSourceLines =
      allCurrentSourceLines && preferStrategy === 'fast';
    const preferenceStartedAt = performance.now();
    const logLines = allCurrentSourceLines || sources.some((source) =>
      isTVBoxBridgeSource(source.source)
    );
    const logLinePreference = (event: string, data: Record<string, unknown>) => {
      if (!logLines) return;
      printLinePreferenceLog(event, {
        总耗时ms: Math.round(performance.now() - preferenceStartedAt),
        ...data,
      });
    };
    const startedTestKeys = new Set<string>();
    logLinePreference('开始', {
      范围: allCurrentSourceLines ? '当前源线路' : '多源及线路',
      策略: preferStrategy,
      评分偏好: preferMode,
      原线路: sources[0]?.activeLine,
      线路解析超时ms: quickCurrentSourceLines ? 15000 : undefined,
      媒体测速超时ms: 6000,
      来源: sources.map((source) => ({
        source: source.source,
        id: source.id,
        名称: source.source_name,
      })),
    });
    if (allCurrentSourceLines && getTVBoxBridgeLines(sources[0]).length <= 1) {
      logLinePreference('跳过', { 原因: '没有可比较的多条线路' });
      return sources[0];
    }
    if (sources.length === 1 && !allCurrentSourceLines && !isTVBoxBridgeSource(sources[0].source)) return sources[0];

    type SourceTestResult = {
      source: SearchResult;
      /** 参与测速的线路名（tvbox 源才有） */
      line?: string;
      testResult: SourceVideoInfo;
    };
    type MaybeSourceTestResult = SourceTestResult | null;

    const sortedByWeight = [...sources].sort((a, b) => {
      const weightA = a.weight ?? 0;
      const weightB = b.weight ?? 0;
      return weightB - weightA;
    });

    /**
     * tvbox 源的线路只有 /api/detail 才知道，而搜索结果里 episodes 一律为空。
     * 优选前先补一次详情：只补将要参与测速的前 TVBOX_BRIDGE_MAX_SEARCH_SOURCES 个
     * tvbox 源，并发 4，失败就按「无线路」处理（静默降级，不影响其他源）。
     */
    const bridgeSourcesNeedingDetail = sortedByWeight
      .filter(
        (source) =>
          isTVBoxBridgeSource(source.source) &&
          source.id &&
          getTVBoxBridgeLines(source).length === 0
      )
      .slice(0, TVBOX_BRIDGE_MAX_SEARCH_SOURCES);

    if (bridgeSourcesNeedingDetail.length > 0) {
      const detailByKey = new Map<string, SearchResult>();
      let cursor = 0;
      const fetchDetailWorker = async () => {
        while (cursor < bridgeSourcesNeedingDetail.length) {
          const index = cursor++;
          const source = bridgeSourcesNeedingDetail[index];
          try {
            const response = await fetch(
              appendSpecialSourceParam(
                `/api/source-detail?source=${encodeURIComponent(
                  source.source
                )}&id=${encodeURIComponent(source.id)}&title=${encodeURIComponent(
                  source.title
                )}`
              )
            );
            if (!response.ok) continue;
            const detail = (await response.json()) as SearchResult;
            if (detail && getTVBoxBridgeLines(detail).length > 0) {
              detailByKey.set(`${source.source}-${source.id}`, detail);
            }
          } catch (error) {
            console.warn('[优选] 获取 TVBox 源详情失败，跳过该源:', error);
          }
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(4, bridgeSourcesNeedingDetail.length) },
          () => fetchDetailWorker()
        )
      );

      sortedByWeight.forEach((source, index) => {
        const detail = detailByKey.get(`${source.source}-${source.id}`);
        if (!detail) return;
        sortedByWeight[index] = {
          ...source,
          episodes: detail.episodes,
          episodes_titles: detail.episodes_titles,
          lines: detail.lines,
          activeLine: detail.activeLine,
          proxyMode: detail.proxyMode,
        };
      });
    }

    /**
     * 测速条目：tvbox 源是「一源一卡 + 卡内多线路」，
     * 多源优选时每个 tvbox 源只测前 TVBOX_BRIDGE_MAX_TEST_LINES 条线路，
     * 且最多 TVBOX_BRIDGE_MAX_SEARCH_SOURCES 个 tvbox 源参与；单源不限线路数，等待各线路完成测速。
     */
    const testEntries = (() => {
      const entries: Array<{ source: SearchResult; line?: string }> = [];
      let bridgeSourceCount = 0;
      sortedByWeight.forEach((source) => {
        const lines = getTVBoxBridgeLines(source);
        if (lines.length === 0) {
          entries.push({ source });
          return;
        }
        if (bridgeSourceCount >= TVBOX_BRIDGE_MAX_SEARCH_SOURCES) return;
        bridgeSourceCount += 1;
        const linesToTest = allCurrentSourceLines
          ? lines
          : lines.slice(0, TVBOX_BRIDGE_MAX_TEST_LINES);
        linesToTest.forEach((line) => {
          entries.push({ source, line: line.name });
        });
      });
      return entries;
    })();
    logLinePreference('参与测速的线路', {
      数量: testEntries.length,
      线路: testEntries.map(({ source, line }) => ({
        source: source.source,
        id: source.id,
        名称: source.source_name,
        线路: line,
      })),
    });

    const finalizeSelection = (
      completedResults: MaybeSourceTestResult[]
    ): SearchResult => {
      const newVideoInfoMap = new Map<string, SourceVideoInfo>();
      completedResults.forEach((result) => {
        if (!result) return;
        newVideoInfoMap.set(
          buildSourceTestKey(result.source.source, result.source.id, result.line),
          result.testResult
        );
      });
      setPrecomputedVideoInfo(newVideoInfoMap);

      const successfulResults = completedResults.filter(
        (result): result is SourceTestResult =>
          !!result && !result.testResult.hasError && !result.testResult.unsupported
      );
      const logSummary = (scores = new Map<string, number>()) => {
        if (!logLines) return;
        const resultsByKey = new Map(
          completedResults.filter((result): result is SourceTestResult => !!result)
            .map((result) => [
              buildSourceTestKey(result.source.source, result.source.id, result.line),
              result.testResult,
            ])
        );
        logLinePreference('结果汇总', {
          参与数量: testEntries.length,
          完成数量: resultsByKey.size,
          成功数量: successfulResults.length,
        });
        const rows = testEntries.map(({ source, line }) => {
          const key = buildSourceTestKey(source.source, source.id, line);
          const info = resultsByKey.get(key);
          return {
            source: source.source,
            id: source.id,
            线路: line || '默认',
            状态: !info
              ? startedTestKeys.has(key) ? '未完成' : '未开始'
              : info.unsupported ? '不支持测速' : info.hasError ? '失败' : '成功',
            原因: info?.reason || info?.errorType || '',
            速度: info?.loadSpeed,
            分辨率: info?.quality,
            延迟ms: info?.pingTime,
            评分: scores.get(key),
          };
        });
        logLinePreference('结果明细', { 线路: rows });
        console.table(rows);
      };

      if (successfulResults.length === 0) {
        logSummary();
        logLinePreference('回退到原线路', {
          原因: '没有测通的线路',
          source: sortedByWeight[0].source,
          id: sortedByWeight[0].id,
          线路: getActiveTVBoxBridgeLine(sortedByWeight[0])?.name,
        });
        console.warn(
          allCurrentSourceLines
            ? '当前源线路未测通，保留原线路'
            : '所有播放源测速都失败，按权重排序'
        );
        return sortedByWeight[0];
      }

      const validSpeeds = successfulResults
        .map((result) => {
          const speedStr = result.testResult.loadSpeed;
          if (speedStr === '未知' || speedStr === '测量中...') return 0;

          const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
          if (!match) return 0;

          const value = parseFloat(match[1]);
          const unit = match[2];
          return unit === 'MB/s' ? value * 1024 : value;
        })
        .filter((speed) => speed > 0);

      const maxSpeed = validSpeeds.length > 0 ? Math.max(...validSpeeds) : 1024;

      const validPings = successfulResults
        .map((result) => result.testResult.pingTime)
        .filter((ping) => ping > 0);

      const minPing = validPings.length > 0 ? Math.min(...validPings) : 50;
      const maxPing = validPings.length > 0 ? Math.max(...validPings) : 1000;

      const resultsWithScore = successfulResults.map((result) => ({
        ...result,
        score: calculateSourceScore(
          result.testResult,
          maxSpeed,
          minPing,
          maxPing,
          result.source.weight ?? 0
        ),
      }));

      resultsWithScore.sort((a, b) => b.score - a.score);
      logSummary(new Map(resultsWithScore.map((result) => [
        buildSourceTestKey(result.source.source, result.source.id, result.line),
        result.score,
      ])));

      console.log('播放源评分排序结果:');
      resultsWithScore.forEach((result, index) => {
        console.log(
          `${index + 1}. ${result.source.source_name}${
            result.line ? ` [${result.line}]` : ''
          } - 评分: ${result.score.toFixed(2)} (${result.testResult.quality}, ${result.testResult.loadSpeed
          }, ${result.testResult.pingTime}ms)`
        );
      });

      // 命中的是某条线路时，把该线路的剧集与选中标记一起带回去
      // （否则播放地址还是第一条线路的，与测速结果对不上）
      const winner = resultsWithScore[0];
      logLinePreference('最终选中', {
        source: winner.source.source,
        id: winner.source.id,
        线路: winner.line || getActiveTVBoxBridgeLine(winner.source)?.name,
        评分: winner.score,
        速度: winner.testResult.loadSpeed,
        分辨率: winner.testResult.quality,
        延迟ms: winner.testResult.pingTime,
      });
      if (winner.line && isTVBoxBridgeSource(winner.source.source)) {
        const winnerLine = getTVBoxBridgeLines(winner.source).find(
          (item) => item.name === winner.line
        );
        return {
          ...winner.source,
          activeLine: winner.line,
          episodes: winnerLine?.episodes ?? winner.source.episodes,
          episodes_titles:
            winnerLine?.episodes_titles ?? winner.source.episodes_titles,
        };
      }
      return winner.source;
    };

    const testEpisodeUrl = (entry: { source: SearchResult; line?: string }) => {
      const episodes = entry.line
        ? getTVBoxBridgeLines(entry.source).find((line) => line.name === entry.line)?.episodes
        : entry.source.episodes;
      const index = allCurrentSourceLines
        ? resolveEpisodeIndexForLine(
            episodes?.length || 0,
            currentEpisodeIndexRef.current
          )
        : episodes && episodes.length > 1
          ? 1
          : 0;
      return episodes?.[index] || '';
    };
    // 快速线路优选边解析边测速，避免一条慢线路阻塞已解析完成的线路。
    const batchParseStartedAt = performance.now();
    if (!quickCurrentSourceLines) {
      logLinePreference('批量解析开始', { 数量: testEntries.length });
    }
    const bridgeProbeResults = quickCurrentSourceLines
      ? new Map()
      : await probeTVBoxBridgePlaybackLines(testEntries.map(testEpisodeUrl));
    if (!quickCurrentSourceLines) {
      logLinePreference('批量解析完成', {
        解析耗时ms: Math.round(performance.now() - batchParseStartedAt),
        解析成功数量: Array.from(bridgeProbeResults.values()).filter((result) => result.ok).length,
      });
    }

    const runSourceTest = async (
      entry: { source: SearchResult; line?: string },
      signal?: AbortSignal
    ): Promise<MaybeSourceTestResult> => {
      const { source, line } = entry;
      const testStartedAt = performance.now();
      const testContext = { source: source.source, id: source.id, 线路: line };
      let testPhase = '准备';
      startedTestKeys.add(buildSourceTestKey(source.source, source.id, line));
      logLinePreference('线路任务开始', testContext);
      const failedResult = (info: Partial<SourceVideoInfo> = {}): SourceTestResult => {
        logLinePreference(signal?.aborted ? '取消未完成任务' : '线路未测通', {
          ...testContext,
          阶段: testPhase,
          线路耗时ms: Math.round(performance.now() - testStartedAt),
          原因: info.reason || info.errorType || '无法访问',
          不支持测速: !!info.unsupported,
        });
        return {
          source,
          line,
          testResult: {
            quality: '错误', loadSpeed: '未知', pingTime: 0, bitrate: '未知',
            hasError: true, errorType: 'unreachable', ...info,
          },
        };
      };
      try {
        // 线路的播放地址在 lines[].episodes 里；非 tvbox 源用自身的 episodes
        const lineInfo = line
          ? getTVBoxBridgeLines(source).find((item) => item.name === line)
          : undefined;
        const episodes = lineInfo ? lineInfo.episodes : source.episodes;
        if (!episodes || episodes.length === 0) {
          console.warn(`播放源 ${source.source_name} 没有可用的播放地址`);
          return failedResult({ reason: '无剧集' });
        }

        let episodeUrl = testEpisodeUrl(entry);
        let resolvedMediaType: string | undefined;

        const isM3u8 = episodeUrl.toLowerCase().includes('.m3u') || !episodeUrl.toLowerCase().match(/\.(mp4|flv|webm|mkv|avi|mov)(\?.*)?$/);
        if (source.source === 'directplay' && isM3u8) {
          if (isDirectplayDomainProxied(episodeUrl)) {
            const tokenParam = proxyToken ? `&token=${encodeURIComponent(proxyToken)}` : '';
            episodeUrl = `/api/proxy-m3u8?url=${encodeURIComponent(episodeUrl)}&source=directplay${tokenParam}`;
          }
        } else if (source.proxyMode && isM3u8) {
          episodeUrl = `/api/proxy/vod/m3u8?url=${encodeURIComponent(episodeUrl)}&source=${encodeURIComponent(source.source)}`;
        }

        // 解析后下载真实媒体分片测速；快速优选不等待其他线路的解析。
        if (episodeUrl.startsWith('/api/tvbox-bridge/play')) {
          testPhase = '线路解析';
          const parseStartedAt = performance.now();
          logLinePreference('线路解析开始', {
            ...testContext,
            已批量解析: !quickCurrentSourceLines,
          });
          const result = quickCurrentSourceLines
            ? (await probeTVBoxBridgePlaybackLines([episodeUrl], signal, 15000)).get(
                episodeUrl
              )
            : bridgeProbeResults.get(testEpisodeUrl(entry));
          if (!result?.ok) {
            return failedResult(result?.unsupported
              ? { hasError: false, unsupported: true, reason: result.reason }
              : { errorType: result?.errorType || 'unreachable', reason: result?.error || '获取媒体流地址失败' });
          }
          episodeUrl = result.url;
          resolvedMediaType = result.mediaType;
          logLinePreference('线路解析完成', {
            ...testContext,
            解析耗时ms: Math.round(performance.now() - parseStartedAt),
            媒体类型: result.mediaType,
          });
        }

        testPhase = '媒体测速';
        const mediaTimeoutMs = 6000;
        const mediaStartedAt = performance.now();
        const mediaAddress = new URL(episodeUrl, window.location.origin);
        logLinePreference('媒体测速开始', {
          ...testContext,
          测速函数: 'getVideoResolutionFromM3u8',
          超时ms: mediaTimeoutMs,
          媒体类型: resolvedMediaType,
          协议: mediaAddress.protocol,
          域名: mediaAddress.host,
          源代理开关: !!source.proxyMode,
          地址类型: mediaAddress.pathname.endsWith('/api/stream')
            ? '桥接流代理'
            : mediaAddress.pathname.startsWith('/api/proxy')
              ? '站点播放代理'
              : '媒体直连',
          页面协议: window.location.protocol,
        });
        const testResult = await getVideoResolutionFromM3u8(episodeUrl, mediaTimeoutMs, signal);
        logLinePreference('媒体测速完成', {
          ...testContext,
          测速耗时ms: Math.round(performance.now() - mediaStartedAt),
          线路耗时ms: Math.round(performance.now() - testStartedAt),
          速度: testResult.loadSpeed,
          分辨率: testResult.quality,
          延迟ms: testResult.pingTime,
          码率: testResult.bitrate,
        });

        // 只拿到元数据还没有下载样本，不能当作线路测速成功。
        if (isTVBoxBridgeSource(source.source) && testResult.loadSpeed === '未知') {
          return failedResult({ errorType: 'timeout', reason: '未取得下载样本' });
        }

        return {
          source,
          line,
          testResult,
        };
      } catch (error) {
        logLinePreference('线路任务异常', {
          ...testContext,
          阶段: testPhase,
          异常: error instanceof Error ? error.message : String(error),
        });
        return failedResult({
          errorType: error instanceof SpeedTestError ? error.type : 'unreachable',
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    };

    setTesting({ done: 0, total: testEntries.length });
    // 測好一個就先寫出來，等的人看得到進度，也可以自己先挑一個
    const testSingleSource = async (
      entry: (typeof testEntries)[number]
    ): Promise<MaybeSourceTestResult> => {
      const result = await runSourceTest(entry);
      setTesting((prev) => prev && { ...prev, done: prev.done + 1 });
      if (result) {
        setPrecomputedVideoInfo((prev) =>
          new Map(prev).set(
            buildSourceTestKey(entry.source.source, entry.source.id, entry.line),
            result.testResult
          )
        );
      }
      return result;
    };

    const maxConcurrency = allCurrentSourceLines
      ? 2
      : Math.max(1, Math.ceil(testEntries.length / 2));

    const runAllWithSameConcurrency = async (): Promise<MaybeSourceTestResult[]> => {
      const results: MaybeSourceTestResult[] = new Array(testEntries.length);
      let nextIndex = 0;

      const worker = async () => {
        while (nextIndex < testEntries.length) {
          const currentIndex = nextIndex++;
          results[currentIndex] = await testSingleSource(testEntries[currentIndex]);
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(maxConcurrency, testEntries.length) }, () =>
          worker()
        )
      );

      return results;
    };

    if (
      allCurrentSourceLines ||
      preferStrategy === 'full' ||
      sortedByWeight.length < 5
    ) {
      const allResults = await runAllWithSameConcurrency();
      return finalizeSelection(allResults);
    }

    // 快测只覆盖权重最高的 5 个源；tvbox 源的线路跟随所属源一起进入优先集合
    const topPrioritySources = new Set(
      sortedByWeight.slice(0, 5).map((source) => `${source.source}-${source.id}`)
    );
    const topPriorityKeys = new Set(
      testEntries
        .filter((entry) =>
          topPrioritySources.has(`${entry.source.source}-${entry.source.id}`)
        )
        .map((entry) =>
          buildSourceTestKey(entry.source.source, entry.source.id, entry.line)
        )
    );
    const topPriorityTotal = topPriorityKeys.size;

    const quickResults = await new Promise<MaybeSourceTestResult[]>((resolve) => {
      const results: Array<MaybeSourceTestResult | undefined> = new Array(testEntries.length);
      let nextIndex = 0;
      let activeCount = 0;
      let completedCount = 0;
      let topCompletedCount = 0;
      let topSuccessCount = 0;
      let settled = false;

      const maybeResolve = () => {
        if (settled) return;

        if (topCompletedCount === topPriorityTotal && topSuccessCount > 0) {
          settled = true;
          resolve(
            results.filter((result) => result !== undefined) as MaybeSourceTestResult[]
          );
          return;
        }

        if (completedCount === testEntries.length) {
          settled = true;
          resolve(results as MaybeSourceTestResult[]);
          return;
        }

        while (!settled && activeCount < maxConcurrency && nextIndex < testEntries.length) {
          const currentIndex = nextIndex++;
          const entry = testEntries[currentIndex];
          const sourceKey = buildSourceTestKey(
            entry.source.source,
            entry.source.id,
            entry.line
          );
          activeCount += 1;

          testSingleSource(entry)
            .then((result) => {
              results[currentIndex] = result;
              completedCount += 1;

              if (topPriorityKeys.has(sourceKey)) {
                topCompletedCount += 1;
                if (result && !result.testResult.hasError && !result.testResult.unsupported) {
                  topSuccessCount += 1;
                }
              }
            })
            .finally(() => {
              activeCount -= 1;
              maybeResolve();
            });
        }
      };

      maybeResolve();
    });

    return finalizeSelection(quickResults);
  };

  // 计算播放源综合评分
  const calculateSourceScore = (
    testResult: {
      quality: string;
      loadSpeed: string;
      pingTime: number;
    },
    maxSpeed: number,
    minPing: number,
    maxPing: number,
    weight = 0
  ): number => {
    let score = 0;

    // 根据优选偏好确定各维度权重（三项相加恒为 1，保证基础分维持 0-100 量级，
    // 权重加分的相对影响在不同偏好下保持一致）
    const dimensionWeights = (() => {
      switch (preferMode) {
        case 'resolution': // 分辨率优先
          return { quality: 0.6, speed: 0.25, ping: 0.15 };
        case 'speed': // 网速优先（下载速度 + 延迟）
          return { quality: 0.15, speed: 0.55, ping: 0.3 };
        default: // balanced 综合判定（当前模式）
          return { quality: 0.4, speed: 0.4, ping: 0.2 };
      }
    })();

    // 分辨率评分
    const qualityScore = (() => {
      switch (testResult.quality) {
        case '4K':
          return 100;
        case '2K':
          return 85;
        case '1080p':
          return 75;
        case '720p':
          return 60;
        case '480p':
          return 40;
        case 'SD':
          return 20;
        default:
          return 0;
      }
    })();
    score += qualityScore * dimensionWeights.quality;

    // 下载速度评分 - 基于最大速度线性映射
    const speedScore = (() => {
      const speedStr = testResult.loadSpeed;
      if (speedStr === '未知' || speedStr === '测量中...') return 30;

      // 解析速度值
      const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
      if (!match) return 30;

      const value = parseFloat(match[1]);
      const unit = match[2];
      const speedKBps = unit === 'MB/s' ? value * 1024 : value;

      // 基于最大速度线性映射，最高100分
      const speedRatio = speedKBps / maxSpeed;
      return Math.min(100, Math.max(0, speedRatio * 100));
    })();
    score += speedScore * dimensionWeights.speed;

    // 网络延迟评分 - 基于延迟范围线性映射
    const pingScore = (() => {
      const ping = testResult.pingTime;
      if (ping <= 0) return 0; // 无效延迟给默认分

      // 如果所有延迟都相同，给满分
      if (maxPing === minPing) return 100;

      // 线性映射：最低延迟=100分，最高延迟=0分
      const pingRatio = (maxPing - ping) / (maxPing - minPing);
      return Math.min(100, Math.max(0, pingRatio * 100));
    })();
    score += pingScore * dimensionWeights.ping;

    // 权重加分 - 直接加到总分上（0-100分）
    score += weight;

    return Math.round(score * 100) / 100; // 保留两位小数
  };

  const cleanupLocalPlaybackBlobUrls = () => {
    if (typeof window === 'undefined') return;
    const urls = (window as any).__localFileBlobUrls;
    if (Array.isArray(urls)) {
      urls.forEach((url) => {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
      });
    }
    (window as any).__localFileBlobUrls = [];
  };

  // 检查是否有本地下载的视频
  const checkLocalDownload = async (
    source: string,
    videoId: string,
    episodeIndex: number
  ): Promise<boolean> => {
    if (!enableOfflineDownload || !hasOfflinePermission) {
      return false;
    }

    try {
      const response = await fetch(
        `/api/offline-download?action=check&source=${encodeURIComponent(source)}&videoId=${encodeURIComponent(videoId)}&episodeIndex=${episodeIndex}`
      );

      if (response.ok) {
        const data = await response.json();
        return data.downloaded || false;
      }
    } catch (error) {
      console.error('检查本地下载失败:', error);
    }

    return false;
  };

  /**
   * 检查 File System API 本地下载
   */
  const checkFileSystemDownload = async (
    title: string,
    source?: string,
    videoId?: string,
    episodeIndex?: number
  ): Promise<{ hasLocal: boolean; dirHandle?: FileSystemDirectoryHandle }> => {
    try {
      if (!source || !videoId || episodeIndex === undefined) {
        return { hasLocal: false };
      }
      // 換過下載資料夾的話，之前那幾集還在原本的資料夾
      const saved = (await downloadDB.getCompletedTasks()).find(
        (task) =>
          task.dir &&
          task.source === source &&
          task.videoId === videoId &&
          task.episodeIndex === episodeIndex
      );
      const dirHandle = saved?.dir ?? (await downloadDB.readDownloadDir());
      if (!dirHandle) return { hasLocal: false };

      // 请求读权限
      const permission = await (dirHandle as any).queryPermission({ mode: 'read' });
      if (permission !== 'granted') {
        const requestPermission = await (dirHandle as any).requestPermission({ mode: 'read' });
        if (requestPermission !== 'granted') {
          console.warn('未获得读权限');
          return { hasLocal: false };
        }
      }

      const sourceDirHandle = await dirHandle.getDirectoryHandle(source, { create: false });
      const videoIdDirHandle = await sourceDirHandle.getDirectoryHandle(videoId, { create: false });
      const epDirHandle = await videoIdDirHandle.getDirectoryHandle(`ep${episodeIndex + 1}`, { create: false });

      // 检查是否存在 playlist.m3u8 文件
      await epDirHandle.getFileHandle('playlist.m3u8', { create: false });
      console.log('找到本地下载文件:', title, `(${source}/${videoId}/ep${episodeIndex + 1})`);
      return { hasLocal: true, dirHandle: epDirHandle };
    } catch (error) {
      // 沒下載過這一集時找不到資料夾，也會走到這裡
      console.warn('检查本地文件失败:', error);
      return { hasLocal: false };
    }
  };

  /**
   * 判断当前是否应启用 14 分钟链接续期
   * xiaoya：始终启用；openlist：PathMeta.refresh14m 为 true
   */
  const shouldEnableLinkRefresh = () => {
    const lazyUrl = currentXiaoyaUrlRef.current;
    if (!lazyUrl) return false;

    if (lazyUrl.startsWith('/api/xiaoya/play')) {
      return true;
    }

    if (lazyUrl.startsWith('/api/openlist/play')) {
      return Boolean(detailRef.current?.refresh14m);
    }

    return false;
  };

  /**
   * 是否像 HLS/m3u8 播放地址（xiaoya 仍只在此场景启 14 分钟定时器）
   */
  const isM3u8LikePlayUrl = (url: string) => {
    if (!url) return false;
    const lower = url.toLowerCase();
    return (
      lower.includes('.m3u8') ||
      lower.includes('.m3u') ||
      lower.includes('/m3u8/') ||
      lower.includes('m3u8')
    );
  };

  /**
   * 是否应在拿到真实地址后启动 14 分钟定时器
   * - xiaoya：保持原逻辑，仅 m3u8 启
   * - openlist：PathMeta.refresh14m 开启即可（签名 URL 常无扩展名）
   */
  const shouldStartLinkRefreshTimer = (resolvedPlayUrl?: string) => {
    if (!shouldEnableLinkRefresh()) {
      linkRefreshEligibleRef.current = false;
      return false;
    }
    const lazyUrl = currentXiaoyaUrlRef.current;
    // openlist：PathMeta.refresh14m 已通过 shouldEnableLinkRefresh；签名 URL 常无扩展名
    if (lazyUrl?.startsWith('/api/openlist/play')) {
      linkRefreshEligibleRef.current = true;
      return true;
    }
    // xiaoya：保持原逻辑，仅 m3u8 启定时器
    const ok = isM3u8LikePlayUrl(resolvedPlayUrl || '');
    linkRefreshEligibleRef.current = ok;
    return ok;
  };

  /**
   * 获取当前播放用的 video / hls 实例（定时器不依赖创建时闭包）
   */
  const getPlaybackMedia = (preferredHls?: any, preferredVideo?: HTMLVideoElement) => {
    const video =
      preferredVideo ||
      (artPlayerRef.current?.video as HTMLVideoElement | undefined) ||
      null;
    const hls = preferredHls || (video as any)?.hls || null;
    return { video, hls };
  };

  /**
   * 刷新成功后的统一收尾：提示、重置重试、重启定时器
   */
  const finishLinkRefresh = (
    isScheduled: boolean,
    preferredHls?: any,
    preferredVideo?: HTMLVideoElement
  ) => {
    setIsRefreshingUrl(false);
    if (artPlayerRef.current) {
      artPlayerRef.current.notice.show = isScheduled
        ? '影片網址換新的了'
        : '影片網址過期了，已經換成新的';
    }
    retryCountRef.current = 0;
    startRefreshTimer(preferredHls, preferredVideo);
  };

  /**
   * 刷新 xiaoya / openlist 链接（静默刷新，尽量不打断播放）
   * - HLS：用 hls.loadSource 换源
   * - 直链（mp4 等）：直接改 video.src
   * hls / video 可选；定时器触发时会从 artPlayer 重新取
   */
  const refreshXiaoyaUrl = async (
    preferredHls?: any,
    preferredVideo?: HTMLVideoElement,
    isScheduled = false
  ) => {
    // 防抖：距离上次刷新不足3秒则不刷新
    const now = Date.now();
    if (now - lastRefreshTimeRef.current < 3000) {
      console.log('[链接刷新] 防抖跳过');
      return false;
    }

    // 重试次数限制（仅对错误触发的刷新）
    if (!isScheduled && retryCountRef.current >= 3) {
      console.error('[链接刷新] 重试次数已达上限');
      videoErrorRetryRef.current = async () => window.location.reload();
      setVideoError('影片網址過期了，重新拿了三次都沒拿到。');
      const { hls } = getPlaybackMedia(preferredHls, preferredVideo);
      try {
        hls?.destroy?.();
      } catch {
        // ignore
      }
      return false;
    }

    // 检查是否有原始URL
    if (!currentXiaoyaUrlRef.current) {
      console.warn('[链接刷新] 无原始URL，跳过刷新');
      return false;
    }

    if (!shouldEnableLinkRefresh()) {
      console.log('[链接刷新] 当前路径未开启 refresh14m，跳过');
      return false;
    }

    console.log(`[链接刷新] 开始刷新 (${isScheduled ? '定时' : '错误触发'})`);
    setIsRefreshingUrl(true);

    if (!isScheduled) {
      retryCountRef.current++;
    }
    lastRefreshTimeRef.current = now;

    try {
      // 先请求新链接；请求期间继续播放，进度要在换源前一刻再记录，
      // 否则恢复会回退到请求开始时的时间点（倒退几秒）
      const separator = currentXiaoyaUrlRef.current.includes('?') ? '&' : '?';
      const fetchUrl = `${currentXiaoyaUrlRef.current}${separator}format=json&t=${Date.now()}`;

      const response = await fetch(fetchUrl);
      const data = await response.json();

      if (!data.url) {
        throw new Error('未获取到有效链接');
      }

      // play 响应可带回 refresh14m，配置热更新后仍一致
      if (
        typeof data.refresh14m === 'boolean' &&
        currentXiaoyaUrlRef.current.startsWith('/api/openlist/play')
      ) {
        if (detailRef.current?.source === 'openlist') {
          detailRef.current.refresh14m = data.refresh14m;
        }
        if (!data.refresh14m) {
          currentXiaoyaUrlRef.current = '';
          clearRefreshTimer();
          setIsRefreshingUrl(false);
          console.log('[链接刷新] play 响应 refresh14m=false，停止续期');
          return false;
        }
      }

      // 保存清晰度列表（若有）
      if (data.qualities && data.qualities.length > 0) {
        setVideoQualities(data.qualities);
      }

      console.log('[链接刷新] 获取到新链接');

      // 链接就绪后再取 media，并在此刻记录进度（换源前最后一刻）
      const { video, hls } = getPlaybackMedia(preferredHls, preferredVideo);
      if (!video) {
        throw new Error('播放器尚未就绪');
      }

      const currentTime = video.currentTime;
      const isPaused = video.paused;
      console.log(
        `[链接刷新] 换源前记录进度 (${isScheduled ? '定时' : '错误触发'}):`,
        currentTime
      );

      // 优先走 HLS 换源；没有 hls 实例时按 progressive 直链处理
      if (hls && typeof hls.loadSource === 'function') {
        try {
          hls.stopLoad();
        } catch {
          // ignore
        }
        hls.loadSource(data.url);

        await new Promise<void>((resolve, reject) => {
          const HlsEvents = (hls.constructor as any).Events;
          let settled = false;
          let finished = false;

          const cleanup = () => {
            try {
              hls.off(HlsEvents.MANIFEST_PARSED, onManifestParsed);
            } catch {
              // ignore
            }
            window.clearTimeout(timeoutId);
          };

          const complete = () => {
            if (finished) return;
            finished = true;
            finishLinkRefresh(isScheduled, hls, video);
            resolve();
          };

          const onManifestParsed = () => {
            if (settled) return;
            settled = true;
            cleanup();

            try {
              hls.startLoad(currentTime);
            } catch {
              // ignore
            }

            const restorePlayback = () => {
              if (currentTime > 0) {
                try {
                  video.currentTime = currentTime;
                } catch {
                  // ignore
                }
              }

              const afterSeek = () => {
                console.log('[链接刷新] HLS 刷新完成，恢复到:', video.currentTime);
                if (!isPaused) {
                  video.play().catch((err) => {
                    console.warn('[链接刷新] 自动播放失败:', err);
                  });
                } else {
                  video.pause();
                }
                complete();
              };

              if (currentTime > 0) {
                video.addEventListener('seeked', afterSeek, { once: true });
                // seeked 偶发不触发时兜底
                window.setTimeout(() => {
                  afterSeek();
                }, 1500);
              } else {
                afterSeek();
              }
            };

            if (video.readyState >= 2) {
              restorePlayback();
            } else {
              video.addEventListener('loadeddata', restorePlayback, { once: true });
              window.setTimeout(() => {
                restorePlayback();
              }, 3000);
            }
          };

          hls.once(HlsEvents.MANIFEST_PARSED, onManifestParsed);

          const timeoutId = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(new Error('加载超时'));
          }, 10000);
        });

        return true;
      }

      // progressive / 原生播放：直接换 src 并恢复进度
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let finished = false;
        const cleanup = () => {
          video.removeEventListener('loadeddata', onLoaded);
          video.removeEventListener('error', onError);
          window.clearTimeout(timeoutId);
        };

        const complete = () => {
          if (finished) return;
          finished = true;
          finishLinkRefresh(isScheduled, null, video);
          resolve();
        };

        const onLoaded = () => {
          if (settled) return;
          settled = true;
          cleanup();

          if (currentTime > 0) {
            try {
              video.currentTime = currentTime;
            } catch {
              // ignore
            }
          }

          const afterSeek = () => {
            console.log('[链接刷新] 直链刷新完成，恢复到:', video.currentTime);
            if (!isPaused) {
              video.play().catch((err) => {
                console.warn('[链接刷新] 自动播放失败:', err);
              });
            } else {
              video.pause();
            }
            complete();
          };

          if (currentTime > 0) {
            video.addEventListener('seeked', afterSeek, { once: true });
            window.setTimeout(afterSeek, 1500);
          } else {
            afterSeek();
          }
        };

        const onError = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('直链加载失败'));
        };

        video.addEventListener('loadeddata', onLoaded, { once: true });
        video.addEventListener('error', onError, { once: true });
        const timeoutId = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('加载超时'));
        }, 10000);

        try {
          video.src = data.url;
          video.load();
        } catch (err) {
          settled = true;
          cleanup();
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });

      return true;
    } catch (error) {
      console.error('[链接刷新] 刷新失败:', error);
      setIsRefreshingUrl(false);

      // 如果是定时刷新失败，不显示错误（继续使用旧链接）
      if (isScheduled) {
        console.warn('[链接刷新] 定时刷新失败，继续使用旧链接');
        // 5分钟后再试一次
        setTimeout(() => {
          if (currentXiaoyaUrlRef.current && shouldEnableLinkRefresh()) {
            refreshXiaoyaUrl(undefined, undefined, true);
          }
        }, 5 * 60 * 1000);
        return false;
      }

      // 错误触发的刷新失败，如果还有重试次数，延迟后再试
      if (retryCountRef.current < 3) {
        console.log(`[链接刷新] 2秒后重试 (${retryCountRef.current}/3)`);
        setTimeout(() => {
          if (currentXiaoyaUrlRef.current && shouldEnableLinkRefresh()) {
            refreshXiaoyaUrl(undefined, undefined, false);
          }
        }, 2000);
      } else {
        videoErrorRetryRef.current = async () => window.location.reload();
        setVideoError('影片網址過期了，重新拿了三次都沒拿到。');
        const { hls } = getPlaybackMedia(preferredHls, preferredVideo);
        try {
          hls?.destroy?.();
        } catch {
          // ignore
        }
      }

      return false;
    }
  };

  /**
   * 启动14分钟定时刷新器
   * xiaoya：始终启用；openlist：仅当 detail.refresh14m 为 true
   * 不依赖 hls 是否已就绪；到期时再取当前播放器实例
   */
  const startRefreshTimer = (preferredHls?: any, preferredVideo?: HTMLVideoElement) => {
    // 清除旧定时器
    if (refreshTimerRef.current) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }

    // 无原始可刷新 URL 则跳过
    if (!currentXiaoyaUrlRef.current) {
      return;
    }

    if (!shouldEnableLinkRefresh()) {
      const isOpenlistPlayUrl = currentXiaoyaUrlRef.current.startsWith(
        '/api/openlist/play'
      );
      if (isOpenlistPlayUrl) {
        console.log('[定时刷新] OpenList 路径未开启 refresh14m，跳过');
      }
      linkRefreshEligibleRef.current = false;
      return;
    }

    // xiaoya：仅 m3u8 可启（由 shouldStartLinkRefreshTimer 写入 eligible）
    // openlist：eligible 在 refresh14m 判定时已置 true
    const isOpenlistPlayUrl = currentXiaoyaUrlRef.current.startsWith(
      '/api/openlist/play'
    );
    if (!isOpenlistPlayUrl && !linkRefreshEligibleRef.current) {
      console.log('[定时刷新] xiaoya 非 m3u8，跳过定时器（保持原逻辑）');
      return;
    }
    if (isOpenlistPlayUrl) {
      linkRefreshEligibleRef.current = true;
    }

    console.log('[定时刷新] 启动14分钟定时器');

    // 14分钟 = 840000毫秒
    refreshTimerRef.current = setTimeout(() => {
      console.log('[定时刷新] 14分钟到期，开始刷新');
      if (!currentXiaoyaUrlRef.current || !shouldEnableLinkRefresh()) {
        return;
      }
      // 优先用调用时传入的实例，否则从当前播放器取
      refreshXiaoyaUrl(preferredHls, preferredVideo, true);
    }, 14 * 60 * 1000);
  };

  /**
   * 清除刷新定时器
   */
  const clearRefreshTimer = () => {
    if (refreshTimerRef.current) {
      console.log('[定时刷新] 清除定时器');
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  };

  // 更新视频地址
  const updateVideoUrl = async (
    detailData: SearchResult | null,
    episodeIndex: number
  ) => {
    // 重置刷新相关状态
    retryCountRef.current = 0;
    lastRefreshTimeRef.current = 0;
    currentXiaoyaUrlRef.current = ''; // 清空旧的原始URL
    linkRefreshEligibleRef.current = false;
    clearRefreshTimer(); // 清除旧的定时器
    isInitialLoadRef.current = true; // 重置为首次加载

    // 动态设置 referrer policy：不发送 Referer
    const existingMeta = document.querySelector('meta[name="referrer"]');
    if (!existingMeta) {
      const meta = document.createElement('meta');
      meta.name = 'referrer';
      meta.content = 'no-referrer';
      document.head.appendChild(meta);
    }

    if (
      !detailData ||
      !detailData.episodes ||
      episodeIndex >= detailData.episodes.length
    ) {
      // 这类源统一先走详情懒加载，如果 episodes 为空则跳过
      if (isLazyDetailSource(detailData?.source) && (!detailData?.episodes || detailData.episodes.length === 0)) {
        setPlaybackSourceBadge(null);
        return;
      }
      setPlaybackSourceBadge(null);
      setVideoUrl('');
      return;
    }

    // 换线路也算一次新的播放请求（同一个源同一个集号，但地址不同）
    const requestKey = spotOf(detailData, episodeIndex);
    const isEpisodeSwitchRequest = lastVideoRequestKeyRef.current !== requestKey;
    lastVideoRequestKeyRef.current = requestKey;
    const requestSeq = ++videoUrlRequestSeqRef.current;
    videoErrorRetryRef.current = null;
    videoMediaTypeRef.current = '';
    mediaCorsFallbackRef.current = false;

    let newUrl = detailData?.episodes[episodeIndex] || '';
    let nextPlaybackSourceBadge: PlaybackSourceBadge = null;
    const isXiaoyaLazyPlayUrl = newUrl.startsWith('/api/xiaoya/play');
    const isTVBoxLazyPlayUrl = newUrl.startsWith('/api/tvbox-bridge/play');

    if (isEpisodeSwitchRequest && (isXiaoyaLazyPlayUrl || isTVBoxLazyPlayUrl)) {
      setVideoLoadingStage('episodeChanging');
      setIsVideoLoading(true);
      setVideoError(null);
      setCorsFailedUrl(null);

      if (artPlayerRef.current?.video) {
        try {
          const video = artPlayerRef.current.video as HTMLVideoElement;
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch (error) {
          console.warn('切集时清空旧视频源失败:', error);
        }
      }

      if (videoUrl) {
        setVideoUrl('');
      }
    }

    // 如果是小雅、openlist 或 tvbox 桥接接口，先请求获取真实 URL
    const isSpecialLazyPlayUrl =
      isXiaoyaLazyPlayUrl ||
      isTVBoxLazyPlayUrl ||
      newUrl.startsWith('/api/openlist/play') ||
      newUrl.startsWith('/api/netdisk/115/play') ||
      newUrl.startsWith('/api/netdisk/123/play') ||
      newUrl.startsWith('/api/netdisk/quark/play') ||
      newUrl.startsWith('/api/netdisk/uc/play') ||
      newUrl.startsWith('/api/netdisk/baidu/play') ||
      newUrl.startsWith('/api/source-script/play');

    if (isSpecialLazyPlayUrl) {
      try {
        // 保存原始 lazy URL（用于后续刷新）
        // xiaoya：始终可刷新；openlist：先保存，再以 play 响应的 refresh14m 最终裁定
        const originalLazyUrl = newUrl;
        if (
          originalLazyUrl.startsWith('/api/xiaoya/play') ||
          originalLazyUrl.startsWith('/api/openlist/play')
        ) {
          currentXiaoyaUrlRef.current = originalLazyUrl;
        }

        // 添加 format=json 参数
        const separator = newUrl.includes('?') ? '&' : '?';
        const fetchUrl = isTVBoxLazyPlayUrl
          ? appendSpecialSourceParam(`${newUrl}${separator}format=json`)
          : `${newUrl}${separator}format=json`;

        const data = isTVBoxLazyPlayUrl
          ? await resolveTVBoxBridgePlaybackUrl(newUrl)
          : await (await fetch(fetchUrl)).json();
        if (requestSeq !== videoUrlRequestSeqRef.current) {
          return;
        }
        if (data.url) {
          newUrl = data.url;
          // 记录服务端探测出的媒体类型（openlist: hls/file），供单文件直连分流
          if (originalLazyUrl.startsWith('/api/openlist/play')) {
            videoMediaTypeRef.current =
              data.mediaType === 'hls' || data.mediaType === 'file'
                ? data.mediaType
                : '';
          }
          // play 响应可带回 refresh14m，覆盖 detail（配置热更新后仍一致）
          if (originalLazyUrl.startsWith('/api/openlist/play')) {
            const refresh14m =
              typeof data.refresh14m === 'boolean'
                ? data.refresh14m
                : Boolean(detailData?.refresh14m);
            if (detailData) {
              detailData.refresh14m = refresh14m;
            }
            if (detailRef.current?.source === 'openlist') {
              detailRef.current.refresh14m = refresh14m;
            }
            // 未开启续期时清空，避免误启定时器
            currentXiaoyaUrlRef.current = refresh14m ? originalLazyUrl : '';
          }
          // 保存清晰度列表
          if (data.qualities && data.qualities.length > 0) {
            setVideoQualities(data.qualities);
          } else {
            setVideoQualities([]);
          }

          // 拿到真实播放地址后立刻启动 14 分钟续期（避免仅依赖 MANIFEST_PARSED）
          // xiaoya：仅 m3u8；openlist：refresh14m 即可（签名链常无扩展名）
          if (
            currentXiaoyaUrlRef.current &&
            shouldStartLinkRefreshTimer(newUrl)
          ) {
            isInitialLoadRef.current = false;
            startRefreshTimer();
          }
        } else if (originalLazyUrl.startsWith('/api/openlist/play')) {
          // 未拿到 url 时不保留 lazy url，避免无效续期
          currentXiaoyaUrlRef.current = '';
        }
      } catch (error) {
        if (requestSeq !== videoUrlRequestSeqRef.current) {
          return;
        }
        console.error('获取播放链接失败:', error);
        setVideoQualities([]);
        currentXiaoyaUrlRef.current = ''; // 获取失败，清空
        if (isTVBoxLazyPlayUrl) {
          videoErrorRetryRef.current = () => updateVideoUrl(detailData, episodeIndex);
          setIsVideoLoading(false);
          setVideoError('拿不到這一集的影片網址。');
          return;
        }
      }
    } else {
      // 非小雅/openlist 源，清空清晰度列表
      setVideoQualities([]);
    }

    // 检查是否有 File System API 本地下载的文件
    const episodeTitle = detailData?.episodes_titles?.[episodeIndex] || `第${episodeIndex + 1}集`;
    const fileSystemCheck = await checkFileSystemDownload(
      episodeTitle,
      currentSource || undefined,
      currentId || undefined,
      episodeIndex
    );
    if (requestSeq !== videoUrlRequestSeqRef.current) {
      return;
    }

    if (fileSystemCheck.hasLocal && fileSystemCheck.dirHandle) {
      // 使用本地文件播放
      try {
        cleanupLocalPlaybackBlobUrls();
        // 读取 m3u8 文件
        const fileHandle = await fileSystemCheck.dirHandle.getFileHandle('playlist.m3u8', { create: false });
        const file = await fileHandle.getFile();
        const content = await file.text();

        // 解析 m3u8 文件，为每个 ts 文件创建 Blob URL
        const lines = content.split('\n');
        const modifiedLines: string[] = [];
        const blobUrls: string[] = []; // 保存 Blob URL 以便后续清理

        for (const line of lines) {
          const trimmedLine = line.trim();

          // 如果是 ts 文件
          if (trimmedLine.endsWith('.ts')) {
            try {
              // 读取 ts 文件
              const tsFileHandle = await fileSystemCheck.dirHandle.getFileHandle(trimmedLine, { create: false });
              const tsFile = await tsFileHandle.getFile();

              // 创建 Blob URL
              const blobUrl = URL.createObjectURL(tsFile);
              blobUrls.push(blobUrl);

              // 替换为 Blob URL
              modifiedLines.push(line.replace(trimmedLine, blobUrl));
            } catch (error) {
              console.error(`读取 ts 文件失败: ${trimmedLine}`, error);
              modifiedLines.push(line);
            }
          }
          // 如果是加密密钥
          else if (trimmedLine.includes('key.key')) {
            try {
              const keyFileHandle = await fileSystemCheck.dirHandle.getFileHandle('key.key', { create: false });
              const keyFile = await keyFileHandle.getFile();
              const keyBlobUrl = URL.createObjectURL(keyFile);
              blobUrls.push(keyBlobUrl);
              modifiedLines.push(line.replace('key.key', keyBlobUrl));
            } catch (error) {
              console.error('读取密钥文件失败:', error);
              modifiedLines.push(line);
            }
          }
          else {
            modifiedLines.push(line);
          }
        }

        // 创建修改后的 m3u8 的 Blob URL
        const modifiedContent = modifiedLines.join('\n');
        const m3u8Blob = new Blob([modifiedContent], { type: 'application/vnd.apple.mpegurl' });
        newUrl = URL.createObjectURL(m3u8Blob);
        nextPlaybackSourceBadge = 'local';

        // 保存 Blob URLs 到 window，以便在切换视频时清理
        (window as any).__localFileBlobUrls = blobUrls;

        console.log('使用 File System API 本地文件播放（Blob URL 模式）:', episodeTitle);
      } catch (error) {
        console.error('读取本地文件失败:', error);
      }
    }

    let indexedDBCheck: Awaited<ReturnType<typeof getIndexedDBVideoPlaybackUrl>> = { hasLocal: false };

    // 如果没有 File System API 本地文件，检查 IndexedDB 应用内离线缓存
    if (!fileSystemCheck.hasLocal && currentSource && currentId) {
      indexedDBCheck = await getIndexedDBVideoPlaybackUrl(
        currentSource,
        currentId,
        episodeIndex,
        { preferServiceWorker: true }
      );
      if (requestSeq !== videoUrlRequestSeqRef.current) {
        indexedDBCheck.objectUrls?.forEach((url) => URL.revokeObjectURL(url));
        return;
      }

      if (indexedDBCheck.hasLocal && indexedDBCheck.url) {
        cleanupLocalPlaybackBlobUrls();
        if (indexedDBCheck.objectUrls?.length) {
          (window as any).__localFileBlobUrls = indexedDBCheck.objectUrls;
        }
        newUrl = indexedDBCheck.url;
        nextPlaybackSourceBadge = 'local';
        console.log(
          `使用 IndexedDB 本地缓存播放（${indexedDBCheck.mode === 'service-worker' ? 'Service Worker' : 'Blob 降级'} 模式）:`,
          episodeTitle
        );
      }
    }

    // 如果没有 File System API / IndexedDB 本地文件，检查服务器端本地下载
    if (!fileSystemCheck.hasLocal && !indexedDBCheck.hasLocal) {
      const hasLocalFile = await checkLocalDownload(currentSource, currentId, episodeIndex);
      if (requestSeq !== videoUrlRequestSeqRef.current) {
        return;
      }

      if (hasLocalFile) {
        // 使用本地代理接口,URL以.m3u8结尾以便Artplayer自动识别
        newUrl = `/api/offline-download/local/${currentSource}/${currentId}/${episodeIndex}/playlist.m3u8`;
        nextPlaybackSourceBadge = 'offline';
        console.log('使用服务器端本地下载文件播放:', newUrl);
      } else {
        const isM3u8 = newUrl.toLowerCase().includes('.m3u') || !newUrl.toLowerCase().match(/\.(mp4|flv|webm|mkv|avi|mov)(\?.*)?$/);

        if (sourceProxyMode && newUrl && isM3u8) {
          // 如果视频源启用了代理模式,且不是本地下载,则通过代理播放
          newUrl = `/api/proxy/vod/m3u8?url=${encodeURIComponent(newUrl)}&source=${encodeURIComponent(currentSource)}`;
          console.log('使用代理模式播放:', newUrl);
        } else if (currentSource === 'directplay' && newUrl && isM3u8) {
          // 直链播放模式：检查 localStorage 是否记录了该域名需要代理
          if (isDirectplayDomainProxied(newUrl)) {
            const tokenParam = proxyToken ? `&token=${encodeURIComponent(proxyToken)}` : '';
            newUrl = `/api/proxy-m3u8?url=${encodeURIComponent(newUrl)}&source=directplay${tokenParam}`;
            console.log('直链播放（域名已记忆）使用代理模式:', newUrl);
          } else {
            console.log('直链播放默认直连模式，不使用代理:', newUrl);
          }
        } else if (!isM3u8) {
          console.log('非 m3u8 格式，豁免代理框架，直接播放原始URL:', newUrl);
        }
      }
    }

    if (requestSeq !== videoUrlRequestSeqRef.current) {
      return;
    }
    setVideoFor(requestKey);
    if (isEpisodeSwitchRequest || newUrl !== videoUrl) {
      setVideoUrl(newUrl);
    }
    setPlaybackSourceBadge(nextPlaybackSourceBadge);
  };

  // 处理下载指定集数（支持批量下载）
  const handleDownloadEpisode = async (episodeIndexes: number[], offlineMode = false) => {
    if (!detail || !detail.episodes || episodeIndexes.length === 0) {
      toast('影片網址還沒準備好，等影片開始播再試', { bad: true });
      return;
    }

    const tokenParam = proxyToken ? `&token=${encodeURIComponent(proxyToken)}` : '';
    const origin = `${window.location.protocol}//${window.location.host}`;

    let successCount = 0;
    let failCount = 0;

    // 批量处理下载，已經有的集數不算成功也不算失敗
    for (const episodeIndex of episodeIndexes) {
      if (episodeIndex >= detail.episodes.length) {
        failCount++;
        continue;
      }

      const episodeUrl = detail.episodes[episodeIndex];

      // 离线下载模式：无论是否开启去广告，都走非去广告逻辑
      const proxyUrl = offlineMode
        ? episodeUrl  // 离线下载不使用代理，直接使用原始URL
        : (externalPlayerAdBlock
          ? `${origin}/api/proxy-m3u8?url=${encodeURIComponent(episodeUrl)}&source=${encodeURIComponent(currentSource)}${tokenParam}`
          : episodeUrl);

      const isM3u8 = episodeUrl.toLowerCase().includes('.m3u8') || episodeUrl.toLowerCase().includes('/m3u8/');

      if (offlineMode && isM3u8) {
        // 离线下载模式 - 调用服务器API
        try {
          const downloadTitle = `${videoTitle}_第${episodeIndex + 1}集`;
          const response = await fetch('/api/offline-download', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              source: currentSource,
              videoId: currentId,
              episodeIndex,
              title: downloadTitle,
              m3u8Url: proxyUrl,
              metadata: detail ? {
                videoTitle: detail.title,
                cover: detail.poster,
                description: detail.desc,
                year: detail.year,
                rating: undefined, // SearchResult 没有 rating 字段
                totalEpisodes: detail.episodes?.length,
              } : undefined,
            }),
          });

          const data = await response.json();

          if (response.ok) {
            successCount++;
          } else if (response.status !== 400 || !data.message) {
            console.error(`离线下载任务创建失败 (第${episodeIndex + 1}集):`, data.error);
            failCount++;
          }
        } catch (error) {
          console.error(`离线下载任务创建失败 (第${episodeIndex + 1}集):`, error);
          failCount++;
        }
      } else if (isM3u8) {
        // M3U8格式 - 使用新的下载器，TS 格式
        try {
          const downloadTitle = `${videoTitle}_第${episodeIndex + 1}集`;
          const added = await addDownloadTask(proxyUrl, downloadTitle, 'TS', {
            source: currentSource || undefined,
            videoId: currentId || undefined,
            episodeIndex,
          });
          if (added) successCount++;
        } catch (error) {
          console.error(`添加下载任务失败 (第${episodeIndex + 1}集):`, error);
          failCount++;
        }
      } else {
        // 普通视频格式 - 直接下载
        try {
          const a = document.createElement('a');
          a.href = proxyUrl;
          a.download = `${videoTitle}_第${episodeIndex + 1}集.mp4`;
          a.target = '_blank';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          successCount++;
          // 添加延迟避免浏览器阻止多个下载
          await new Promise(resolve => setTimeout(resolve, 300));
        } catch (error) {
          console.error(`下载失败 (第${episodeIndex + 1}集):`, error);
          failCount++;
        }
      }
    }

    // 显示结果通知
    const look = {
      act: '看下載',
      href: offlineMode ? '/downloads?tab=server' : '/downloads',
    };
    if (successCount === 0) {
      if (failCount > 0) {
        toast('沒有開始下載，等一下再試一次', { bad: true });
      } else if (offlineMode) {
        toast('選的都在家裡的伺服器了', look);
      }
      // 存到這台裝置時，已經有的由 DownloadContext 提示
      return;
    }
    const files = totalEpisodes > 1 ? ` ${successCount} 集` : '';
    toast(
      failCount > 0
        ? `開始下載${files}，另外 ${failCount} 集沒有成功`
        : offlineMode
          ? `伺服器開始下載${files}了`
          : `開始下載${files}了`,
      look
    );
  };

  const ensureVideoSource = (video: HTMLVideoElement | null, url: string) => {
    if (!video || !url) return;
    const sources = Array.from(video.getElementsByTagName('source'));
    const isHlsJsActive = !!(video as any).hls;
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isIOSWebKit =
      /iPad|iPhone|iPod/i.test(userAgent) ||
      (/Macintosh/i.test(userAgent) &&
        typeof navigator !== 'undefined' &&
        navigator.maxTouchPoints > 1);
    const isSafari =
      isIOSWebKit ||
      (/Safari/i.test(userAgent) &&
        !/Chrome|Chromium|Edg|OPR|Android/i.test(userAgent));
    const isHlsLikeSource =
      videoMediaTypeRef.current !== 'file' &&
      (/\.m3u8?($|\?)/i.test(url) ||
        url.includes('/api/proxy-m3u8') ||
        url.includes('/api/proxy/vod/m3u8'));

    if (isSafari && isHlsJsActive && isHlsLikeSource) {
      // HLS 由 hls.js 接管时，不能再给 <video> 塞原始 m3u8 source，
      // 否则 Safari 可能切回原生 HLS，和 MSE/hls.js 抢同一个播放器。
      sources.forEach((s) => s.remove());
    } else {
      const existedSource = sources.find((s) => s.src === url);
      if (existedSource) {
        if (isHlsLikeSource) {
          existedSource.type = 'application/vnd.apple.mpegurl';
        }
      } else {
        // 移除旧的 source，保持唯一
        sources.forEach((s) => s.remove());
        const sourceEl = document.createElement('source');
        sourceEl.src = url;
        if (isHlsLikeSource) {
          sourceEl.type = 'application/vnd.apple.mpegurl';
        }
        video.appendChild(sourceEl);
      }
    }

    // 始终允许远程播放（AirPlay / Cast）
    video.disableRemotePlayback = false;
    // 如果曾经有禁用属性，移除之
    if (video.hasAttribute('disableRemotePlayback')) {
      video.removeAttribute('disableRemotePlayback');
    }

    // 确保 playsinline 属性存在（iOS 兼容性）
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    // 使用 property 方式也设置一次，确保兼容性
    (video as any).playsInline = true;
    (video as any).webkitPlaysInline = true;

    // openlist/emby/xiaoya/netdisk：CORS 模式加载，需配套「moontvplus 扩展」注入 ACAO 后 Anime4K 才能读帧
    applyVideoCrossOrigin(video, currentSourceRef.current);
  };

  const prepareHarmonyHlsReinit = () => {
    const player = artPlayerRef.current;
    if (player) {
      const currentTime = Number(player.currentTime) || 0;
      resumeTimeRef.current = currentTime > 0 ? currentTime : null;
      resumePlayingAfterHlsModeSwitchRef.current = !player.paused;
    }

    videoErrorRetryRef.current = null;
    setVideoError(null);
    setCorsFailedUrl(null);
    setVideoLoadingStage('sourceChanging');
    setIsVideoLoading(true);
    setPlayerReady(false);
  };

  const buildNativeHlsPlaybackUrl = (url: string) => {
    if (!url || typeof window === 'undefined') return url;

    try {
      const isAbsoluteUrl = /^https?:\/\//i.test(url);
      const parsedUrl = new URL(url, window.location.origin);

      // 桌面 Safari 原生 HLS：不论去广告开关，统一改走免 Cookie 的 AirPlay 全量代理（绝对地址，
      // 接收端直接请求本站）。令牌缺失或非 http(s) HLS（blob:、本地下载、网盘直连等）时沿用原逻辑。
      const playbackToken = playbackTokenRef.current;
      if (
        airplayProxyActive &&
        playbackToken &&
        playbackToken.expiresAt > Date.now() &&
        videoMediaTypeRef.current !== 'file'
      ) {
        const isProxyWrapper =
          parsedUrl.origin === window.location.origin &&
          (parsedUrl.pathname === '/api/proxy-m3u8' ||
            parsedUrl.pathname === '/api/proxy/m3u8' ||
            parsedUrl.pathname === '/api/proxy/vod/m3u8');
        const sourceUrl = isProxyWrapper
          ? parsedUrl.searchParams.get('url') || ''
          : url;
        if (
          /^https?:\/\//i.test(sourceUrl) &&
          (isProxyWrapper || isHlsPlaybackUrl(sourceUrl))
        ) {
          const params = new URLSearchParams({
            url: sourceUrl,
            source: currentSourceRef.current,
            pt: playbackToken.token,
          });
          if (!nativeHlsAdBlockEnabled) params.set('adblock', 'false');
          return `${window.location.origin}/api/proxy-m3u8/index.m3u8?${params.toString()}`;
        }
      }

      // 已经走服务端去广告代理时，只切换过滤参数，避免重复嵌套代理。
      if (parsedUrl.pathname === '/api/proxy-m3u8') {
        if (nativeHlsAdBlockEnabled) {
          parsedUrl.searchParams.delete('adblock');
        } else {
          parsedUrl.searchParams.set('adblock', 'false');
        }
        return isAbsoluteUrl
          ? parsedUrl.toString()
          : `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;
      }

      if (!nativeHlsAdBlockEnabled) return url;

      let originalUrl = url;
      let proxySegments = false;

      // 保留视频源原有的全量代理能力，同时改由 proxy-m3u8 执行去广告。
      if (parsedUrl.pathname === '/api/proxy/vod/m3u8') {
        originalUrl = parsedUrl.searchParams.get('url') || '';
        proxySegments = true;
      } else if (parsedUrl.pathname === '/api/proxy/m3u8') {
        originalUrl = parsedUrl.searchParams.get('url') || '';
      }

      if (!/^https?:\/\//i.test(originalUrl)) return url;

      const params = new URLSearchParams({
        url: originalUrl,
        source: currentSourceRef.current,
      });
      if (proxyToken) params.set('token', proxyToken);
      if (proxySegments) params.set('proxySegments', 'true');
      return `/api/proxy-m3u8?${params.toString()}`;
    } catch (error) {
      console.warn('[Harmony HLS] 构建原生去广告地址失败:', error);
      return url;
    }
  };

  // true：可立即初始化播放器；false：令牌请求中，完成后递增 playbackTokenVersion 重跑初始化。
  // 失败或刚请求过时在冷却期内直接返回 true（回退原地址），避免反复重建播放器。
  const ensurePlaybackToken = () => {
    const current = playbackTokenRef.current;
    if (
      (current &&
        current.expiresAt - Date.now() > PLAYBACK_TOKEN_MIN_REMAINING_MS) ||
      Date.now() < playbackTokenNextAttemptRef.current
    ) {
      return true;
    }

    if (!playbackTokenRequestRef.current) {
      playbackTokenRequestRef.current = fetch('/api/playback-token', {
        cache: 'no-store',
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as {
            token?: unknown;
            expiresAt?: unknown;
          };
          if (
            typeof data.token !== 'string' ||
            typeof data.expiresAt !== 'number'
          ) {
            throw new Error('响应格式无效');
          }
          playbackTokenRef.current = {
            token: data.token,
            expiresAt: data.expiresAt * 1000,
          };
        })
        .catch((err) => {
          console.warn('[AirPlay] 获取播放令牌失败，回退原播放地址:', err);
        })
        .finally(() => {
          playbackTokenRequestRef.current = null;
          playbackTokenNextAttemptRef.current =
            Date.now() + PLAYBACK_TOKEN_RETRY_COOLDOWN_MS;
          setPlaybackTokenVersion((version) => version + 1);
        });
    }
    return false;
  };

  const switchHarmonyHlsPlaybackMode = (mode: HarmonyHlsPlaybackMode) => {
    if (mode === harmonyHlsPlaybackMode) return;

    prepareHarmonyHlsReinit();

    try {
      localStorage.setItem(HARMONY_HLS_PLAYBACK_MODE_KEY, mode);
    } catch {
      // 隐私模式等场景可能禁用 localStorage，但不应阻止本次切换。
    }
    setHarmonyHlsPlaybackMode(mode);
  };

  const switchNetdiskHlsPlaybackMode = (mode: NetdiskHlsPlaybackMode) => {
    if (mode === netdiskHlsPlaybackMode) return;

    prepareHarmonyHlsReinit();

    try {
      localStorage.setItem(NETDISK_HLS_PLAYBACK_MODE_KEY, mode);
    } catch {
      // 隐私模式等场景可能禁用 localStorage，但不应阻止本次切换。
    }
    setNetdiskHlsPlaybackMode(mode);
  };

  const toggleToolbarAdBlock = () => {
    if (
      canToggleNativeHls &&
      harmonyHlsPlaybackMode === 'native' &&
      isHlsPlaybackUrl(videoUrl)
    ) {
      prepareHarmonyHlsReinit();
    }
    setExternalPlayerAdBlock(!externalPlayerAdBlock);
  };

  // Wake Lock 相关函数
  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await (navigator as any).wakeLock.request(
          'screen'
        );
        console.log('Wake Lock 已启用');
      }
    } catch (err) {
      console.warn('Wake Lock 请求失败:', err);
    }
  };

  const releaseWakeLock = async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        console.log('Wake Lock 已释放');
      }
    } catch (err) {
      console.warn('Wake Lock 释放失败:', err);
    }
  };

  // 清理播放器资源的统一函数
  const cleanupPlayer = async () => {
    revokeCustomSubtitle();
    // 位图字幕渲染器可能独立于 customSubtitle 存在（源字幕切换路径），兜底销毁
    clearBitsubSubtitle();

    // 清除刷新定时器
    clearRefreshTimer();

    // 先清理Anime4K，避免GPU纹理错误
    await cleanupAnime4K();

    if (artPlayerRef.current) {
      try {
        // 在销毁前先移除弹幕显示/隐藏事件监听器，避免 destroy 时触发 hide 事件导致状态被错误保存
        if (artPlayerRef.current) {
          artPlayerRef.current.off('artplayerPluginDanmuku:show');
          artPlayerRef.current.off('artplayerPluginDanmuku:hide');
        }

        // 在销毁前从弹幕插件读取最新配置并保存
        if (danmakuPluginRef.current?.option && artPlayerRef.current.storage) {
          // 获取当前弹幕设置的快照，避免循环引用
          const currentDanmakuSettings = danmakuSettingsRef.current;
          const danmakuPluginOption = danmakuPluginRef.current.option;

          const currentSettings = {
            ...currentDanmakuSettings,
            opacity: danmakuPluginOption.opacity || currentDanmakuSettings.opacity,
            fontSize: danmakuPluginOption.fontSize || currentDanmakuSettings.fontSize,
            speed: danmakuPluginOption.speed || currentDanmakuSettings.speed,
            marginTop: (danmakuPluginOption.margin && danmakuPluginOption.margin[0]) ?? currentDanmakuSettings.marginTop,
            marginBottom: (danmakuPluginOption.margin && danmakuPluginOption.margin[1]) ?? currentDanmakuSettings.marginBottom,
          };

          // 保存到 localStorage 和 art.storage
          saveDanmakuSettings(currentSettings);
          artPlayerRef.current.storage.set('danmaku_settings', currentSettings);

          console.log('播放器销毁前保存弹幕设置:', currentSettings);
        }

        // 网页全屏时 Artplayer 会把 $player 挂到 document.body（FULLSCREEN_WEB_IN_BODY 默认开启），
        // 而 destroy 只清空 $container，残留的 $player 会以 z-index:9999 盖住新播放器，
        // 造成 WebKit（iOS/iPad）换集重建后黑屏只有声音。先退出网页全屏移回容器再销毁。
        restoreWebFullscreenOnReadyRef.current = !!artPlayerRef.current.fullscreenWeb;
        if (restoreWebFullscreenOnReadyRef.current) {
          try {
            artPlayerRef.current.fullscreenWeb = false;
          } catch (err) {
            console.warn('销毁前退出网页全屏失败:', err);
            restoreWebFullscreenOnReadyRef.current = false;
          }
        }

        // 销毁 HLS 实例
        if (artPlayerRef.current.video && artPlayerRef.current.video.hls) {
          artPlayerRef.current.video.hls.destroy();
        }

        // 销毁 ArtPlayer 实例
        artPlayerRef.current.destroy();
        artPlayerRef.current = null;

        // 清空 DOM 容器，确保没有残留元素
        if (artRef.current) {
          artRef.current.innerHTML = '';
        }

        console.log('播放器资源已清理');
      } catch (err) {
        console.warn('清理播放器资源时出错:', err);
        artPlayerRef.current = null;
        // 即使出错也要清空容器
        if (artRef.current) {
          artRef.current.innerHTML = '';
        }
      }
    }

    // 兜底清理：移除残留到 body 的网页全屏播放器元素，避免盖住新播放器（黑屏只有声音）。
    // 此时旧实例已销毁、新实例尚未创建，body 直接子级里的 .art-fullscreen-web 必为遗留元素。
    if (typeof document !== 'undefined') {
      document
        .querySelectorAll<HTMLDivElement>('body > .art-fullscreen-web')
        .forEach((el) => el.remove());
    }
  };

  // 初始化Anime4K超分
  const initAnime4K = async () => {
    if (!artPlayerRef.current?.video) return;

    let outputCanvas: HTMLCanvasElement | null = null; // 在外层声明，以便错误处理中清理

    try {
      if (anime4kRef.current) {
        anime4kRef.current.controller?.stop?.();
        anime4kRef.current = null;
        // 等待旧实例完全停止，避免双重渲染
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const video = artPlayerRef.current.video as HTMLVideoElement;

      // 等待视频元数据加载完成
      if (!video.videoWidth || !video.videoHeight) {
        console.warn('视频尺寸未就绪，等待loadedmetadata事件');
        await new Promise<void>((resolve) => {
          const handler = () => {
            video.removeEventListener('loadedmetadata', handler);
            resolve();
          };
          video.addEventListener('loadedmetadata', handler);
          // 如果已经加载过了，立即resolve
          if (video.videoWidth && video.videoHeight) {
            video.removeEventListener('loadedmetadata', handler);
            resolve();
          }
        });
      }

      // 再次检查视频尺寸
      if (!video.videoWidth || !video.videoHeight) {
        throw new Error('无法获取视频尺寸');
      }

      // 使用用户选择的超分倍数
      const scale = anime4kScaleRef.current;

      // 创建输出canvas（显示给用户的）
      outputCanvas = document.createElement('canvas');
      const container = artPlayerRef.current.template.$video.parentElement;

      outputCanvas.width = Math.floor(video.videoWidth * scale); // 确保是整数
      outputCanvas.height = Math.floor(video.videoHeight * scale);

      // 验证outputCanvas尺寸
      console.log('输出Canvas尺寸:', outputCanvas.width, 'x', outputCanvas.height);
      if (!outputCanvas.width || !outputCanvas.height ||
        !isFinite(outputCanvas.width) || !isFinite(outputCanvas.height)) {
        throw new Error(`outputCanvas尺寸无效: ${outputCanvas.width}x${outputCanvas.height}, scale: ${scale}`);
      }

      outputCanvas.style.position = 'absolute';
      outputCanvas.style.top = '0';
      outputCanvas.style.left = '0';
      outputCanvas.style.width = '100%';
      outputCanvas.style.height = '100%';
      outputCanvas.style.objectFit = 'contain';
      outputCanvas.style.cursor = 'pointer';
      outputCanvas.style.zIndex = '1';
      // 确保canvas背景透明，避免Firefox中的渲染问题
      outputCanvas.style.backgroundColor = 'transparent';

      outputCanvas.addEventListener('click', () => {
        if (artPlayerRef.current) {
          artPlayerRef.current.toggle();
        }
      });
      outputCanvas.addEventListener('dblclick', () => toggleFullscreen());

      // 隐藏原始video元素（使用opacity而不是display:none以保持视频解码）
      // Firefox在display:none时可能会停止视频解码，导致黑屏
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      video.style.position = 'absolute';
      video.style.zIndex = '-1';

      // 插入outputCanvas到容器
      container.insertBefore(outputCanvas, video);

      // 动态导入 anime4k-webgpu 及对应的模式
      const { ModeA, ModeB, ModeC, ModeAA, ModeBB, ModeCA } = await import('anime4k-webgpu');

      let ModeClass: any;
      const modeName = anime4kModeRef.current;

      switch (modeName) {
        case 'ModeA':
          ModeClass = ModeA;
          break;
        case 'ModeB':
          ModeClass = ModeB;
          break;
        case 'ModeC':
          ModeClass = ModeC;
          break;
        case 'ModeAA':
          ModeClass = ModeAA;
          break;
        case 'ModeBB':
          ModeClass = ModeBB;
          break;
        case 'ModeCA':
          ModeClass = ModeCA;
          break;
        default:
          ModeClass = ModeA;
      }

      // 使用自管理的 WebGPU 渲染器。内部自动处理各浏览器的帧源差异：
      // 直接从 <video> 拷贝（Chrome/Edge），或退回 createImageBitmap 中转（Firefox）。
      console.log('开始初始化Anime4K渲染器...');
      console.log('视频尺寸:', video.videoWidth, 'x', video.videoHeight);
      console.log('输出Canvas尺寸:', outputCanvas.width, 'x', outputCanvas.height);

      const controller = await createAnime4KRenderer({
        video,
        canvas: outputCanvas,
        scale,
        pipelineClass: ModeClass,
      });
      console.log('Anime4K渲染器初始化成功');

      anime4kRef.current = {
        controller,
        canvas: outputCanvas,
      };
      syncAnime4KCanvasFlip();

      console.log('Anime4K超分已启用，模式:', anime4kModeRef.current, '倍数:', scale);
      if (artPlayerRef.current) {
        artPlayerRef.current.notice.show = '畫質加強打開了';
      }
    } catch (err) {
      console.error('初始化Anime4K失败:', err);
      if (artPlayerRef.current) {
        artPlayerRef.current.notice.show = '畫質加強打不開，先用原本的畫面播';
      }

      // 移除outputCanvas（如果已创建）
      if (outputCanvas && outputCanvas.parentNode) {
        outputCanvas.parentNode.removeChild(outputCanvas);
      }

      // 恢复video显示
      if (artPlayerRef.current?.video) {
        artPlayerRef.current.video.style.opacity = '1';
        artPlayerRef.current.video.style.pointerEvents = 'auto';
        artPlayerRef.current.video.style.position = '';
        artPlayerRef.current.video.style.zIndex = '';
      }
    }
  };

  // 清理Anime4K
  const cleanupAnime4K = async () => {
    if (anime4kRef.current) {
      try {
        // 停止渲染循环并释放 WebGPU 资源
        anime4kRef.current.controller?.stop?.();

        // 移除canvas
        if (anime4kRef.current.canvas && anime4kRef.current.canvas.parentNode) {
          anime4kRef.current.canvas.parentNode.removeChild(anime4kRef.current.canvas);
        }

        anime4kRef.current = null;

        // 恢复原始video显示
        if (artPlayerRef.current?.video) {
          artPlayerRef.current.video.style.opacity = '1';
          artPlayerRef.current.video.style.pointerEvents = 'auto';
          artPlayerRef.current.video.style.position = '';
          artPlayerRef.current.video.style.zIndex = '';
        }

        console.log('Anime4K已清理');
      } catch (err) {
        console.warn('清理Anime4K时出错:', err);
      }
    }
  };

  // 切换Anime4K状态
  const toggleAnime4K = async (enabled: boolean) => {
    try {
      if (enabled) {
        await initAnime4K();
      } else {
        await cleanupAnime4K();
      }
      setAnime4kEnabled(enabled);
      localStorage.setItem('enable_anime4k', String(enabled));
    } catch (err) {
      console.error('切换超分状态失败:', err);
    }
  };

  // 更改Anime4K模式
  const changeAnime4KMode = async (mode: string) => {
    try {
      setAnime4kMode(mode);
      localStorage.setItem('anime4k_mode', mode);

      if (anime4kEnabledRef.current) {
        await cleanupAnime4K();
        await initAnime4K();
      }
    } catch (err) {
      console.error('更改超分模式失败:', err);
    }
  };

  // 更改Anime4K分辨率倍数
  const changeAnime4KScale = async (scale: number) => {
    try {
      setAnime4kScale(scale);
      localStorage.setItem('anime4k_scale', scale.toString());

      if (anime4kEnabledRef.current) {
        await cleanupAnime4K();
        await initAnime4K();
      }
    } catch (err) {
      console.error('更改超分倍数失败:', err);
    }
  };

  // 跳过片头片尾配置相关函数
  const handleSkipConfigChange = async (newConfig: {
    enable: boolean;
    intro_time: number;
    outro_time: number;
  }) => {
    if (!currentSourceRef.current || !currentIdRef.current) return;

    try {
      setSkipConfig(newConfig);
      if (!newConfig.enable && !newConfig.intro_time && !newConfig.outro_time) {
        await deleteSkipConfig(currentSourceRef.current, currentIdRef.current);
      } else {
        await saveSkipConfig(
          currentSourceRef.current,
          currentIdRef.current,
          newConfig
        );
      }
      console.log('跳过片头片尾配置已保存:', newConfig);
    } catch (err) {
      console.error('保存跳过片头片尾配置失败:', err);
      toast('跳過片頭片尾沒有存起來，下次打開要再設一次', { bad: true });
    }
  };

  // 线路选定就写记录，不等媒体开始播放；缓冲/解析失败也不会丢掉线路选择。
  const persistTVBoxPlaybackLine = async (selected: SearchResult, episodeIndex: number) => {
    const line = getActiveTVBoxBridgeLine(selected)?.name;
    if (
      !line ||
      keptSpotRef.current ||
      movingRef.current ||
      onTVRef.current
    ) {
      return;
    }
    try {
      const records = await getAllPlayRecords();
      const existing = records[generateStorageKey(selected.source, selected.id)];
      const sameEpisode = existing?.index === episodeIndex + 1;
      await savePlayRecord(selected.source, selected.id, {
        ...existing,
        title: selected.title || videoTitleRef.current,
        source_name: selected.source_name || '',
        year: selected.year || '',
        cover: selected.poster || '',
        index: episodeIndex + 1,
        total_episodes: selected.episodes.length,
        play_time: sameEpisode ? existing.play_time : 0,
        total_time: sameEpisode ? existing.total_time : 0,
        save_time: Date.now(),
        search_title: searchTitle,
        line,
        is_adult: isAdultType(selected.type_name) || existing?.is_adult,
      });
    } catch (error) {
      console.warn('[Play] 保存选定线路失败:', error);
    }
  };

  // 当集数索引变化时自动更新视频地址
  useEffect(() => {
    updateVideoUrl(detail, currentEpisodeIndex);
  }, [detail, currentEpisodeIndex]);

  // 进入页面时直接获取全部源信息
  useEffect(() => {
    /** 每個來源都問過之後搜到的；還沒問完或斷線是 null */
    let searched: SearchResult[] | null = null;
    /** 網址指定的是成人影片，這個帳號不能看 */
    let adultBlocked = false;
    let wantedType = searchType;

    const fetchSourceDetail = async (
      source: string,
      id: string,
      title: string,
      fileNameParam?: string
    ): Promise<SearchResult[]> => {
      try {
        let url = appendSpecialSourceParam(`/api/source-detail?source=${source}&id=${id}&title=${encodeURIComponent(title)}`);
        // 如果有fileName参数（小雅源），添加到URL
        if (fileNameParam) {
          url += `&fileName=${encodeURIComponent(fileNameParam)}`;
        }
        const detailResponse = await fetch(url);
        if (!detailResponse.ok) {
          const reason = await detailResponse.json().catch(() => null);
          adultBlocked = reason?.code === 'adult';
          throw new Error('获取视频详情失败');
        }
        const detailData = (await detailResponse.json()) as SearchResult;
        const sourcesWithCorrections = applyCorrectionsToSources([detailData]);
        if (!isTVBoxBridgeSource(detailData.source)) {
          setAvailableSources(sourcesWithCorrections);
        }
        return sourcesWithCorrections;
      } catch (err) {
        console.error('获取视频详情失败:', err);
        return [];
      } finally {
        setSourceSearchLoading(false);
      }
    };

    // 辅助函数：获取视频类型
    const getType = (item: SearchResult): 'movie' | 'tv' => {
      // 1. Emby 和 OpenList 源：使用 type_name（基于 TMDB，最可靠）
      if (item.source === 'emby' || item.source?.startsWith('emby_') || item.source === 'openlist') {
        return item.type_name === '电影' ? 'movie' : 'tv';
      }

      // 2. API 采集源：综合判断
      const typeName = item.type_name?.toLowerCase() || '';

      // 2.1 明确包含"电影"或"movie"或"片"的，判断为电影
      if (typeName.includes('电影') || typeName.includes('movie') ||
        typeName.endsWith('片') && !typeName.includes('动漫')) {
        return 'movie';
      }

      // 2.2 包含"剧"、"动漫"、"综艺"等关键词的，判断为剧集
      if (typeName.includes('剧') || typeName.includes('动漫') ||
        typeName.includes('综艺') || typeName.includes('anime')) {
        return 'tv';
      }

      // 2.3 检查 episodes_titles：如果包含"第X集"，判断为剧集
      if (item.episodes_titles && item.episodes_titles.length > 0) {
        const firstTitle = item.episodes_titles[0] || '';
        if (/第\d+集|第\d+话|EP?\d+/i.test(firstTitle)) {
          return 'tv';
        }
      }

      // 兩個檔是兩種配音，還是一部電影
      if (isDubSet(item.episodes_titles)) return 'movie';

      // 2.4 兜底：使用集数（最不可靠；懒详情源 episodes 为空，退回 vod_total）
      const episodeCount = item.episodes?.length || item.vod_total || 0;
      return episodeCount === 1 ? 'movie' : 'tv';
    };


    const buildFallbackRecommendations = (
      items: SearchResult[],
      /** 這部片別的名字，像其中一個就算像 */
      names: string[] = []
    ): PlayFallbackRecommendation[] => {
      const typedItems = searchType ? items.filter((item) => getType(item) === searchType) : items;
      const preliminaryMap = new Map<string, SearchResult[]>();

      typedItems.forEach((item) => {
        const preliminaryKey = `${titleKey(item.title) || item.title}-${getType(item)}`;
        const group = preliminaryMap.get(preliminaryKey) || [];
        group.push(item);
        preliminaryMap.set(preliminaryKey, group);
      });

      const finalRecommendations: PlayFallbackRecommendation[] = [];

      preliminaryMap.forEach((group, preliminaryKey) => {
        const withYear = new Map<string, SearchResult[]>();
        const withoutYear: SearchResult[] = [];

        group.forEach((item) => {
          if (item.year && item.year.trim() !== '' && item.year !== 'unknown' && /^\d{4}$/.test(item.year)) {
            const yearGroup = withYear.get(item.year) || [];
            yearGroup.push(item);
            withYear.set(item.year, yearGroup);
          } else {
            withoutYear.push(item);
          }
        });

        const emitGroup = (mergedGroup: SearchResult[], year?: string) => {
          const sourceNames = Array.from(new Set(mergedGroup.map((item) => item.source_name).filter(Boolean)));
          const doubanCountMap = new Map<number, number>();

          mergedGroup.forEach((item) => {
            if (item.douban_id && item.douban_id > 0) {
              doubanCountMap.set(item.douban_id, (doubanCountMap.get(item.douban_id) || 0) + 1);
            }
          });

          let doubanId: number | undefined;
          let doubanVotes = 0;
          doubanCountMap.forEach((votes, id) => {
            if (votes > doubanVotes) {
              doubanVotes = votes;
              doubanId = id;
            }
          });

          const representative = mergedGroup.slice().sort((a, b) => {
            const aPoster = a.poster ? 1 : 0;
            const bPoster = b.poster ? 1 : 0;
            if (bPoster !== aPoster) return bPoster - aPoster;
            return (b.weight ?? 0) - (a.weight ?? 0);
          })[0];

          finalRecommendations.push({
            key: `${preliminaryKey}-${year ?? 'unknown'}`,
            item: representative,
            year,
            type: getType(representative),
            fullest: mergedGroup.reduce((most, item) =>
              (item.episodes?.length ?? 0) > (most.episodes?.length ?? 0) ? item : most
            ),
            sourceNames,
            doubanId,
          });
        };

        if (withYear.size > 0) {
          withYear.forEach((yearGroup, year) => {
            emitGroup([...yearGroup, ...withoutYear], year);
          });
        } else if (withoutYear.length > 0) {
          emitGroup(withoutYear);
        }
      });

      const nearestFirst = (
        a: { near: boolean; score: number },
        b: { near: boolean; score: number }
      ) => Number(b.near) - Number(a.near) || b.score - a.score;
      return finalRecommendations
        .map((film) => {
          const found = {
            title: film.item.title,
            year: film.year,
            episodes: film.fullest.episodes?.length,
          };
          const [nearest] = [videoTitleRef.current, ...names]
            .map((title) =>
              closeness(found, { title, year: videoYearRef.current })
            )
            .sort(nearestFirst);
          return { ...film, ...nearest };
        })
        .sort(
          (a, b) =>
            nearestFirst(a, b) ||
            b.sourceNames.length - a.sourceNames.length ||
            (b.item.weight ?? 0) - (a.item.weight ?? 0)
        )
        .slice(0, 12);
    };

    const sourcesCacheKey = (query: string) =>
      searchCacheKey(query, isSpecialSourceContext() ? '_special' : '');

    const readSearchCache = (query: string): SearchCachePayload | null => {
      if (typeof window === 'undefined' || !query.trim()) {
        return null;
      }

      try {
        const cached = sessionStorage.getItem(sourcesCacheKey(query));
        if (!cached) return null;

        const parsed = JSON.parse(cached) as SearchCachePayload;
        if (
          (parsed?.status === 'complete' || parsed?.status === 'partial') &&
          Array.isArray(parsed.results)
        ) {
          return parsed;
        }
      } catch (error) {
        console.error('[Play] 读取缓存失败:', error);
      }
      return null;
    };

    const writeCompleteSearchCache = (query: string, results: SearchResult[]) => {
      if (typeof window === 'undefined' || !query.trim()) return;

      try {
        const payload: SearchCachePayload = {
          status: 'complete',
          results,
          query: query.trim(),
          updatedAt: Date.now(),
        };
        sessionStorage.setItem(sourcesCacheKey(query), JSON.stringify(payload));
      } catch (error) {
        console.error('[Play] 写入缓存失败:', error);
      }
    };

    // 片名、年份、片型都對得上的，後面再接其他配音版
    const filterSourcesForCurrentVideo = (items: SearchResult[]): SearchResult[] => {
      const wanted = { title: videoTitleRef.current, year: videoYearRef.current };
      const fits = items.filter(
        (result) =>
          // 沒寫哪一年的來源也留著
          (!videoYearRef.current ||
            !/^\d{4}$/.test(result.year ?? '') ||
            result.year === videoYearRef.current) &&
          (!wantedType || getType(result) === wantedType)
      );
      return Array.from(
        new Set([...sameTitles(fits, wanted), ...otherDubs(fits, wanted)])
      );
    };

    const searchSources = async (query: string): Promise<SearchResult[]> => {
      const response = await fetch(
        appendSpecialSourceParam(`/api/search?q=${encodeURIComponent(query.trim())}`)
      );
      if (!response.ok) {
        throw new Error('搜索失败');
      }
      const data = await response.json();
      const results = (data.results || []) as SearchResult[];
      writeCompleteSearchCache(query, results);
      return results;
    };

    /** 每個來源都問過、都沒有同名的：換別的譯名再找一次。dubs 是已經找到的其他配音版 */
    const searchOtherNames = async (
      first: SearchResult[],
      dubs: SearchResult[]
    ): Promise<SearchResult[]> => {
      setLoadingStage('renaming');
      const { same, found, names, more } = await searchAgain(
        {
          title: videoTitleRef.current,
          year: videoYearRef.current,
          first,
          fits: (item) => !wantedType || getType(item) === wantedType,
        },
        searchSources
      );
      setFallbackRecommendations(buildFallbackRecommendations(found, names));
      // 只有一個來源就沒得挑，剛好連不上就播不了：等其他的補齊再開始
      const sources = same.length === 1 ? await more : same;
      setSearchedSources(applyCorrectionsToSources([...sources, ...dubs]));
      if (sources.length) {
        setBackgroundSourcesLoading(true);
        more.then((all) => {
          setSearchedSources(applyCorrectionsToSources([...all, ...dubs]));
          setBackgroundSourcesLoading(false);
        });
      }
      return sources;
    };

    const fetchSourcesData = async (query: string): Promise<SearchResult[]> => {
      // 根据搜索词获取全部源信息
      setHasCompletedSearchRequest(false);
      setFallbackRecommendations([]);

      let fallbackCachedResults: SearchResult[] = [];

      try {
        setSourceSearchError(null);
        setSourceSearchLoading(true);
        const cachedPayload = readSearchCache(query);
        if (cachedPayload) {
          console.log(`[Play] 使用 sessionStorage ${cachedPayload.status === 'partial' ? '临时' : '完整'}缓存的搜索结果`);
          setFallbackRecommendations(buildFallbackRecommendations(cachedPayload.results));

          const cachedResults = filterSourcesForCurrentVideo(cachedPayload.results);
          fallbackCachedResults = cachedResults;
          setSearchedSources(applyCorrectionsToSources(cachedResults));

          // 沒有對得上的不算找過：多半是來源一時沒回應，按「重新整理」要真的重找
          if (cachedPayload.status === 'complete' && cachedResults.length > 0) {
            setHasCompletedSearchRequest(true);
            setSourceSearchLoading(false);
            return cachedResults;
          }
        }

        // 没有缓存或只有 partial 缓存时，重新请求完整搜索结果
        const allResults = await searchSources(query);
        searched = allResults;
        setHasCompletedSearchRequest(true);
        setFallbackRecommendations(buildFallbackRecommendations(allResults));

        const results = filterSourcesForCurrentVideo(allResults);
        setSearchedSources(applyCorrectionsToSources(results));
        return results;
      } catch (err) {
        setSourceSearchError(err instanceof Error ? err.message : '搜索失败');
        // 已经有源列表就保留它（重搜失败时也是）：静默失败，面板上给一行重试提示
        if (fallbackCachedResults.length > 0) {
          return fallbackCachedResults;
        }
        setAvailableSources((prev) => (prev.length > 0 ? prev : []));
        return [];
      } finally {
        setSourceSearchLoading(false);
      }
    };

    fetchSourcesDataRef.current = fetchSourcesData;

    const getCachedSourcesData = (query: string): SearchResult[] => {
      const cachedPayload = readSearchCache(query);
      if (!cachedPayload) {
        return [];
      }

      return applyCorrectionsToSources(
        filterSourcesForCurrentVideo(cachedPayload.results)
      );
    };

    // 等的時候自己點了一個，就不等剩下的試完
    const orPicked = async <T,>(tested: Promise<T>) => {
      const picked = new Promise<SearchResult>((resolve) => {
        pickSourceRef.current = resolve;
      });
      try {
        return await Promise.race([tested, picked]);
      } finally {
        pickSourceRef.current = null;
      }
    };

    /** 片名帶著「国语」去找，只找得到國語版 */
    const query = splitDub(searchTitle || videoTitle).title;
    const isSameDub = (item: SearchResult) =>
      !isOtherDub(item, videoTitleRef.current);

    const initAll = async () => {
      if (currentSource === 'directplay') {
        if (!currentId) {
          setError({
            title: '沒有收到影片網址',
            text: '回去把網址再貼一次就能播。',
          });
          setLoading(false);
          return;
        }

        setLoading(true);
        setLoadingStage('fetching');

        let directUrl = '';
        try {
          directUrl = base58Decode(currentId);
        } catch (decodeError) {
          console.error('直链地址解析失败:', decodeError);
          setError({
            title: '這個網址讀不出來',
            text: '可能沒有貼完整，回去再貼一次試試。',
          });
          setLoading(false);
          return;
        }

        const directDetail: SearchResult = {
          id: currentId,
          title: '貼網址播放',
          poster: '',
          episodes: [directUrl],
          episodes_titles: ['貼上的網址'],
          source: 'directplay',
          source_name: '貼網址播放',
          class: '',
          year: '',
          desc: '',
          type_name: '',
          douban_id: 0,
        };

        setNeedPrefer(false);
        setCurrentSource('directplay');
        setCurrentId(currentId);
        setVideoTitle('貼網址播放');
        setVideoYear('');
        setVideoCover('');
        setVideoDoubanId(0);
        setCorrectedDesc('');
        setDetail(directDetail);
        setSourceProxyMode(false);
        setAvailableSources([directDetail]);
        setCurrentEpisodeIndex(0);
        setSourceSearchError(null);
        setSourceSearchLoading(false);
        setBackgroundSourcesLoading(false);

        rewriteUrl((params) => {
          params.set('source', 'directplay');
          params.set('id', currentId);
          params.delete('prefer');
          params.delete('fileName');
        });

        attachTV(
          await findCastTV(generateStorageKey('directplay', currentId)),
          directDetail
        );
        setLoadingStage('ready');
        setTimeout(() => {
          setLoading(false);
        }, 500);
        return;
      }

      if (!currentSource && !currentId && !videoTitle && !searchTitle) {
        setError({
          title: '還沒選要看哪一部',
          text: '從首頁或搜尋挑一部片，就會到這裡播。',
        });
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadingStage(currentSource && currentId ? 'fetching' : 'searching');

      // 如果已经有了source和id，优先通过单个详情接口快速获取
      let detailData: SearchResult | null = null;
      let sourcesInfo: SearchResult[] = [];

      if (currentSource && currentId) {
        const cachedSources = getCachedSourcesData(query);
        const cachedTarget = cachedSources.find(
          (source) => source.source === currentSource && source.id === currentId
        );

        if (cachedTarget?.episodes?.length) {
          detailData = cachedTarget;
          sourcesInfo = cachedSources;
          setSearchedSources(cachedSources);
          setSourceSearchLoading(false);
        } else {
          // 先快速获取当前源的详情
          try {
            // currentSource 已经是完整格式（如 'emby_wumei'）
            // 如果是小雅源且有fileName参数，传递给API
            const currentSourceDetail = await fetchSourceDetail(
              currentSource,
              currentId,
              searchTitle || videoTitle,
              currentSource === 'xiaoya' ? fileName : undefined
            );
            if (currentSourceDetail.length > 0) {
              detailData = currentSourceDetail[0];
              sourcesInfo = currentSourceDetail;
              // 看過的紀錄有兩個檔就當影集；其實是兩種配音的話，要找的是電影
              if (isDubSet(detailData.episodes_titles)) wantedType = 'movie';
            }
          } catch (err) {
            console.error('获取当前源详情失败:', err);
          }
        }

        // 异步获取其他源信息，不阻塞播放
        setBackgroundSourcesLoading(true);
        fetchSourcesData(query).then((sources) => {
          // 合并当前源和搜索到的其他源。
          // 注意：命中缓存时 sourcesInfo 已经是完整源列表，直接拼接会和搜索结果重复，
          // 必须按 source+id 去重（当前源的详情保留在前，信息更全）。
          const mergedSources = new Map<string, SearchResult>();
          [...sourcesInfo, ...sources].forEach((source) => {
            const key = `${source.source}-${source.id}`;
            if (!mergedSources.has(key)) {
              mergedSources.set(key, source);
            }
          });
          setSearchedSources(
            applyCorrectionsToSources(Array.from(mergedSources.values()))
          );
          setBackgroundSourcesLoading(false);
        }).catch((err) => {
          console.error('异步获取其他源失败:', err);
          setBackgroundSourcesLoading(false);
        });
      } else {
        // 没有source和id，正常搜索流程
        sourcesInfo = await fetchSourcesData(query);
        // 斷線的不算問過
        if (!sourcesInfo.some(isSameDub) && searched) {
          const dubs = sourcesInfo;
          const more = await orPicked(searchOtherNames(searched, dubs));
          sourcesInfo = Array.isArray(more) ? [...more, ...dubs] : [more];
        }
      }

      if (!detailData && sourcesInfo.length === 0) {
        // 有指定來源時，其他來源還在背景找，不能說整部片都沒有
        let problem: typeof error = currentSource && currentId ? 'source' : 'none';
        if (adultBlocked) problem = adultBlockedNotice();
        setError(problem);
        setLoading(false);
        return;
      }

      // 其他配音版列出來給人選，不自動播；真的沒有別的才播
      if ((!detailData || needPreferRef.current) && sourcesInfo.some(isSameDub)) {
        sourcesInfo = sourcesInfo.filter(isSameDub);
      }
      if (!detailData) {
        detailData = sourcesInfo[0];
      }
      // 指定源和id且无需优选
      if (currentSource && currentId && !needPreferRef.current) {
        const target = sourcesInfo.find(
          (source) => source.source === currentSource && source.id === currentId
        );
        if (target) {
          detailData = target;

          // 这类源统一通过详情接口补全播放数据
          if (isLazyDetailSource(detailData.source) && (!detailData.episodes || detailData.episodes.length === 0)) {
            console.log('[Play] Fetching lazy detail for selected source...');
            // currentSource 已经是完整格式
            const detailSources = await fetchSourceDetail(currentSource, currentId, searchTitle || videoTitle);
            if (detailSources.length > 0) {
              detailData = detailSources[0];
            }
          }
        } else {
          setError('source');
          setLoading(false);
          return;
        }
      }

      // 未指定源和 id 或需要优选，且开启优选开关
      if (
        (!currentSource || !currentId || needPreferRef.current) &&
        optimizationEnabled
      ) {
        setLoadingStage('preferring');

        // 过滤掉 openlist、所有 emby 源和 xiaoya 源，它们不参与测速
        const sourcesToTest = sourcesInfo.filter(s => {
          // 检查是否为 openlist
          if (s.source === 'openlist') return false;

          // 检查是否为 emby 源（包括 emby 和 emby_xxx 格式）
          if (s.source === 'emby' || s.source.startsWith('emby_')) return false;

          // 检查是否为 xiaoya 源
          if (s.source === 'xiaoya') return false;

          // 脚本源详情懒加载，不参与测速
          if (s.source.startsWith('script:')) return false;

          return true;
        });

        const excludedSources = sourcesInfo.filter(s =>
          s.source === 'openlist' ||
          s.source === 'emby' ||
          s.source.startsWith('emby_') ||
          s.source === 'xiaoya' ||
          s.source.startsWith('script:')
        );

        if (sourcesToTest.length > 0) {
          detailData = await orPicked(preferBestSource(sourcesToTest));
        } else if (excludedSources.length > 0) {
          // 如果只有懒加载详情的源，直接使用第一个
          detailData = excludedSources[0];
        } else {
          detailData = sourcesInfo[0];
        }
      }

      console.log(detailData.source, detailData.id);

      // 这类源统一通过详情接口补全播放数据
      if (
        (isLazyDetailSource(detailData.source) && !detailData.episodes?.length) ||
        (isTVBoxBridgeSource(detailData.source) &&
          getTVBoxBridgeLines(detailData).length === 0)
      ) {
        console.log('[Play] Fetching lazy detail after source selection...');
        const detailSources = await fetchSourceDetail(detailData.source, detailData.id, detailData.title || videoTitleRef.current);
        if (detailSources.length > 0) {
          detailData = detailSources[0];
        }
      }

      // 先恢复线路再发布详情；URL、播放地址、选集和卡片都使用同一份结果。
      const requestedLine =
        detailData.source === currentSource && detailData.id === currentId
          ? initialLoadParams.line
          : null;
      const selectedSource = detailData.source;
      const selectedId = detailData.id;
      detailData = await restoreTVBoxBridgePlaybackLine(
        detailData,
        requestedLine,
        async () => {
          try {
            const records = await getAllPlayRecords();
            return records[generateStorageKey(selectedSource, selectedId)]
              ?.line;
          } catch (err) {
            console.warn('[Play] 读取线路记录失败:', err);
            return undefined;
          }
        }
      );

      // 先恢复记录作为测速失败时的回退，再优选当前源全部线路，避免记录覆盖优选结果。
      const preferCurrentLines =
        shouldPreferCurrentTVBoxLines &&
        detailData.source === initialLoadParams.source &&
        detailData.id === initialLoadParams.id &&
        getTVBoxBridgeLines(detailData).length > 0;
      if (isTVBoxBridgeSource(detailData.source)) {
        printLinePreferenceLog('入口判断', {
          source: detailData.source,
          id: detailData.id,
          优选开关: optimizationEnabled,
          策略: preferStrategy,
          入口指定线路: initialLoadParams.line,
          入口多源优选: initialLoadParams.prefer === 'true',
          恢复的线路: detailData.activeLine,
          可用线路: getTVBoxBridgeLines(detailData).map((line) => line.name),
          执行当前源线路优选: preferCurrentLines,
        });
      }
      if (preferCurrentLines) {
        setLoadingStage('preferring');
        detailData = await orPicked(
          preferBestSource([detailData], 'current-source-lines')
        );
      }

      setNeedPrefer(false);
      // 直接使用 detailData.source（已经是完整格式）
      setCurrentSource(detailData.source);
      setCurrentId(detailData.id);

      // 如果是小雅源，检查并应用纠错信息
      if (detailData.source === 'xiaoya') {
        const correction = getXiaoyaCorrection(detailData.source, detailData.id);
        if (correction) {
          console.log('发现小雅源纠错信息，正在应用...', correction);
          detailData = applyCorrection(detailData, correction);
          // 同时设置纠错后的描述
          if (correction.overview) {
            setCorrectedDesc(correction.overview);
          }
        }
      }

      // 網址指定了第幾集（首頁新集數、搜尋、下載頁、觀影室都會帶）：照指定的播，
      // 用完就從網址拿掉，之後重新整理才會回到真正看到的那一集
      const entryEpisode = pickedFileRef.current
        ? 0
        : Number(searchParams.get('ep') || searchParams.get('episode'));
      pickedFileRef.current = false;
      if (entryEpisode >= 1 && entryEpisode <= detailData.episodes.length) {
        detailData = {
          ...detailData,
          initialEpisodeIndex: Math.floor(entryEpisode) - 1,
        };
      } else if (entryEpisode > detailData.episodes.length) {
        toast(
          `這個來源只有 ${detailData.episodes.length} 集，還沒有第 ${entryEpisode} 集`
        );
      }

      // 更新所有相关状态（在应用纠错信息之后）
      setVideoYear(detailData.year);
      setVideoTitle(detailData.title || videoTitleRef.current);
      setVideoCover(detailData.poster);
      setVideoDoubanId(detailData.douban_id || 0);

      detailRef.current = detailData;
      setDetail(detailData);
      setSourceProxyMode(detailData.proxyMode || false); // 从 detail 数据中读取代理模式
      if (currentEpisodeIndex >= detailData.episodes.length) {
        setCurrentEpisodeIndex(0);
      }

      // 搜索可能先完成或后完成，均保留恢复后的当前播放卡。
      if (getTVBoxBridgeLines(detailData).length > 0) {
        const selectedDetail = detailData;
        sourcesInfo = mergeTVBoxBridgePlaybackSources(
          sourcesInfo,
          selectedDetail
        );
        setAvailableSources((prev) =>
          mergeTVBoxBridgePlaybackSources(prev, selectedDetail)
        );
      }

      // 规范URL参数
      const { source, id, year, title, activeLine, metadataSource } =
        detailData;
      rewriteUrl((params) => {
        params.set('source', source);
        params.set('id', id);
        params.set('year', year);
        params.set('title', title);
        // 线路参数与当前生效线路保持一致
        if (activeLine) params.set('line', activeLine);
        else params.delete('line');
        params.delete('prefer');
        params.delete('ep');
        params.delete('episode');
        params.delete('kept');
        // 只有当元数据不是从文件获取时，才删除fileName参数
        if (metadataSource !== 'file') params.delete('fileName');
      });

      setLoadingStage('ready');

      // 加载播放记录
      let attached = false;
      try {
        const detailEpisodeProgressContentKey = buildEpisodeProgressContentKey({
          doubanId: detailData.douban_id,
          tmdbId: detailData.tmdb_id,
          title: initialEpisodeProgressTitle,
          year: initialEpisodeProgressYear,
          searchType,
        });
        const key = generateStorageKey(detailData.source, detailData.id);
        const [allRecords, playing] = await Promise.all([
          getLatestPlayRecords(),
          findCastTV(key),
        ]);
        const keptKey = searchParams.get('kept') ?? '';
        const keptFrom = allRecords[keptKey] && splitKey(keptKey);
        const record = allRecords[keptKey] ?? allRecords[key];

        // 确定初始集数索引
        let initialIndex = 0;

        const onTVIndex = attachTV(playing, detailData);
        attached = onTVIndex !== null;
        if (onTVIndex !== null) {
          initialIndex = onTVIndex;
        } else if (record) {
          // 有播放记录
          movingRef.current = keptFrom && [keptFrom.source, keptFrom.id];
          const recordIndex = record.index - 1;
          const { length } = detailData.episodes;
          // 看完一種配音，下次不接另一種
          const spot = resumeSpot(
            record,
            isDubSet(detailData.episodes_titles) ? record.index : length
          );
          const recordTime = spot.at;

          // 如果有initialEpisodeIndex（用户从文件点击进入）
          if (detailData.initialEpisodeIndex !== undefined) {
            // 如果播放记录的集数和点击的文件集数一致，则使用播放记录的时间
            if (recordIndex === detailData.initialEpisodeIndex) {
              initialIndex = recordIndex;
              resumeTimeRef.current = recordTime;
              console.log('[Play] 播放记录集数与点击文件一致，恢复播放进度:', recordTime);
            } else {
              // 否则使用点击的文件集数，从头开始播放
              initialIndex = detailData.initialEpisodeIndex;
              const localEpisodeTime = loadLocalEpisodeProgress(
                detailEpisodeProgressContentKey,
                initialIndex
              );
              resumeTimeRef.current = localEpisodeTime;
              console.log('[Play] 使用点击的文件集数:', initialIndex);
            }
          } else {
            // 没有initialEpisodeIndex，使用播放记录
            if (spot.index > recordIndex) {
              // 看完了接下一集：你藏起來的預告、花絮跳過，和自動下一集一樣
              episodeFilterConfigRef.current ??= await getEpisodeFilterConfig();
              const titles = detailData.episodes_titles ?? [];
              while (titles[spot.index] && isEpisodeFilteredByTitle(titles[spot.index])) {
                spot.index += 1;
              }
              if (spot.index >= length) spot.index = recordIndex;
            }
            const land = landOn(length, spot);
            initialIndex = land.index;
            resumeTimeRef.current = land.startTime;
            if (land.kept) movingRef.current = null;
            keepSpot(
              land.kept && {
                ...land.kept,
                from: keptFrom && [keptFrom.source, keptFrom.id],
              }
            );
            if (land.kept) {
              toast(`${fewerText(length, land.index)}。原本看到的第 ${spot.index + 1} 集還記著`);
            }
            console.log('[Play] 使用播放记录集数:', initialIndex);
          }
        } else {
          // 没有播放记录：点击的文件集数，或默认从第0集开始
          initialIndex = detailData.initialEpisodeIndex ?? 0;
          // 單集進度認的是搜尋時打的字，搜同一個字找到的別部片也會中；這部片看過才用
          const saved = Object.entries(allRecords).map(([key, item]) => ({ ...item, key }));
          resumeTimeRef.current = findSaved(saved, { title: detailData.title, year: detailData.year })
            ? loadLocalEpisodeProgress(detailEpisodeProgressContentKey, initialIndex)
            : null;
          console.log('[Play] 没有播放记录，使用集数:', initialIndex);
        }

        // 更新当前选集索引
        if (initialIndex < detailData.episodes.length && initialIndex >= 0) {
          setCurrentEpisodeIndex(initialIndex);
          currentEpisodeIndexRef.current = initialIndex;
        }
      } catch (err) {
        console.error('读取播放记录失败:', err);
      }

      if (!attached) {
        await persistTVBoxPlaybackLine(detailData, currentEpisodeIndexRef.current);
      }
      if (isTVBoxBridgeSource(detailData.source)) {
        printLinePreferenceLog('播放线路已应用', {
          source: detailData.source,
          id: detailData.id,
          线路: detailData.activeLine,
          集数: currentEpisodeIndexRef.current + 1,
        });
      }

      // 短暂延迟让用户看到完成状态
      setTimeout(() => {
        setLoading(false);
      }, 1000);
    };

    initAll();
  }, []);

  // 跳过片头片尾配置处理
  useEffect(() => {
    // 仅在初次挂载时检查跳过片头片尾配置
    const initSkipConfig = async () => {
      if (!currentSource || !currentId) return;

      try {
        const config = await getSkipConfig(currentSource, currentId);
        if (config) {
          setSkipConfig(config);
        }
      } catch (err) {
        console.error('读取跳过片头片尾配置失败:', err);
      }
    };

    initSkipConfig();
  }, []);

  // 监听 URL 参数变化，处理换源和换视频（用于房员跟随房主操作）
  useEffect(() => {
    // 初始化负责发布优选结果并回填 URL，完成前不把旧 URL 当作换源请求。
    if (loading) return;

    const urlSource = normalizeNetdiskSource(searchParams.get('source'));
    const urlId = searchParams.get('id');
    // 自己剛換了來源、改了網址，searchParams 晚一步才更新：這不是別人要換，更新了會再進來
    const address = new URLSearchParams(window.location.search);
    if (
      address.get('source') !== searchParams.get('source') ||
      address.get('id') !== urlId
    ) {
      return;
    }

    // 只在URL参数存在且与当前状态不同时才处理
    if (urlSource && urlId && (urlSource !== currentSource || urlId !== currentId)) {
      // 检查新的source和id是否在可用源列表中
      // 如果 availableSources 还是空的，说明数据还在加载中，不做处理
      if (availableSources.length === 0) {
        return;
      }

      const targetSource = availableSources.find(
        (source) => source.source === urlSource && source.id === urlId
      );

      if (targetSource) {
        // 记录当前播放进度
        const currentPlayTime = artPlayerRef.current?.currentTime || 0;

        // 获取URL中的episode参数
        const episodeParam = searchParams.get('episode');
        const targetEpisode = episodeParam ? parseInt(episodeParam, 10) - 1 : 0;

        // 更新视频源信息（urlSource 已经是完整格式）
        setCurrentSource(urlSource);
        setCurrentId(urlId);
        setVideoTitle(targetSource.title);
        setVideoYear(targetSource.year);
        setVideoCover(targetSource.poster);
        setVideoDoubanId(targetSource.douban_id || 0);
        setDetail(targetSource);
        setSourceProxyMode(targetSource.proxyMode || false); // 从 detail 数据中读取代理模式

        // 更新集数
        if (targetEpisode >= 0 && targetEpisode < targetSource.episodes.length) {
          setCurrentEpisodeIndex(targetEpisode);

          // 如果是同一集,保存播放进度以便恢复
          if (targetEpisode === currentEpisodeIndex && currentPlayTime > 1) {
            resumeTimeRef.current = currentPlayTime;
          } else {
            resumeTimeRef.current = null;
          }
        }
      } else {
        // 如果新源不在可用列表中,强制刷新页面重新加载
        window.location.reload();
      }
    }
  }, [searchParams, currentSource, currentId, availableSources, currentEpisodeIndex, loading]);

  // 监听 detail 和 currentEpisodeIndex 变化，自动获取视频信息
  useEffect(() => {
    if (detail && detail.episodes && detail.episodes.length > 0) {
      fetchCurrentSourceVideoInfo();
    }
  }, [detail, currentEpisodeIndex]);

  // 监听 detail 和 currentEpisodeIndex 变化，动态更新字幕
  useEffect(() => {
    if (!artPlayerRef.current || !detail) return;

    revokeCustomSubtitle();
    const currentSubtitles = (detail.subtitles?.[currentEpisodeIndex] || []) as SourceSubtitleItem[];

    // 如果有字幕，更新播放器字幕
    if (currentSubtitles.length > 0) {
      setSubtitleLabel(currentSubtitles[0].label);
      void switchSourceSubtitle(currentSubtitles[0]).catch((error) => {
        console.warn('[Subtitle] 源字幕加载失败:', error);
        artPlayerRef.current.subtitle.show = false;
        setSubtitleLabel(SUBTITLE_OFF);
      });
    } else {
      artPlayerRef.current.subtitle.show = false;
      setSubtitleLabel(SUBTITLE_OFF);
    }
  }, [detail, currentEpisodeIndex]);

  /**
   * 記住或忘掉「先播別集之前看到哪裡」。那段時間不存紀錄，所以也寫進網址：
   * 重新整理（手機切出去再回來也會）才找得回原本那一筆。還沒搬的紀錄（movingRef）也一樣。
   */
  const keepSpot = (kept: KeptSpot | null) => {
    keptSpotRef.current = kept;
    const from = kept ? kept.from : movingRef.current;
    rewriteUrl((params) => {
      if (from) params.set('kept', generateStorageKey(...from));
      else params.delete('kept');
    });
  };

  /** 看到哪裡；影片還沒讀到的話，就是等一下要從哪裡接 */
  const currentSpot = (): Spot => {
    const at = artPlayerRef.current?.currentTime || 0;
    return {
      index: currentEpisodeIndexRef.current,
      at: at > 1 ? at : resumeTimeRef.current ?? 0,
    };
  };

  const getSourceSwitchResumeTime = async (
    episodeIndex: number,
    currentPlayTime: number,
    recordKey: string
  ): Promise<number | null> => {
    if (currentPlayTime > 1) {
      return currentPlayTime;
    }

    try {
      const allRecords = await getAllPlayRecords();
      const currentRecord = allRecords[recordKey];

      if (
        currentRecord &&
        currentRecord.index - 1 === episodeIndex &&
        currentRecord.play_time > 1
      ) {
        return currentRecord.play_time;
      }
    } catch (error) {
      console.warn('[Play] Failed to read source-switch play record:', error);
    }

    return loadLocalEpisodeProgress(
      episodeProgressContentKey,
      episodeIndex
    );
  };

  /** 還在挑來源時點了其中一個：交給 initAll 接著開始播 */
  const pickWhileWaiting = (
    source: string,
    id: string,
    line?: string,
    file?: number
  ) => {
    const picked = availableSources.find(
      (item) => item.source === source && item.id === id
    );
    if (!pickSourceRef.current || !picked) return false;
    const lineInfo = getTVBoxBridgeLines(picked).find(
      (item) => item.name === line
    );
    pickedFileRef.current = file !== undefined;
    pickSourceRef.current(
      lineInfo
        ? {
            ...picked,
            activeLine: lineInfo.name,
            episodes: lineInfo.episodes,
            episodes_titles: lineInfo.episodes_titles,
          }
        : { ...picked, initialEpisodeIndex: file ?? picked.initialEpisodeIndex }
    );
    return true;
  };

  // 处理换源
  const handleSourceChange = async (
    newSource: string,
    newId: string,
    newTitle: string,
    newLine?: string,
    /** 播第幾個檔（0 起算）；沒寫就是同一集 */
    newFile?: number
  ) => {
    const mine = (switchRef.current += 1);
    try {
      // 标记正在换源，防止 title 变化触发页面刷新
      isSourceChangingRef.current = true;

      // 显示换源加载状态
      setVideoLoadingStage('sourceChanging');
      setIsVideoLoading(true);
      setError(null);
      setVideoError(null);
      videoErrorRetryRef.current = null;
      setCorsFailedUrl(null);
      proxyAttemptedRef.current = false;

      let newDetail: SearchResult | undefined = availableSources.find(
        (source) => source.source === newSource && source.id === newId
      );
      if (!newDetail) {
        throw new Error('未找到匹配结果');
      }

      // 这类源统一通过详情接口补全播放数据
      if (
        (isLazyDetailSource(newDetail.source) && !newDetail.episodes?.length) ||
        (isTVBoxBridgeSource(newDetail.source) &&
          getTVBoxBridgeLines(newDetail).length === 0)
      ) {
        try {
          const detailResponse = await fetch(appendSpecialSourceParam(`/api/source-detail?source=${newSource}&id=${newId}&title=${encodeURIComponent(newTitle)}`));
          if (detailResponse.ok) {
            const detailData = await detailResponse.json();
            if (!detailData) {
              throw new Error('获取的详情数据为空');
            }
            newDetail = detailData;
          } else {
            throw new Error('获取视频详情失败');
          }
        } catch (err) {
          console.error('获取视频详情失败:', err);
          throw new Error('获取视频详情失败，请重试');
        }
      }
      if (mine !== switchRef.current) return;

      // 再次确认 newDetail 不为空（类型守卫）
      if (!newDetail) {
        throw new Error('视频详情数据无效');
      }

      // 指定了线路：把该线路的剧集换到生效位置（播放地址里已带 flag）
      if (newLine) {
        const lineInfo = getTVBoxBridgeLines(newDetail).find(
          (item) => item.name === newLine
        );
        if (isTVBoxBridgeSource(newDetail.source) && !lineInfo) {
          throw new Error('未找到所选线路，请重试');
        }
        if (lineInfo) {
          newDetail = {
            ...newDetail,
            activeLine: lineInfo.name,
            episodes: lineInfo.episodes,
            episodes_titles: lineInfo.episodes_titles,
          };
        }
      }

      if (!Array.isArray(newDetail.episodes) || newDetail.episodes.length === 0) {
        throw new Error('该播放源没有可播放的剧集');
      }

      const newEpisodeProgressContentKey = buildEpisodeProgressContentKey({
        doubanId: newDetail.douban_id,
        tmdbId: newDetail.tmdb_id,
        title: initialEpisodeProgressTitle,
        year: initialEpisodeProgressYear,
        searchType,
      });

      // 记录当前播放进度（仅在同一集数切换时恢复）。等資料時電視可能自己接到下一集了，現在才看
      const kept = keptSpotRef.current;
      const now = kept ?? currentSpot();

      // 尝试跳转到当前正在播放的集数；集數不夠就先播別集，原本看到哪裡不能蓋掉
      const spot = {
        ...now,
        index:
          newFile ??
          sameFile(
            newDetail.episodes.length,
            now.index,
            detail?.episodes_titles
          ),
      };
      const land = landOn(newDetail.episodes.length, spot);
      const targetIndex = land.index;
      // 電視在播的話，紀錄是電視寫的那一筆
      const onTVKey = onTVRef.current?.now?.key;
      const watching = onTVKey
        ? splitKey(onTVKey)
        : { source: currentSourceRef.current, id: currentIdRef.current };
      const [previousSource, previousId] = kept?.from ??
        movingRef.current ?? [watching.source, watching.id];
      // 接手別人投的：自己原本那一筆不是電視在寫的，留著不搬
      const othersCast =
        kept?.from === null || Boolean(onTVRef.current?.now?.by);

      // 如果新源的集数跟旧源的集数不一致，清除当前剧集的所有弹幕缓存
      const oldEpisodeCount = detail?.episodes?.length || 0;
      const newEpisodeCount = newDetail.episodes?.length || 0;
      if (oldEpisodeCount > 0 && newEpisodeCount > 0 && oldEpisodeCount !== newEpisodeCount) {
        const titleForCache = detail?.title || videoTitle;
        console.log(`换源集数不一致 (${oldEpisodeCount} -> ${newEpisodeCount})，清除弹幕缓存: ${titleForCache}`);
        clearDanmakuCacheByTitle(titleForCache).catch((err) => {
          console.error('清除弹幕缓存失败:', err);
        });
      }

      const resumeTime = land.kept
        ? loadLocalEpisodeProgress(newEpisodeProgressContentKey, targetIndex)
        : await getSourceSwitchResumeTime(
            targetIndex,
            spot.at,
            generateStorageKey(previousSource, previousId)
          );
      if (mine !== switchRef.current) return;

      // 片頭片尾先抄一份過去，原本那份跟著紀錄一起搬（moveSaved）
      saveSkipConfig(newSource, newId, skipConfigRef.current).catch((err) =>
        console.error('保存跳过片头片尾配置失败:', err)
      );
      resumeTimeRef.current = resumeTime;
      movingRef.current =
        land.kept ||
        othersCast ||
        tvFollowsRef.current ||
        (previousSource === newSource && previousId === newId)
          ? null
          : [previousSource, previousId];
      keepSpot(
        land.kept && {
          ...land.kept,
          from: othersCast ? null : [previousSource, previousId],
        }
      );

      // 更新URL参数（不刷新页面）
      const { year, title, activeLine } = newDetail;
      rewriteUrl((params) => {
        params.set('source', newSource);
        params.set('id', newId);
        params.set('year', year);
        params.set('title', title || newTitle);
        // 线路跟着源走：tvbox 带当前线路，其它源清掉
        if (activeLine) params.set('line', activeLine);
        else params.delete('line');
      });

      // 如果是小雅源，检查并应用纠错信息
      let finalTitle = newDetail.title || newTitle;
      let finalCover = newDetail.poster;
      let finalDesc = '';

      if (newDetail.source === 'xiaoya') {
        const correction = getXiaoyaCorrection(newDetail.source, newDetail.id);
        if (correction) {
          console.log('换源到小雅源，发现纠错信息，正在应用...', correction);
          if (correction.title) {
            finalTitle = correction.title;
          }
          if (correction.posterPath) {
            finalCover = processImageUrl(getTMDBImageUrl(correction.posterPath));
          }
          if (correction.overview) {
            finalDesc = correction.overview;
          }
          // 应用纠错信息到 newDetail
          newDetail = applyCorrection(newDetail, correction);
        }
      }

      setVideoTitle(finalTitle);
      setVideoYear(newDetail.year);
      setVideoCover(finalCover);
      setCorrectedDesc(finalDesc);
      setVideoDoubanId(newDetail.douban_id || 0);

      if (!land.kept && resumeTime && resumeTime > 1) {
        // 換回原本那一集時，播放器裡還是別集，長度不能拿來用
        const currentDuration = kept
          ? 0
          : artPlayerRef.current?.duration ||
            onTVRef.current?.now?.duration ||
            0;
        saveLocalEpisodeProgress(
          newEpisodeProgressContentKey,
          targetIndex,
          resumeTime,
          currentDuration
        );

        // 換到電視上的，等電視真的換過去再搬；在這裡播的，播出來第一次存進度時搬
        castMoveRef.current = null;
        if (tvFollowsRef.current) {
          const migratedRecord = {
            title: finalTitle,
            source_name: newDetail.source_name || '',
            year: newDetail.year || '',
            cover: finalCover || '',
            index: targetIndex + 1,
            total_episodes: newDetail.episodes?.length || 1,
            play_time: Math.floor(resumeTime),
            total_time: Math.floor(currentDuration),
            save_time: Date.now(),
            search_title: searchTitle,
            // 换到 tvbox 的某条线路时一起记下来（同集换源时原记录才会迁移）
            line: newDetail.activeLine || undefined,
            is_adult: isAdultType(newDetail.type_name) || undefined,
          };

          const move = () =>
            othersCast
              ? savePlayRecord(newSource, newId, migratedRecord)
              : moveSaved(
                  [previousSource, previousId],
                  newSource,
                  newId,
                  migratedRecord
                );
          castMoveRef.current = {
            spot: spotOf(newDetail, targetIndex),
            from: othersCast ? null : [previousSource, previousId],
            move,
          };
        }
      }

      // newSource 已经是完整格式
      setCurrentSource(newSource);
      setCurrentId(newId);
      setDetail(newDetail);
      setSourceProxyMode(newDetail.proxyMode || false); // 从 detail 数据中读取代理模式
      setCurrentEpisodeIndex(targetIndex);

      // 同步卡片上的选中线路，让卡内线路选择器与刚换到的源一致
      setAvailableSources((prev) =>
        prev.map((item) =>
          item.source === newSource && item.id === newId
            ? {
                ...item,
                lines: newDetail?.lines ?? item.lines,
                activeLine: newDetail?.activeLine ?? item.activeLine,
                episodes: newDetail?.episodes ?? item.episodes,
                episodes_titles:
                  newDetail?.episodes_titles ?? item.episodes_titles,
              }
            : item
        )
      );
      // 真的播得出來才說換好了（video:canplay）
      switchedToastRef.current = `已換成${spaced(
        newDetail.source_name || newSource
      )}${
        land.kept ? `，${fewerText(newDetail.episodes.length, targetIndex)}` : ''
      }${
        resumeTime && resumeTime > 1 ? `，從 ${clock(resumeTime)} 接著播` : ''
      }`;
      await persistTVBoxPlaybackLine(newDetail, targetIndex);
    } catch (err) {
      // 换源失败只影响播放器；保留详情、URL 和换源面板，并重试失败的目标源。
      console.error('换源失败:', err);
      failedSourcesRef.current.add(buildSourceTestKey(newSource, newId));
      if (mine !== switchRef.current) return;
      isSourceChangingRef.current = false;
      videoErrorRetryRef.current = () =>
        handleSourceChange(newSource, newId, newTitle, newLine, newFile);
      setIsVideoLoading(false);
      setVideoError('拿不到這個來源的影片。');
    }
  };

  /**
   * 卡内切换线路（tvbox 一源一卡 + 卡内线路选择器）。
   *
   * 线路只是同一部剧的不同播放地址，因此不重置播放进度、不迁移播放记录，
   * 只把该线路的剧集换到生效位置；集号按序号保持，线路集数不够时落到最后一集。
   */
  const handleLineChange = async (
    source: string,
    id: string,
    line: string
  ) => {
    if (!isTVBoxBridgeSource(source)) return;

    const mine = (switchRef.current += 1);
    videoErrorRetryRef.current = null;
    setVideoError(null);
    setVideoLoadingStage('sourceChanging');
    setIsVideoLoading(true);

    try {
      let target = availableSources.find(
        (item) => item.source === source && item.id === id
      );

      // 搜索结果里 tvbox 源没有线路，先补详情
      if (!target || getTVBoxBridgeLines(target).length === 0) {
        try {
          const response = await fetch(
            appendSpecialSourceParam(
              `/api/source-detail?source=${encodeURIComponent(
                source
              )}&id=${encodeURIComponent(id)}&title=${encodeURIComponent(
                detailRef.current?.title || videoTitle
              )}`
            )
          );
          if (!response.ok) throw new Error('获取线路失败');
          const detailData = (await response.json()) as SearchResult;
          if (detailData) target = detailData;
        } catch (err) {
          console.error('获取 TVBox 线路失败:', err);
          throw new Error('获取线路失败，请重试');
        }
      }
      if (mine !== switchRef.current) return;

      if (!target) {
        throw new Error('未找到匹配结果');
      }

      const lineInfo = getTVBoxBridgeLines(target).find(
        (item) => item.name === line
      );
      if (!lineInfo || lineInfo.episodes.length === 0) {
        throw new Error('该线路没有可播放的剧集');
      }

      const nextDetail: SearchResult = {
        ...target,
        activeLine: lineInfo.name,
        episodes: lineInfo.episodes,
        episodes_titles: lineInfo.episodes_titles,
      };

      const kept = keptSpotRef.current;
      // 按序号保持集号
      const land = landOn(lineInfo.episodes.length, kept ?? currentSpot());
      const targetIndex = land.index;
      // 和换源一样记住当前进度：同集号就续播当前位置，换了集号就退回本地单集进度。
      // 还要走一遍切集的准备（保存单集进度、显示加载、恢复音量倍速），
      // 否则重建播放器后进度停在 0、音量回到 0.7。
      prepareEpisodeSwitch();
      const from = kept ? kept.from : movingRef.current ?? undefined;
      movingRef.current = land.kept ? null : from;
      keepSpot(
        land.kept && {
          ...land.kept,
          from: onTVRef.current?.now?.by ? null : from,
        }
      );
      resumeTimeRef.current =
        land.startTime ||
        loadLocalEpisodeProgress(episodeProgressContentKey, targetIndex);

      // URL 带上网选线路，分享/刷新都从这条线路进
      rewriteUrl((params) => params.set('line', lineInfo.name));

      // 先播別集的時候，播放器裡是另一集的片長
      const watchedTotal = kept
        ? 0
        : Math.floor(artPlayerRef.current?.duration || 0);

      // 同一集号换线路不必切集：清掉「切集中」标记，让进度走续播而不是切集恢复
      suppressPlayRecordJumpOnNextEpisodeChangeRef.current = false;

      switchedToastRef.current = `已換成${spaced(lineInfo.name)}${
        land.kept ? `，${fewerText(lineInfo.episodes.length, targetIndex)}` : ''
      }`;
      setDetail(nextDetail);
      setSourceProxyMode(nextDetail.proxyMode || false);
      setCurrentEpisodeIndex(targetIndex);
      setCurrentSource(source);
      setCurrentId(id);

      // 同步卡片上的选中线路与集数，让线路选择器与卡片信息跟着变
      setAvailableSources((prev) =>
        prev.map((item) =>
          item.source === source && item.id === id
            ? {
                ...item,
                lines: nextDetail.lines,
                activeLine: nextDetail.activeLine,
                episodes: nextDetail.episodes,
                episodes_titles: nextDetail.episodes_titles,
              }
            : item
        )
      );

      // 電視在播的話，線路和秒數由電視寫；紀錄還在別的來源的，播出來才搬
      if (land.kept || tvFollowsRef.current || movingRef.current) return;
      // 立即把线路写进播放记录：选集沿用原记录，只换线路。
      // 放在換好之後：讀紀錄可能要等，這時又按別條線路，看到哪裡才不會算錯
      try {
        const allRecords = await getAllPlayRecords();
        const existing = allRecords[generateStorageKey(source, id)];
        // 看完自動接下一集但還沒播的時候，紀錄還是上一集的，秒數不能沿用
        const watched =
          existing?.index === targetIndex + 1 ? existing : undefined;
        await savePlayRecord(source, id, {
          ...(existing || {
            title: target.title || videoTitleRef.current,
            year: target.year || '',
            cover: target.poster || '',
            search_title: searchTitle,
          }),
          play_time: Math.floor(land.startTime) || (watched?.play_time ?? 0),
          total_time: watched?.total_time ?? watchedTotal,
          source_name: target.source_name || existing?.source_name || '',
          index: targetIndex + 1,
          total_episodes: lineInfo.episodes.length,
          save_time: Date.now(),
          line: lineInfo.name,
          // 已有记录里可能是竖屏页打的动漫/短剧标记，换线路时保留
          is_anime: existing?.is_anime,
          is_duanju: existing?.is_duanju,
          is_adult: isAdultType(target.type_name) || existing?.is_adult,
        });
      } catch (err) {
        console.warn('[Play] 保存线路到播放记录失败:', err);
      }
    } catch (err) {
      console.error('切换线路失败:', err);
      if (mine !== switchRef.current) return;
      videoErrorRetryRef.current = () => handleLineChange(source, id, line);
      setIsVideoLoading(false);
      setVideoError('拿不到這條線路的影片。');
    }
  };

  useEffect(() => {
    document.addEventListener('keydown', handleKeyboardShortcuts);
    return () => {
      document.removeEventListener('keydown', handleKeyboardShortcuts);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 集数切换
  // ---------------------------------------------------------------------------
  const saveCurrentEpisodeLocalProgressOnly = () => {
    const casting = onTVRef.current;
    const casted =
      casting?.now?.index === currentEpisodeIndexRef.current + 1 && casting;
    // 別人投的，那是別人看到的地方
    if (casted && casted.now?.by) return;
    if (!casted && (!artPlayerRef.current || !mediaReadyRef.current)) {
      return;
    }

    const currentTime = casted
      ? castAt(casted)
      : artPlayerRef.current.currentTime || 0;
    const duration = casted
      ? casted.now?.duration
      : artPlayerRef.current.duration || 0;

    if (currentTime < 1 || !duration) {
      return;
    }

    try {
      saveLocalEpisodeProgress(
        episodeProgressContentKey,
        currentEpisodeIndexRef.current,
        currentTime,
        duration
      );
    } catch (error) {
      console.warn('[Play] Failed to save local episode progress before episode switch:', error);
    }
  };

  const primeEpisodeResumeState = (targetEpisodeIndex: number) => {
    if (!currentSourceRef.current || !currentIdRef.current) {
      resumeTimeRef.current = null;
      return;
    }

    // 切集路径只读取本地单集进度，避免阻塞式读取全局播放记录/远端数据库。
    // 首次进入页面的全局播放记录恢复逻辑保持不变。
    resumeTimeRef.current = loadLocalEpisodeProgress(
      episodeProgressContentKey,
      targetEpisodeIndex
    );
  };

  const prepareEpisodeSwitch = () => {
    keepSpot(null);
    if (artPlayerRef.current) {
      lastPlaybackRateRef.current =
        artPlayerRef.current.playbackRate || lastPlaybackRateRef.current;
      lastVolumeRef.current =
        artPlayerRef.current.volume || lastVolumeRef.current;
      playbackRateRestoreWindowUntilRef.current = Date.now() + 8000;
    }
    saveCurrentEpisodeLocalProgressOnly();

    suppressPlayRecordJumpOnNextEpisodeChangeRef.current = true;
    setVideoLoadingStage('episodeChanging');
    setIsVideoLoading(true);
    setVideoError(null);
    videoErrorRetryRef.current = null;
  };

  // 处理集数切换
  const handleEpisodeChange = async (episodeNumber: number) => {
    if (episodeNumber < 0 || episodeNumber >= totalEpisodes) {
      return;
    }

    if (episodeNumber === currentEpisodeIndexRef.current) {
      return;
    }

    prepareEpisodeSwitch();
    primeEpisodeResumeState(episodeNumber);
    setCurrentEpisodeIndex(episodeNumber);
  };

  const handlePreviousEpisode = async () => {
    const d = detailRef.current;
    const idx = currentEpisodeIndexRef.current;
    if (d && d.episodes && idx > 0) {
      const targetIndex = idx - 1;
      prepareEpisodeSwitch();
      primeEpisodeResumeState(targetIndex);
      setCurrentEpisodeIndex(targetIndex);
    }
  };

  // 检查集数是否被过滤
  const isEpisodeFilteredByTitle = (title: string): boolean => {
    return isEpisodeHiddenByFilter(title, episodeFilterConfigRef.current);
  };

  const handleNextEpisode = async () => {
    const d = detailRef.current;
    const idx = currentEpisodeIndexRef.current;

    if (!d || !d.episodes || idx >= d.episodes.length - 1) {
      return;
    }

    // 查找下一个未被过滤的集数
    let nextIdx = idx + 1;
    while (nextIdx < d.episodes.length) {
      const episodeTitle = d.episodes_titles?.[nextIdx];
      const isFiltered = episodeTitle && isEpisodeFilteredByTitle(episodeTitle);

      if (!isFiltered) {
        prepareEpisodeSwitch();
        primeEpisodeResumeState(nextIdx);
        setCurrentEpisodeIndex(nextIdx);
        return;
      }
      nextIdx++;
    }

    // 所有后续集数都被屏蔽
    if (artPlayerRef.current) {
      artPlayerRef.current.notice.show = '後面的集數都被你藏起來了';
      artPlayerRef.current.pause();
    }
  };

  // ---------------------------------------------------------------------------
  // 弹幕处理函数
  // ---------------------------------------------------------------------------

  /**
   * 智能过滤弹幕源：优先匹配年份和标题完全相同的源
   * @param animes 所有搜索到的弹幕源
   * @param videoTitle 视频标题
   * @param videoYear 视频年份（如 "2024"）
   * @returns 过滤后的弹幕源列表
   */
  const filterDanmakuSources = (
    animes: DanmakuAnime[],
    videoTitle: string,
    videoYear?: string
  ): DanmakuAnime[] => {
    if (animes.length <= 1) return animes;

    // 标准化标题：移除空格、全角转半角
    const normalizeTitle = (title: string): string => {
      return title
        .replace(/\s+/g, '')
        .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
        .toLowerCase();
    };

    // 从日期字符串中提取年份（如 "2024-01" -> "2024"）
    const extractYear = (dateStr?: string): string | null => {
      if (!dateStr) return null;
      const match = dateStr.match(/^(\d{4})/);
      return match ? match[1] : null;
    };

    const normalizedVideoTitle = normalizeTitle(videoTitle);

    // 第一步：尝试同时匹配年份和标题
    if (videoYear) {
      const exactMatches = animes.filter((anime) => {
        const animeYear = extractYear(anime.startDate);
        const normalizedAnimeTitle = normalizeTitle(anime.animeTitle);
        return animeYear === videoYear && normalizedAnimeTitle === normalizedVideoTitle;
      });

      if (exactMatches.length > 0) {
        console.log(`[弹幕匹配] 找到 ${exactMatches.length} 个年份和标题完全匹配的源`);
        return exactMatches;
      }
    }

    // 第二步：如果没有完全匹配，尝试只匹配标题
    const titleMatches = animes.filter((anime) => {
      const normalizedAnimeTitle = normalizeTitle(anime.animeTitle);
      return normalizedAnimeTitle === normalizedVideoTitle;
    });

    if (titleMatches.length > 0) {
      console.log(`[弹幕匹配] 找到 ${titleMatches.length} 个标题完全匹配的源`);
      return titleMatches;
    }

    // 第三步：如果只匹配年份
    if (videoYear) {
      const yearMatches = animes.filter((anime) => {
        const animeYear = extractYear(anime.startDate);
        return animeYear === videoYear;
      });

      if (yearMatches.length > 0) {
        console.log(`[弹幕匹配] 找到 ${yearMatches.length} 个年份匹配的源`);
        return yearMatches;
      }
    }

    // 如果都没有匹配，返回所有源
    console.log('[弹幕匹配] 未找到精确匹配，返回所有源');
    return animes;
  };

  // 匹配弹幕集数：优先根据集数标题中的数字匹配，降级到索引匹配
  const matchDanmakuEpisode = (
    currentEpisodeIndex: number,
    danmakuEpisodes: Array<{ episodeId: number; episodeTitle: string }>,
    videoEpisodeTitle?: string
  ) => {
    if (!danmakuEpisodes.length) return null;

    const extractEpisodeNumber = (title: string): number | null => {
      if (!title) return null;

      // 优先匹配 Emby 格式：S01E01, S02E09 等
      const embyMatch = title.match(/[Ss]\d+[Ee](\d+)/);
      if (embyMatch) {
        return parseInt(embyMatch[1], 10);
      }

      // 降级到原本的策略：纯数字或"第X集/话"格式
      const match = title.match(/^(\d+)$|第?\s*(\d+)\s*[集话話]?/);
      return match ? parseInt(match[1] || match[2], 10) : null;
    };

    if (videoEpisodeTitle) {
      const episodeNum = extractEpisodeNumber(videoEpisodeTitle);
      if (episodeNum !== null) {
        for (const ep of danmakuEpisodes) {
          const danmakuNum = extractEpisodeNumber(ep.episodeTitle);
          if (danmakuNum === episodeNum) {
            console.log(`[弹幕匹配] 根据集数标题匹配: ${videoEpisodeTitle} -> ${ep.episodeTitle}`);
            return ep;
          }
        }
      }
    }

    const index = Math.min(currentEpisodeIndex, danmakuEpisodes.length - 1);
    console.log(`[弹幕匹配] 降级到索引匹配: 索引 ${currentEpisodeIndex} -> ${danmakuEpisodes[index].episodeTitle}`);
    return danmakuEpisodes[index];
  };

  // 加载弹幕到播放器
  const loadDanmaku = async (episodeId: number, metadata?: {
    animeId?: number;
    animeTitle?: string;
    episodeTitle?: string;
    searchKeyword?: string;
    danmakuCount?: number;
    bypassCache?: boolean;
  }) => {
    if (!danmakuPluginRef.current) {
      console.warn('弹幕插件未初始化');
      return;
    }

    // 防止重复加载同一个 episodeId
    if (loadingDanmakuEpisodeIdRef.current === episodeId) {
      console.log(`[弹幕加载] 跳过重复加载: episodeId=${episodeId}`);
      return;
    }

    loadingDanmakuEpisodeIdRef.current = episodeId;
    setDanmakuLoading(true);

    try {
      // 先清空当前弹幕（使用 reset 方法，不触发显示/隐藏事件）
      danmakuPluginRef.current.reset();
      // 强制清空屏幕上的弹幕
      danmakuPluginRef.current.config({ danmuku: [] });
      danmakuPluginRef.current.load();
      setDanmakuCount(0);

      // 通知热力图：弹幕已清空，立即擦除上一集曲线（避免换集后残留）
      if (artPlayerRef.current) {
        artPlayerRef.current.emit('danmaku:loaded');
      }

      // 获取弹幕数据（使用 title + episodeIndex 缓存；episodeIndex 经 ref 读取，避免闭包过期）
      const title = videoTitleRef.current;
      const episodeIndex = currentEpisodeIndexRef.current;

      console.log(`[弹幕加载] episodeId=${episodeId}, title="${title}", episodeIndex=${episodeIndex}`);

      const comments = await getDanmakuById(
        episodeId,
        title,
        episodeIndex,
        { bypassCache: metadata?.bypassCache === true },
        metadata
      );

      if (comments.length === 0) {
        console.warn('未获取到弹幕数据');
        if (metadata?.bypassCache) toast('這份彈幕是空的，換另一份試試');
        setDanmakuLoading(false);
        loadingDanmakuEpisodeIdRef.current = null;
        return;
      }

      // 转换弹幕格式
      let danmakuData = await convertDanmakuFormat(comments);

      danmakuData = await dropHidden(
        danmakuData,
        danmakuFilterConfigRef.current?.rules
      );

      // 应用弹幕数量限制
      const maxCount = typeof window !== 'undefined' ? parseInt(localStorage.getItem('danmakuMaxCount') || '5000', 10) : 0;
      let calculatedOriginalCount = 0;
      if (maxCount > 0 && danmakuData.length > maxCount) {
        const originalCount = danmakuData.length;
        const step = danmakuData.length / maxCount;
        const limitedData = [];
        for (let i = 0; i < maxCount; i++) {
          limitedData.push(danmakuData[Math.floor(i * step)]);
        }
        danmakuData = limitedData;
        calculatedOriginalCount = originalCount;
        setDanmakuOriginalCount(originalCount);
        console.log(`弹幕数量限制: 原始 ${originalCount} 条，限制到 ${danmakuData.length} 条`);
      } else {
        setDanmakuOriginalCount(0);
      }

      // 加载弹幕到插件，同时应用当前的弹幕设置
      const currentSettings = danmakuSettingsRef.current;
      danmakuPluginRef.current.config({
        danmuku: danmakuData,
        speed: currentSettings.speed,
        opacity: currentSettings.opacity,
        fontSize: currentSettings.fontSize,
        margin: [currentSettings.marginTop, currentSettings.marginBottom],
        synchronousPlayback: currentSettings.synchronousPlayback,
      });
      danmakuPluginRef.current.load();

      // 通知热力图更新（首次播放/换集后绘制新曲线）
      if (artPlayerRef.current) {
        artPlayerRef.current.emit('danmaku:loaded');
      }

      // 根据保存的显示状态来决定显示或隐藏弹幕
      const savedDisplayState = loadDanmakuDisplayState();
      if (savedDisplayState === false) {
        danmakuPluginRef.current.hide();
      } else {
        danmakuPluginRef.current.show();
      }

      setDanmakuCount(danmakuData.length);
      console.log(`弹幕加载成功，共 ${danmakuData.length} 条`);

      // 更新当前选择状态，包含弹幕数量
      if (metadata) {
        setCurrentDanmakuSelection({
          animeId: metadata.animeId || 0,
          episodeId: episodeId,
          animeTitle: metadata.animeTitle || '',
          episodeTitle: metadata.episodeTitle || '',
          searchKeyword: metadata.searchKeyword,
          danmakuCount: danmakuData.length,
          danmakuOriginalCount: calculatedOriginalCount > 0 ? calculatedOriginalCount : undefined,
        });
      }

      // 延迟一下让用户看到弹幕数量
      await new Promise((resolve) => setTimeout(resolve, 1500));
    } catch (error) {
      console.error('加载弹幕失败:', error);
      if (metadata?.bypassCache) {
        toast('這份彈幕拿不到，換另一份試試', { bad: true });
      }
      setDanmakuCount(0);
    } finally {
      setDanmakuLoading(false);
      loadingDanmakuEpisodeIdRef.current = null;
    }
  };

  // 预加载下一集弹幕（完全复制 loadDanmakuForCurrentEpisode 的逻辑）
  const preloadNextEpisodeDanmaku = async () => {
    try {
      if (isDirectPlay) return;
      if (isDanmakuAutoLoadDisabled()) return;

      const title = videoTitleRef.current;
      if (!title) {
        return;
      }

      const currentIdx = currentEpisodeIndexRef.current;
      const nextEpisodeIndex = currentIdx + 1;

      // 1. 检查是否有下一集
      const episodes = detailRef.current?.episodes;
      if (!episodes || nextEpisodeIndex >= episodes.length) {
        return;
      }

      // 2. 检查缓存是否已存在
      const cachedData = await getDanmakuFromCache(title, nextEpisodeIndex);
      if (cachedData && cachedData.comments.length > 0) {
        return;
      }

      // 3. 检查是否有手动选择的剧集 ID
      const manualEpisodeId = getManualDanmakuSelection(title, nextEpisodeIndex);
      if (manualEpisodeId) {
        try {
          await getDanmakuById(manualEpisodeId, title, nextEpisodeIndex);
          return;
        } catch (error) {
          // 继续执行后续逻辑
        }
      }

      // 4. 尝试使用保存的动漫ID自动匹配剧集
      const savedAnimeId = getDanmakuAnimeId(title);
      if (savedAnimeId) {
        try {
          const episodesResult = await getEpisodes(savedAnimeId);

          if (episodesResult.success && episodesResult.bangumi.episodes.length > 0) {
            const nextVideoEpTitle = detailRef.current?.episodes_titles?.[nextEpisodeIndex];
            const episode = matchDanmakuEpisode(nextEpisodeIndex, episodesResult.bangumi.episodes, nextVideoEpTitle);

            if (episode) {
              await getDanmakuById(
                episode.episodeId,
                title,
                nextEpisodeIndex,
                undefined,
                {
                  animeId: savedAnimeId,
                  animeTitle: episodesResult.bangumi.animeTitle,
                  episodeTitle: episode.episodeTitle,
                }
              );
              return;
            }
          }
        } catch (error) {
          // 继续执行后续逻辑
        }
      }

      // 5. 执行自动搜索弹幕
      const savedKeyword = getDanmakuSearchKeyword(title);
      const searchKeyword = savedKeyword || title;

      const searchResult = await searchAnime(searchKeyword);
      if (!searchResult.success || searchResult.animes.length === 0) {
        return;
      }

      // 应用智能过滤
      const videoYear = detailRef.current?.year;
      const filteredAnimes = filterDanmakuSources(searchResult.animes, title, videoYear);

      if (filteredAnimes.length === 0) {
        return;
      }

      // 检查是否有记忆的选择
      let selectedAnime = filteredAnimes[0];
      if (filteredAnimes.length > 1) {
        const rememberedIndex = getDanmakuSourceIndex(title);
        if (rememberedIndex !== null && rememberedIndex < filteredAnimes.length) {
          selectedAnime = filteredAnimes[rememberedIndex];
        }
      }

      // 获取剧集列表并匹配
      const episodesResult = await getEpisodes(selectedAnime.animeId);
      if (episodesResult.success && episodesResult.bangumi.episodes.length > 0) {
        const nextVideoEpTitle = detailRef.current?.episodes_titles?.[nextEpisodeIndex];
        const episode = matchDanmakuEpisode(nextEpisodeIndex, episodesResult.bangumi.episodes, nextVideoEpTitle);

        if (episode) {
          await getDanmakuById(
            episode.episodeId,
            title,
            nextEpisodeIndex,
            undefined,
            {
              animeId: selectedAnime.animeId,
              animeTitle: selectedAnime.animeTitle,
              episodeTitle: episode.episodeTitle,
              searchKeyword: searchKeyword,
            }
          );
        }
      }
    } catch (error) {
      // 静默处理失败
    }
  };

  // 处理上传弹幕
  const handleUploadDanmaku = async (comments: DanmakuComment[]) => {
    setDanmakuLoading(true);

    try {
      // 缓存到IndexedDB
      const title = videoTitleRef.current;
      const episodeIndex = currentEpisodeIndexRef.current;
      if (title) {
        const { saveDanmakuToCache } = await import('@/lib/danmaku/cache');
        await saveDanmakuToCache(title, episodeIndex, comments);
      }

      // 转换弹幕格式
      let danmakuData = await convertDanmakuFormat(comments);

      danmakuData = await dropHidden(
        danmakuData,
        danmakuFilterConfigRef.current?.rules
      );

      // 应用弹幕数量限制
      const maxCount = typeof window !== 'undefined' ? parseInt(localStorage.getItem('danmakuMaxCount') || '5000', 10) : 0;
      if (maxCount > 0 && danmakuData.length > maxCount) {
        const originalCount = danmakuData.length;
        const step = danmakuData.length / maxCount;
        const limitedData = [];
        for (let i = 0; i < maxCount; i++) {
          limitedData.push(danmakuData[Math.floor(i * step)]);
        }
        danmakuData = limitedData;
        setDanmakuOriginalCount(originalCount);
        console.log(`弹幕数量限制: 原始 ${originalCount} 条，限制到 ${danmakuData.length} 条`);
      } else {
        setDanmakuOriginalCount(0);
      }

      // 加载弹幕到播放器（使用 reset 方法清空，不触发显示/隐藏事件）
      if (danmakuPluginRef.current) {
        danmakuPluginRef.current.reset();

        const currentSettings = danmakuSettingsRef.current;
        danmakuPluginRef.current.config({
          danmuku: danmakuData,
          speed: currentSettings.speed,
          opacity: currentSettings.opacity,
          fontSize: currentSettings.fontSize,
          margin: [currentSettings.marginTop, currentSettings.marginBottom],
          synchronousPlayback: currentSettings.synchronousPlayback,
        });
        danmakuPluginRef.current.load();

        // 触发自定义事件通知热力图更新
        if (artPlayerRef.current) {
          artPlayerRef.current.emit('danmaku:loaded');
        }

        // 根据保存的显示状态来决定显示或隐藏弹幕
        const savedDisplayState = loadDanmakuDisplayState();
        if (savedDisplayState === false) {
          danmakuPluginRef.current.hide();
        } else {
          danmakuPluginRef.current.show();
        }
      }

      setDanmakuCount(danmakuData.length);
      toast(`彈幕加好了，共 ${danmakuData.length} 則`);

      await new Promise((resolve) => setTimeout(resolve, 1500));
    } catch (error) {
      console.error('上传弹幕失败:', error);
      toast('這份彈幕檔讀不出來，換另一份試試', { bad: true });
    } finally {
      setDanmakuLoading(false);
    }
  };

  // 处理弹幕选择
  const handleDanmakuSelect = async (selection: DanmakuSelection, isManual = false) => {
    console.log(`[弹幕选择] isManual=${isManual}, selection:`, selection);
    setCurrentDanmakuSelection(selection);

    // 只有手动选择时才保存到 sessionStorage
    if (isManual) {
      const title = videoTitleRef.current;
      const episodeIndex = currentEpisodeIndexRef.current;
      if (title && episodeIndex >= 0) {
        saveManualDanmakuSelection(title, episodeIndex, selection.episodeId);

        // 保存用户手动选择的动漫ID（用于换集时自动匹配）
        saveDanmakuAnimeId(title, selection.animeId);

        // 保存搜索关键词（如果有的话）
        if (selection.searchKeyword) {
          saveDanmakuSearchKeyword(title, selection.searchKeyword);
          console.log(`[弹幕记忆] 保存手动搜索关键词: ${selection.searchKeyword}`);
        }
      }
    }

    // 加载弹幕，传递元信息
    await loadDanmaku(selection.episodeId, {
      animeId: selection.animeId,
      animeTitle: selection.animeTitle,
      episodeTitle: selection.episodeTitle,
      searchKeyword: selection.searchKeyword,
      danmakuCount: selection.danmakuCount,
      bypassCache: isManual,
    });
  };

  // 处理用户选择弹幕源
  const handleDanmakuSourceSelect = async (selectedAnime: DanmakuAnime, selectedIndex?: number, isManualSearch = false) => {
    try {
      const title = videoTitleRef.current;
      console.log('[弹幕] 用户选择弹幕源 - 视频:', title, '弹幕源:', selectedAnime.animeTitle);

      // 如果提供了下标，保存到 sessionStorage
      if (selectedIndex !== undefined && title) {
        saveDanmakuSourceIndex(title, selectedIndex);
      }

      // 获取剧集列表
      const episodesResult = await getEpisodes(selectedAnime.animeId);

      if (
        episodesResult.success &&
        episodesResult.bangumi.episodes.length > 0
      ) {
        // 根据当前集数选择对应的弹幕
        const currentEp = currentEpisodeIndexRef.current;
        const videoEpTitle = detailRef.current?.episodes_titles?.[currentEp];
        const episode = matchDanmakuEpisode(currentEp, episodesResult.bangumi.episodes, videoEpTitle);

        if (episode) {
          const selection: DanmakuSelection = {
            animeId: selectedAnime.animeId,
            episodeId: episode.episodeId,
            animeTitle: selectedAnime.animeTitle,
            episodeTitle: episode.episodeTitle,
          };

          // 设置剧集列表
          applyDanmakuEpisodes(episodesResult.bangumi.episodes);

          console.log('用户选择弹幕源:', selection);

          // 通过统一的 handleDanmakuSelect 处理弹幕加载
          // 只有从弹幕面板手动搜索选择时才标记为手动选择
          await handleDanmakuSelect(selection, isManualSearch);
        }
      } else {
        toast('這份彈幕裡沒有這一集，換另一份試試');
      }
    } catch (error) {
      console.error('加载弹幕失败:', error);
      toast('這份彈幕拿不到，換另一份試試', { bad: true });
    }
  };

  // ---------------------------------------------------------------------------
  // 键盘快捷键
  // ---------------------------------------------------------------------------
  /** iPhone 的瀏覽器只給影片本身全螢幕，彈幕和選集會不見，所以先問要哪一種 */
  const toggleFullscreen = () => {
    const art = artPlayerRef.current;
    // 影片還沒讀到時，播放器還沒有 fullscreen 可以用
    if (!art || !('fullscreen' in art)) return;
    if (art.fullscreenWeb) art.fullscreenWeb = false;
    else if (!isIOSDevice()) art.fullscreen = !art.fullscreen;
    else if (isIOSStandaloneWebApp()) art.fullscreenWeb = true;
    else setPanel('fullscreen');
  };

  const seekByStep = (direction: 1 | -1) => {
    const art = artPlayerRef.current;
    if (!art) return;
    art.currentTime = calculateSeekTime(
      art.currentTime,
      art.duration,
      direction,
      seekStepSecondsRef.current
    );
    art.notice.show = `${direction > 0 ? '快轉' : '倒退'} ${formatQuickForwardDuration(
      seekStepSecondsRef.current
    )}`;
  };

  // 处理全局快捷键
  const handleKeyboardShortcuts = (e: KeyboardEvent) => {
    // 打字或開著面板時按鍵歸那裡用；用鍵盤停在按鈕上時，空白鍵是按那顆按鈕
    if (
      e.defaultPrevented ||
      (e.target instanceof Element &&
        e.target.closest(
          'input, textarea, select, [role=dialog]' +
            (e.key === ' ' ? ', :is(button, a, summary):focus-visible' : '')
        ))
    )
      return;

    // Alt + 左箭头 = 上一集
    if (e.altKey && e.key === 'ArrowLeft') {
      if (detailRef.current && currentEpisodeIndexRef.current > 0) {
        handlePreviousEpisode();
        e.preventDefault();
      }
    }

    // Alt + 右箭头 = 下一集
    if (e.altKey && e.key === 'ArrowRight') {
      const d = detailRef.current;
      const idx = currentEpisodeIndexRef.current;
      if (d && idx < d.episodes.length - 1) {
        handleNextEpisode();
        e.preventDefault();
      }
    }

    // P = 使用当前配置快捷快进
    if (!e.altKey && e.key.toLowerCase() === 'p') {
      if (seekQuickForward()) {
        e.preventDefault();
      }
    }

    // 左箭头 = 按「快进/倒退时间」快退
    if (!e.altKey && e.key === 'ArrowLeft') {
      if (artPlayerRef.current) {
        seekByStep(-1);
        e.preventDefault();
      }
    }

    // 右箭头 = 按「快进/倒退时间」快进
    if (!e.altKey && e.key === 'ArrowRight') {
      if (artPlayerRef.current) {
        seekByStep(1);
        e.preventDefault();
      }
    }

    // 上箭头 = 音量+
    if (e.key === 'ArrowUp') {
      if (artPlayerRef.current && artPlayerRef.current.volume < 1) {
        artPlayerRef.current.volume =
          Math.round((artPlayerRef.current.volume + 0.1) * 10) / 10;
        artPlayerRef.current.notice.show = `音量 ${Math.round(
          artPlayerRef.current.volume * 100
        )}`;
        e.preventDefault();
      }
    }

    // 下箭头 = 音量-
    if (e.key === 'ArrowDown') {
      if (artPlayerRef.current && artPlayerRef.current.volume > 0) {
        artPlayerRef.current.volume =
          Math.round((artPlayerRef.current.volume - 0.1) * 10) / 10;
        artPlayerRef.current.notice.show = `音量 ${Math.round(
          artPlayerRef.current.volume * 100
        )}`;
        e.preventDefault();
      }
    }

    // 空格 = 播放/暂停
    if (e.key === ' ') {
      if (artPlayerRef.current) {
        artPlayerRef.current.toggle();
        e.preventDefault();
      }
    }

    // 小键盘 + = 倍速+
    if (e.code === 'NumpadAdd') {
      if (adjustPlaybackRateByStep(1)) {
        e.preventDefault();
      }
    }

    // 小键盘 - = 倍速-
    if (e.code === 'NumpadSubtract') {
      if (adjustPlaybackRateByStep(-1)) {
        e.preventDefault();
      }
    }

    // 小键盘 / = 恢复 1x
    if (e.code === 'NumpadDivide') {
      if (resetPlaybackRate()) {
        e.preventDefault();
      }
    }

    // f 键 = 切换全屏
    if (e.key === 'f' || e.key === 'F') {
      if (artPlayerRef.current) {
        toggleFullscreen();
        e.preventDefault();
      }
    }
  };

  // ---------------------------------------------------------------------------
  // 播放记录相关
  // ---------------------------------------------------------------------------
  /** 播放紀錄裡除了時間以外的欄位；投到電視時交給電視寫 */
  const playRecordBase = () => ({
    title: videoTitleRef.current,
    source_name: detailRef.current?.source_name || '',
    year: detailRef.current?.year || '',
    cover: detailRef.current?.poster || '',
    index: currentEpisodeIndexRef.current + 1, // 转换为1基索引
    total_episodes: detailRef.current?.episodes.length || 1,
    search_title: searchTitle,
    is_anime: isAnimeCategoryText(
      detailRef.current?.type_name,
      detailRef.current?.class
    ),
    // 短剧内容在这里也打标，免得续看记录被普通页写掉后回不到竖屏页；
    // 判断不出就不表态（undefined），别把竖屏页打的标记冲掉
    is_duanju:
      isDuanjuTypeName(
        detailRef.current?.type_name || detailRef.current?.class || ''
      ) || undefined,
    is_adult: isAdultType(detailRef.current?.type_name) || undefined,
    // 记住线路，下次续播还从这条线路进
    line: getActiveTVBoxBridgeLine(detailRef.current ?? {})?.name,
  });

  /** 瀏覽器直接抓不到（對方不給這個地區、網路擋掉）：改由本站的伺服器抓了轉過來 */
  const relayVideo = (url: string, problem: string) => {
    const source = currentSourceRef.current;
    if (
      source === 'directplay' ||
      url !== detailRef.current?.episodes?.[currentEpisodeIndexRef.current]
    ) {
      return false;
    }
    directErrorRef.current = problem;
    setSourceProxyMode(true);
    setVideoUrl(
      `/api/proxy/vod/m3u8?url=${encodeURIComponent(url)}&source=${encodeURIComponent(source)}`
    );
    return true;
  };
  /** 紀錄和跳過片頭片尾的設定，從原本的來源搬到新的 */
  const moveSaved = async (
    [source, id]: [source: string, id: string],
    newSource: string,
    newId: string,
    record: Parameters<typeof savePlayRecord>[2]
  ) => {
    await migratePlayRecord(source, id, newSource, newId, record);
    if (source !== newSource || id !== newId) {
      await deleteSkipConfig(source, id);
    }
  };
  /** 看到這裡了：存進現在的來源。剛換來源的話，這時才把原本那一筆搬過來 */
  const saveSpot = async (at: number, duration: number) => {
    const record = {
      ...playRecordBase(),
      play_time: Math.floor(at),
      total_time: Math.floor(duration),
      save_time: Date.now(),
    };
    const source = currentSourceRef.current;
    const id = currentIdRef.current;
    const from = movingRef.current;
    if (!from) return savePlayRecord(source, id, record);
    movingRef.current = null;
    keepSpot(null);
    await moveSaved(from, source, id, record);
  };

  // 保存播放进度
  const saveCurrentPlayProgress = async () => {
    if (
      !artPlayerRef.current ||
      !mediaReadyRef.current ||
      !currentSourceRef.current ||
      !currentIdRef.current ||
      !videoTitleRef.current ||
      !detailRef.current?.source_name ||
      keptSpotRef.current ||
      // 剛換來源，播放器裡還是原本那個來源的影片
      (movingRef.current &&
        videoForRef.current !==
          spotOf(detailRef.current, currentEpisodeIndexRef.current)) ||
      onTVRef.current // 電視在寫，這裡是舊的
    ) {
      return;
    }

    const player = artPlayerRef.current;
    const currentTime = player.currentTime || 0;
    const duration = player.duration || 0;
    const playTime = Math.floor(currentTime);

    // 如果播放时间太短（少于5秒）或者视频时长无效，不保存
    if (currentTime < 1 || !duration) {
      return;
    }

    const saveKey = JSON.stringify([
      currentSourceRef.current, currentIdRef.current, currentEpisodeIndexRef.current,
      getActiveTVBoxBridgeLine(detailRef.current)?.name, playTime,
    ]);
    if (lastSavedPlayRecordKeyRef.current === saveKey) {
      return;
    }

    try {
      saveLocalEpisodeProgress(
        episodeProgressContentKey,
        currentEpisodeIndexRef.current,
        currentTime,
        duration
      );

      await saveSpot(currentTime, duration);

      lastSavedPlayRecordKeyRef.current = saveKey;
      lastSaveTimeRef.current = Date.now();
      console.log('播放进度已保存:', {
        title: videoTitleRef.current,
        episode: currentEpisodeIndexRef.current + 1,
        year: detailRef.current?.year,
        progress: `${Math.floor(currentTime)}/${Math.floor(duration)}`,
      });
    } catch (err) {
      console.error('保存播放进度失败:', err);
    }
  };

  useEffect(() => {
    // 页面即将卸载时保存播放进度和清理资源
    const handleBeforeUnload = () => {
      saveCurrentPlayProgress();
      releaseWakeLock();
      cleanupPlayer();
    };

    // 页面可见性变化时保存播放进度和释放 Wake Lock
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        saveCurrentPlayProgress();
        releaseWakeLock();
      } else if (document.visibilityState === 'visible') {
        // 页面重新可见时，如果正在播放则重新请求 Wake Lock
        if (artPlayerRef.current && !artPlayerRef.current.paused) {
          requestWakeLock();
        }
      }
    };

    // 添加事件监听器
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      // 清理事件监听器
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentEpisodeIndex, detail]);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 收藏相关
  // ---------------------------------------------------------------------------
  // 每当 source 或 id 变化时检查收藏状态
  useEffect(() => {
    if (!currentSource || !currentId) return;
    (async () => {
      try {
        const fav = await isFavorited(currentSource, currentId);
        setFavorited(fav);
      } catch (err) {
        console.error('检查收藏状态失败:', err);
      }
    })();
  }, [currentSource, currentId]);

  // 监听收藏数据更新事件
  useEffect(() => {
    if (!currentSource || !currentId) return;

    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (favorites: Record<string, any>) => {
        const key = generateStorageKey(currentSource, currentId);
        const isFav = !!favorites[key];
        setFavorited(isFav);
      }
    );

    return unsubscribe;
  }, [currentSource, currentId]);

  // 切换收藏
  const handleToggleFavorite = async () => {
    if (
      !videoTitleRef.current ||
      !detailRef.current ||
      !currentSourceRef.current ||
      !currentIdRef.current
    )
      return;

    try {
      if (favorited) {
        // 如果已收藏，删除收藏
        await deleteFavorite(currentSourceRef.current, currentIdRef.current);
        setFavorited(false);
      } else {
        // 如果未收藏，添加收藏
        await saveFavorite(currentSourceRef.current, currentIdRef.current, {
          title: videoTitleRef.current,
          source_name: detailRef.current?.source_name || '',
          year: detailRef.current?.year || 'unknown',
          cover: detailRef.current?.poster || '',
          total_episodes: detailRef.current?.episodes.length || 1,
          save_time: Date.now(),
          search_title: searchTitle,
          is_completed: getSeriesStatus(detailRef.current) === 'completed',
          vod_remarks: detailRef.current?.vod_remarks,
          is_adult: isAdultType(detailRef.current?.type_name) || undefined,
        });
        setFavorited(true);
      }
    } catch (err) {
      console.error('切换收藏失败:', err);
      toast(
        favorited ? '收藏沒有拿掉，等一下再試一次' : '沒有收藏成，等一下再試一次',
        { bad: true }
      );
    }
  };

  // 纠错成功后的回调
  const handleCorrectSuccess = () => {
    if (!detail || detail.source !== 'xiaoya') return;

    // 从 localStorage 读取纠错信息
    const correction = getXiaoyaCorrection(detail.source, detail.id);
    if (correction) {
      console.log('应用纠错信息:', correction);

      // 只更新显示相关的状态，不更新 detail（避免触发其他 useEffect）
      if (correction.title) {
        setVideoTitle(correction.title);
      }
      if (correction.posterPath) {
        const fullPosterUrl = processImageUrl(getTMDBImageUrl(correction.posterPath));
        setVideoCover(fullPosterUrl);
      }
      if (correction.overview) {
        setCorrectedDesc(correction.overview);
      }
      if (correction.doubanId) {
        const doubanIdNum = typeof correction.doubanId === 'string'
          ? parseInt(correction.doubanId, 10)
          : correction.doubanId;
        setVideoDoubanId(doubanIdNum);
      }

      // 更新 detailRef，这样其他地方使用 detailRef 时能获取到最新信息
      if (detailRef.current) {
        detailRef.current = applyCorrection(detailRef.current, correction);
      }

      // 更新 availableSources 中的小雅源信息
      setAvailableSources(prevSources => applyCorrectionsToSources(prevSources));

      console.log('已应用纠错信息');
    }
  };

  useEffect(() => {
    if (onTV) {
      mediaReadyRef.current = false;
      setIsVideoLoading(false);
      if (artPlayerRef.current) void cleanupPlayer();
      return;
    }
    if (
      !videoUrl ||
      loading ||
      currentEpisodeIndex === null ||
      !artRef.current
    ) {
      return;
    }

    // 这类源会先异步补全详情，如果 episodes 为空则跳过
    if (isLazyDetailSource(currentSource || detail?.source) && (!detail || !detail.episodes || detail.episodes.length === 0)) {
      return;
    }

    // 确保选集索引有效
    if (
      !detail ||
      !detail.episodes ||
      currentEpisodeIndex >= detail.episodes.length ||
      currentEpisodeIndex < 0
    ) {
      setIsVideoLoading(false);
      setVideoError('這個來源沒有這一集。');
      return;
    }

    // 桌面 Safari 原生 HLS 需先取得 AirPlay 代理令牌；取得（或失败）后
    // playbackTokenVersion 变化会重跑本 effect 再初始化。
    if (
      airplayProxyActive &&
      !isNetdiskNativeHlsActive(currentSourceRef.current) &&
      !ensurePlaybackToken()
    ) {
      return;
    }
    console.log(videoUrl);

    // 检测是否为WebKit浏览器
    const isWebkit =
      typeof window !== 'undefined' &&
      typeof (window as any).webkitConvertPointFromNodeToPage === 'function';

    // 检测是否为 iOS 设备（iPhone、iPad、iPod）
    const isIOS = (() => {
      if (typeof window === 'undefined') return false;

      const ua = navigator.userAgent;

      // 排除 Windows Phone（它的 UA 中也包含 iPhone）
      if ((window as any).MSStream) return false;

      // 方法1：检测 UA 中的 iOS 设备标识
      if (/iPad|iPhone|iPod/.test(ua)) {
        console.log('[设备检测] iOS 设备（通过 UA）:', ua);
        return true;
      }

      // 方法2：检测 iPad（iOS 13+ 桌面模式）
      // 条件：UA 包含 Mac + 支持触摸 + 不是 Windows/Linux
      const isMacUA = ua.includes('Mac OS X');
      const hasTouch = 'ontouchend' in document;
      const isNotWindows = !ua.includes('Windows');
      const isNotLinux = !ua.includes('Linux');

      if (isMacUA && hasTouch && isNotWindows && isNotLinux) {
        console.log('[设备检测] iPad 桌面模式:', { ua, hasTouch });
        return true;
      }

      console.log('[设备检测] 非 iOS 设备:', { ua, hasTouch });
      return false;
    })();

    // iOS 主画面 PWA 目前会暴露 PiP 入口但 requestPictureInPicture()
    // 会抛出 NotSupportedError；Safari 网页模式则可正常使用。
    const isIOSStandalonePWA = isIOSStandaloneWebApp();
    const supportsProgrammaticPiP = supportsProgrammaticPictureInPicture();

    if (artRef.current) {
      artRef.current.dataset.iosPwaPipUnsupported = isIOSStandalonePWA ? 'true' : 'false';
    }

    // 辅助函数：检测代理 URL 是否需要显式声明 m3u8 类型
    // Artplayer 通过 URL 扩展名自动检测类型，但代理 URL（如 /api/proxy-m3u8?url=...）没有 .m3u8 扩展名
    const getVideoType = (url: string): string | undefined => {
      if (!url) return undefined;
      // 单文件直链（mkv/mp4 等，mediaType=file）：走原生播放，勿强声明 m3u8
      if (videoMediaTypeRef.current === 'file') return undefined;
      // 如果 URL 路径中已包含 .m3u8 扩展名，Artplayer 可自动检测，无需显式设置
      const urlPath = url.split('?')[0];
      if (urlPath.includes('.m3u8')) return undefined;
      // 代理 URL 返回的是 m3u8 内容，需要显式声明类型
      if (url.includes('/api/proxy-m3u8') || url.includes('/api/proxy/vod/m3u8')) {
        return 'm3u8';
      }
      return undefined;
    };

    const needsHarmonyHlsModeReinit =
      canToggleNativeHls &&
      (activeHarmonyHlsPlaybackModeRef.current !== harmonyHlsPlaybackMode ||
        (harmonyHlsPlaybackMode === 'native' &&
          activeNativeHlsAdBlockRef.current !== nativeHlsAdBlockEnabled));

    // 网盘挂载切换 HLS 模式时同样需要整体重建（customType 闭包捕获旧模式）
    const needsNetdiskHlsModeReinit =
      isNetdiskMountSource(currentSourceRef.current) &&
      supportsNativeHls &&
      activeNetdiskHlsPlaybackModeRef.current !== null &&
      activeNetdiskHlsPlaybackModeRef.current !== netdiskHlsPlaybackMode;

    // 非WebKit浏览器且播放器已存在，使用switch方法切换
    if (
      !isWebkit &&
      artPlayerRef.current &&
      !needsHarmonyHlsModeReinit &&
      !needsNetdiskHlsModeReinit
    ) {
      // 显式设置类型，确保代理 URL 能被 HLS.js 正确处理
      const videoType = getVideoType(videoUrl);
      if (videoType) {
        artPlayerRef.current.option.type = videoType;
      } else {
        artPlayerRef.current.option.type = '';
      }
      // switch 前先对齐 crossOrigin，避免私人影库直链以非 CORS 模式缓存后无法超分
      if (artPlayerRef.current?.video) {
        applyVideoCrossOrigin(
          artPlayerRef.current.video as HTMLVideoElement,
          currentSourceRef.current
        );
      }
      // switch 自身不回收上一个 HLS 实例，只有新地址仍是 m3u8 时 customType 才会接管并销毁它。
      // 切到直链（mp4 等）时旧实例会残留并继续拉分片，所以这里统一先销毁。
      const previousVideo = artPlayerRef.current.video as
        | (HTMLVideoElement & { hls?: { destroy?: () => void } })
        | undefined;
      if (previousVideo?.hls) {
        try {
          previousVideo.hls.destroy?.();
        } catch (err) {
          console.warn('切换视频源时销毁旧 HLS 实例失败:', err);
        }
        delete previousVideo.hls;
      }
      artPlayerRef.current.switch = videoUrl;
      artPlayerRef.current.poster = videoCover;
      if (artPlayerRef.current?.video) {
        const exposedVideoUrl =
          isNetdiskNativeHlsActive(currentSourceRef.current)
            ? videoUrl
            : canToggleNativeHls && harmonyHlsPlaybackMode === 'native'
              ? buildNativeHlsPlaybackUrl(videoUrl)
              : videoUrl;
        ensureVideoSource(
          artPlayerRef.current.video as HTMLVideoElement,
          exposedVideoUrl
        );
      }
      return;
    }

    // WebKit浏览器或首次创建：销毁之前的播放器实例并创建新的
    // 异步初始化播放器
    const initPlayer = async () => {
      try {
        // 先清理旧播放器实例
        if (artPlayerRef.current) {
          await cleanupPlayer();
        }

        // iOS需要等待DOM完全清理
        await new Promise(resolve => setTimeout(resolve, 100));

        // 双重检查：如果旧播放器仍然存在，再次清理
        if (artPlayerRef.current) {
          console.warn('旧播放器仍存在，再次清理');
          await cleanupPlayer();
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        // 再次确保容器为空
        if (artRef.current) {
          artRef.current.innerHTML = '';
        }

        // 兜底：清理残留到 body 的网页全屏播放器元素，避免盖住新播放器（黑屏只有声音）
        if (typeof document !== 'undefined') {
          document
            .querySelectorAll<HTMLDivElement>('body > .art-fullscreen-web')
            .forEach((el) => el.remove());
        }

        // 动态导入播放器库
        const [ArtplayerModule, HlsModule, DanmukuPlugin, AutoThumbnailPlugin] = await Promise.all([
          import('artplayer'),
          import('hls.js'),
          import('artplayer-plugin-danmuku'),
          import('@/lib/artplayer-plugin-auto-thumbnail'),
        ]);

        const Artplayer = ArtplayerModule.default;
        const Hls = HlsModule.default;
        const artplayerPluginDanmuku = DanmukuPlugin.default as any;
        const artplayerPluginAutoThumbnail = AutoThumbnailPlugin.default as any;
        const playerTimeouts = new Set<number>();
        const clearTrackedTimeout = (timeoutId: number | null) => {
          if (timeoutId == null) {
            return;
          }

          window.clearTimeout(timeoutId);
          playerTimeouts.delete(timeoutId);
        };
        const schedulePlayerTimeout = (callback: () => void, delay: number) => {
          const timeoutId = window.setTimeout(() => {
            playerTimeouts.delete(timeoutId);
            callback();
          }, delay);
          playerTimeouts.add(timeoutId);
          return timeoutId;
        };
        const clearPlayerTimeouts = () => {
          playerTimeouts.forEach((timeoutId) => {
            window.clearTimeout(timeoutId);
          });
          playerTimeouts.clear();
        };

        const syncPlaybackPitch = () => {
          if (!isWebkit || !artPlayerRef.current?.video) {
            return;
          }

          const video = artPlayerRef.current.video as HTMLVideoElement & {
            webkitPreservesPitch?: boolean;
          };
          const shouldPreservePitch = true;

          if ('preservesPitch' in video) {
            video.preservesPitch = shouldPreservePitch;
          }
          if ('webkitPreservesPitch' in video) {
            video.webkitPreservesPitch = shouldPreservePitch;
          }
        };

        const shouldRescueWebkitHls = (
          video: HTMLVideoElement & {
            hls?: {
              detachMedia?: () => void;
              attachMedia?: (video: HTMLVideoElement) => void;
              startLoad?: (startPosition?: number) => void;
              bufferController?: {
                mediaSource?: {
                  readyState?: string;
                };
              };
            };
          }
        ) => {
          const hls = video.hls;
          if (!hls) {
            return false;
          }

          let hasBufferedData = false;
          try {
            hasBufferedData = video.buffered.length > 0;
          } catch {
            hasBufferedData = false;
          }

          if (video.readyState > 0 || hasBufferedData) {
            return false;
          }

          const currentSrc = video.currentSrc || video.src || '';
          const mediaSourceState = hls.bufferController?.mediaSource?.readyState || '';
          const usingBlobMsePath = currentSrc.startsWith('blob:') && mediaSourceState !== 'closed';

          return !usingBlobMsePath;
        };

        const rescueWebkitHlsBootstrap = (
          reason: string,
          retryDelays: number[] = [1500, 3500, 6000]
        ) => {
          if (!isWebkit || !artPlayerRef.current?.video) {
            return;
          }

          const video = artPlayerRef.current.video as HTMLVideoElement & {
            hls?: {
              detachMedia?: () => void;
              attachMedia?: (video: HTMLVideoElement) => void;
              startLoad?: (startPosition?: number) => void;
            };
          };

          retryDelays.forEach((delay) => {
            schedulePlayerTimeout(() => {
              if (!artPlayerRef.current || artPlayerRef.current.video !== video) {
                return;
              }

              const hls = video.hls;
              if (!shouldRescueWebkitHls(video)) {
                return;
              }

              console.warn(
                `[HLS] Safari bootstrap rescue triggered (${reason}, ${delay}ms)`
              );

              try {
                hls.detachMedia?.();
                hls.attachMedia?.(video);
                hls.startLoad?.(-1);
                video.play().catch((error) => {
                  console.warn('[HLS] Safari rescue play failed:', error);
                });
              } catch (error) {
                console.warn('[HLS] Safari bootstrap rescue failed:', error);
              }
            }, delay);
          });
        };

        // 创建自定义 HLS loader（去广告逻辑见 lib/hls-ad-filter.client）
        const CustomHlsJsLoader = createAdFilteringHlsLoader(
          Hls,
          () => currentSourceRef.current,
          () => customAdFilterCodeRef.current
        );

        // 等的時候已經投到電視了
        if (onTVRef.current) return;

        // 创建新的播放器实例
        Artplayer.PLAYBACK_RATE = PLAYBACK_RATE_OPTIONS;
        Artplayer.USE_RAF = true;

        // 获取当前集的字幕
        const currentSubtitles = (detailRef.current?.subtitles?.[currentEpisodeIndex] || []) as SourceSubtitleItem[];
        const defaultSubtitle = currentSubtitles[0];
        const shouldUseNativeInitialSubtitle = !!defaultSubtitle && !isCustomRendererSourceSubtitle(defaultSubtitle);
        const savedSubtitleSize = typeof window !== 'undefined' ? localStorage.getItem('subtitleSize') || '2em' : '2em';
        setSubtitleLabel(defaultSubtitle?.label || SUBTITLE_OFF);

        artPlayerRef.current = new Artplayer({
          container: artRef.current!,
          url: videoUrl,
          ...(getVideoType(videoUrl) ? { type: getVideoType(videoUrl) } : {}),
          poster: videoCover,
          volume: 0.7,
          isLive: false,
          muted: false,
          autoplay: true,
          autoSize: false,
          autoMini: false,
          loop: false,
          // 內建的按鈕與設定選單全部不開，控制列由 PlayerBar 畫
          setting: false,
          aspectRatio: false,
          ...(shouldUseNativeInitialSubtitle ? {
            subtitle: {
              url: defaultSubtitle!.url,
              type: 'vtt',
              style: {
                color: '#fff',
                fontSize: savedSubtitleSize,
              },
              encoding: 'utf-8',
            }
          } : {}),
          subtitleOffset: false,
          miniProgressBar: false,
          mutex: true,
          playsInline: true,
          autoPlayback: false,
          theme: 'var(--onDark)',
          lang: 'zh-tw',
          i18n: { 'zh-tw': PLAYER_WORDS },
          hotkey: false,
          // 观影室房员禁用长按加速（会临时改变倍速）
          fastForward: !playSync.shouldDisableControls,
          autoOrientation: true,
          moreVideoAttr: {
            playsInline: true,
            'webkit-playsinline': 'true',
            referrerpolicy: 'no-referrer',
            disablePictureInPicture: !supportsProgrammaticPiP,
            // 私人影库/网盘直链：配合同级 moontvplus-extension 注入 ACAO，供 Anime4K 读帧。
            // 单文件直链（mediaType=file）与网盘挂载原生 HLS 也先乐观 CORS，
            // 无 ACAO 的 CDN 首次播放 error 时一次性回退 no-cors（见 error 处理器）。
            ...(needsPrivateSourceCrossOrigin(currentSourceRef.current) &&
            !mediaCorsFallbackRef.current
              ? { crossOrigin: 'anonymous' }
              : {}),
          } as any,
          // HLS 支持配置
          customType: {
            m3u8: function (video: HTMLVideoElement, url: string) {
              // 网盘挂载原生 HLS：直接把 m3u8 交给浏览器原生播放器（Edge/Safari），
              // 直连网盘 CDN，无需代理与去广告。此时 video 已乐观带上 crossOrigin
              // （配合扩展注入 ACAO 供 Anime4K 读帧）；无 ACAO 时首次播放 error
              // 会触发一次性 no-cors 回退，见 error 处理器。
              if (isNetdiskNativeHlsActive(currentSourceRef.current)) {
                if (video.hls) {
                  video.hls.destroy();
                  delete video.hls;
                }

                video.src = url;
                ensureVideoSource(video, url);
                video.load();
                return;
              }

              if (canToggleNativeHls && harmonyHlsPlaybackMode === 'native') {
                if (video.hls) {
                  video.hls.destroy();
                  delete video.hls;
                }

                // 不 attach MediaSource，直接把 m3u8 交给 ArkWeb/浏览器原生播放器。
                // currentSrc 会保留实际播放地址，供浏览器内置投屏功能读取。
                const nativePlaybackUrl = buildNativeHlsPlaybackUrl(url);
                video.src = nativePlaybackUrl;
                ensureVideoSource(video, nativePlaybackUrl);
                video.load();
                return;
              }

              if (!Hls) {
                console.error('HLS.js 未加载');
                return;
              }

              if (video.hls) {
                video.hls.destroy();
              }

              // 每次创建HLS实例时，都读取最新的blockAdEnabled状态
              const shouldUseCustomLoader = blockAdEnabledRef.current;

              // 从localStorage读取缓冲策略
              const bufferStrategy = typeof window !== 'undefined'
                ? localStorage.getItem('bufferStrategy') || 'medium'
                : 'medium';

              // 根据缓冲策略配置不同的缓冲参数
              const getBufferConfig = (strategy: string) => {
                switch (strategy) {
                  case 'low':
                    return {
                      maxBufferLength: 15,
                      backBufferLength: 15,
                      maxBufferSize: 30 * 1000 * 1000, // ~30MB
                    };
                  case 'medium':
                    return {
                      maxBufferLength: 30,
                      backBufferLength: 30,
                      maxBufferSize: 60 * 1000 * 1000, // ~60MB
                    };
                  case 'high':
                    return {
                      maxBufferLength: 60,
                      backBufferLength: 40,
                      maxBufferSize: 120 * 1000 * 1000, // ~120MB
                    };
                  case 'ultra':
                    return {
                      maxBufferLength: 120,
                      backBufferLength: 60,
                      maxBufferSize: 240 * 1000 * 1000, // ~240MB
                    };
                  default:
                    return {
                      maxBufferLength: 30,
                      backBufferLength: 30,
                      maxBufferSize: 60 * 1000 * 1000,
                    };
                }
              };

              const bufferConfig = getBufferConfig(bufferStrategy);

              // 选择合适的 Loader
              let loaderClass;
              if (shouldUseCustomLoader) {
                // 使用自定义广告过滤 Loader
                loaderClass = CustomHlsJsLoader;
              } else {
                // 使用默认 Loader
                loaderClass = Hls.DefaultConfig.loader;
              }

              const hls = new Hls({
                debug: false, // 关闭日志
                enableWorker: true, // WebWorker 解码，降低主线程压力
                // 点播播放不需要 LL-HLS，小缓冲在 Safari 高倍速下更容易抖动。
                lowLatencyMode: false,
                autoStartLoad: true,

                /* 缓冲/内存相关 - 根据用户设置的缓冲策略动态调整 */
                maxBufferLength: bufferConfig.maxBufferLength, // 前向缓冲长度
                backBufferLength: bufferConfig.backBufferLength, // 已播放内容保留长度
                maxBufferSize: bufferConfig.maxBufferSize, // 最大缓冲大小

                /* 自定义loader */
                loader: loaderClass as any,
                fLoader: seiFixLoader(Hls),
              });

              const kickStartHlsPlayback = () => {
                try {
                  hls.startLoad(-1);
                } catch (error) {
                  console.warn('[HLS] startLoad failed:', error);
                }

                if (!video.paused) {
                  video.play().catch((error) => {
                    console.warn('[HLS] play after attach failed:', error);
                  });
                }
              };

              hls.on(Hls.Events.MEDIA_ATTACHED, () => {
                kickStartHlsPlayback();
              });

              // 先暴露真实 m3u8 source，供浏览器的投屏/外部播放器在
              // hls.js 将 video.currentSrc 切换为 blob: URL 前完成识别。
              video.hls = hls;
              ensureVideoSource(video, url);
              hls.loadSource(url);
              hls.attachMedia(video);

              if (isWebkit) {
                schedulePlayerTimeout(() => {
                  if (!shouldRescueWebkitHls(video)) {
                    return;
                  }

                  console.warn('[HLS] Safari attach watchdog triggered, forcing reattach');
                  try {
                    hls.detachMedia();
                    hls.attachMedia(video);
                    kickStartHlsPlayback();
                  } catch (error) {
                    console.warn('[HLS] Safari attach reattach failed:', error);
                  }
                }, 3000);
              }

              // 额外确保 iOS 内联播放属性（防止全屏时使用系统播放器）
              video.setAttribute('playsinline', 'true');
              video.setAttribute('webkit-playsinline', 'true');
              (video as any).playsInline = true;
              (video as any).webkitPlaysInline = true;

              // 监听Manifest加载完成事件，启动xiaoya链接定时刷新
              hls.on(Hls.Events.MANIFEST_PARSED, () => {
                console.log('[HLS] Manifest解析完成');

                const player = artPlayerRef.current;
                if (video.paused && (player?.option.autoplay || player?.loading)) {
                  try {
                    Promise.resolve(player?.play?.()).catch((error) => {
                      console.warn('[HLS] play after manifest parsed failed:', error);
                    });
                  } catch (error) {
                    console.warn('[HLS] play after manifest parsed failed:', error);
                  }
                }

                // 兜底：若 updateVideoUrl 时尚未启定时器，在 manifest 解析后再启
                // xiaoya：仅 m3u8；openlist：refresh14m 即可（此回调本身已在 HLS 路径）
                if (
                  isInitialLoadRef.current &&
                  currentXiaoyaUrlRef.current &&
                  shouldStartLinkRefreshTimer(url)
                ) {
                  isInitialLoadRef.current = false;
                  startRefreshTimer(hls, video);
                }
              });

              hls.on(Hls.Events.ERROR, function (event: any, data: any) {
                console.error('HLS Error:', event, data);
                if (data.fatal) {
                  switch (data.type) {
                    case Hls.ErrorTypes.NETWORK_ERROR:
                      // 检查是否是 manifest 加载错误（通常是 403/404/CORS 错误）
                      if (data.details === 'manifestLoadError') {
                        console.log('Manifest 加载失败：可能是 403/404 或 CORS 错误');

                        const statusCode = data.response?.code || data.response?.status;

                        // 如果是403且是xiaoya源的m3u8，尝试自动刷新
                        if (statusCode === 403 && currentXiaoyaUrlRef.current) {
                          const isM3u8 = url.includes('.m3u8') || url.includes('m3u8');
                          if (isM3u8) {
                            console.log('[HLS错误] 检测到403，尝试刷新链接');
                            refreshXiaoyaUrl(hls, video, false);
                            return; // 不执行后续的错误处理
                          }
                        }

                        // 原有的错误处理逻辑
                        hls.destroy();
                        let problem = '對方沒有回應，或不讓別的網站直接播。';
                        if (statusCode === 403) {
                          problem = '對方不讓我們播這部片。';
                        } else if (statusCode === 404) {
                          problem = '對方把這部片拿掉了。';
                        } else if (statusCode === 415) {
                          problem = '這種影片格式瀏覽器播不出來。';
                        } else if (statusCode) {
                          problem = '對方的伺服器出了問題。';
                        }
                        if (relayVideo(url, problem)) return;
                        // CORS 错误或其他网络错误
                        // 如果是直链直连模式（URL 不含代理前缀），记录原始 URL 以便用户一键启用代理
                        if (!statusCode && currentSourceRef.current === 'directplay' && !url.includes('/api/proxy-m3u8') && !url.includes('/api/proxy/vod/m3u8')) {
                          setCorsFailedUrl(url);
                        }
                        const relayed =
                          url.includes('/api/proxy/vod/m3u8') &&
                          !detailRef.current?.proxyMode;
                        setVideoError(relayed ? directErrorRef.current : problem);
                        return;
                      }
                      // 清單拿到了、第一段影片抓不到，或一直等不到回應
                      if (
                        video.readyState === 0 &&
                        relayVideo(url, '對方沒有回應，或不讓別的網站直接播。')
                      ) {
                        hls.destroy();
                        return;
                      }
                      // 检查其他 HTTP 错误状态码
                      {
                        const statusCode = data.response?.code || data.response?.status;
                        if (statusCode && statusCode >= 400) {
                          console.log(`HTTP ${statusCode} 错误`);
                          hls.destroy();
                          setVideoError('影片播到一半斷掉了。');
                          return;
                        }
                      }
                      console.log('网络错误，尝试恢复...');
                      hls.startLoad();
                      break;
                    case Hls.ErrorTypes.MEDIA_ERROR:
                      console.log('媒体错误，尝试恢复...');
                      hls.recoverMediaError();
                      break;
                    default:
                      console.log('无法恢复的错误');
                      hls.destroy();
                      setVideoError('影片讀不出來。');
                      break;
                  }
                }
              });
            },
          },
          plugins: [
            ...(isPlaybackThumbnailDisabled()
              ? []
              : [
                  artplayerPluginAutoThumbnail({
                    width: 160,
                    number: 100,
                    scale: 1,
                  }),
                ]),
            artplayerPluginDanmuku({
              danmuku: [],
              speed: danmakuSettingsRef.current.speed,
              opacity: danmakuSettingsRef.current.opacity,
              fontSize: danmakuSettingsRef.current.fontSize,
              color: '#FFFFFF',
              mode: 0,
              modes: danmakuSettingsRef.current.modes,
              margin: [danmakuSettingsRef.current.marginTop, danmakuSettingsRef.current.marginBottom],
              antiOverlap: danmakuSettingsRef.current.antiOverlap,
              synchronousPlayback: danmakuSettingsRef.current.synchronousPlayback,
              emitter: false,
              heatmap: false, // 禁用 artplayer 自带热力图，使用自定义热力图
              // 主题
              theme: 'dark',
              // 根据保存的显示状态设置初始可见性
              visible: danmakuDisplayStateRef.current,
            }),
          ],
          icons: {
            loading:
              '<svg class="ui-pa-load" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>',
          },
          layers: [OVER_LAYER],
          controls: [BAR_CONTROL],
        });

        const createdArt: Artplayer = artPlayerRef.current;
        // 控制列和面板的樣式只套在這個播放器，不影響直播和觀影室
        createdArt.template.$player.classList.add('ui-pa-p');
        setPlayerArt(createdArt);
        artPlayerRef.current.on('destroy', () => {
          clearPlayerTimeouts();
          setPlayerArt((shown) => (shown === createdArt ? null : shown));
        });

        artPlayerRef.current.on('flip', syncAnime4KCanvasFlip);

        // 监听播放器事件
        artPlayerRef.current.on('ready', async () => {
          setError(null);

          // 换集重建前处于网页全屏则恢复，避免用户换集时被踢出全屏
          if (restoreWebFullscreenOnReadyRef.current && artPlayerRef.current) {
            restoreWebFullscreenOnReadyRef.current = false;
            try {
              artPlayerRef.current.fullscreenWeb = true;
            } catch (err) {
              console.warn('恢复网页全屏失败:', err);
            }
          }

          rescueWebkitHlsBootstrap('player-ready');

          // 标记播放器已就绪，触发 usePlaySync 设置事件监听器
          setPlayerReady(true);
          console.log('[PlayPage] Player ready, triggering sync setup');

          // 应用进度条图标配置 - 尽早执行
          const applyProgressThumbConfig = () => {
            try {
              const config = (window as any).RUNTIME_CONFIG;

              if (!config || config.PROGRESS_THUMB_TYPE === 'default') {
                // 使用默认样式，移除自定义样式
                const oldStyle = document.getElementById('custom-progress-thumb-style');
                if (oldStyle) oldStyle.remove();
                return;
              }

              let thumbUrl = '';
              let thumbColor = 'var(--onDark)';

              if (config.PROGRESS_THUMB_TYPE === 'preset' && config.PROGRESS_THUMB_PRESET_ID) {
                const presetConfig: Record<string, { url: string; color: string }> = {
                  renako: { url: '/icons/q/renako.png', color: '#ec4899' }, // 粉色
                  irena: { url: '/icons/q/irena.png', color: '#f8fafc' }, // 雪白色
                  emilia: { url: '/icons/q/emilia.png', color: '#f8fafc' }, // 雪白色
                };
                const preset = presetConfig[config.PROGRESS_THUMB_PRESET_ID];
                if (preset) {
                  thumbUrl = preset.url;
                  thumbColor = preset.color;
                }
              } else if (config.PROGRESS_THUMB_TYPE === 'custom' && config.PROGRESS_THUMB_CUSTOM_URL) {
                thumbUrl = config.PROGRESS_THUMB_CUSTOM_URL;
              }

              // 修改 ArtPlayer 的主题色
              if (artPlayerRef.current) {
                artPlayerRef.current.theme = thumbColor;
              }

              if (thumbUrl) {
                // 根据预设ID确定尺寸
                let width = '30px';
                let height = '30px';
                let marginLeft = '-15px';

                // renako 图标特殊处理（288x404比例，放大1.25倍）
                if (config.PROGRESS_THUMB_TYPE === 'preset' && config.PROGRESS_THUMB_PRESET_ID === 'renako') {
                  width = '26.875px'; // 21.5 * 1.25
                  height = '37.5px'; // 30 * 1.25
                  marginLeft = '-13.4375px'; // 10.75 * 1.25
                }

                // 动态设置背景图片
                const style = document.createElement('style');
                style.id = 'custom-progress-thumb-style';
                style.textContent = `
                /* 替换默认的进度条圆点为自定义图标 */
                .art-video-player .art-progress-indicator {
                  width: ${width} !important;
                  height: ${height} !important;
                  background-image: url('${thumbUrl}') !important;
                  background-size: contain !important;
                  background-repeat: no-repeat !important;
                  background-position: center !important;
                  background-color: transparent !important;
                  border-radius: 0 !important;
                  margin-left: ${marginLeft} !important;
                }
              `;

                // 移除旧样式
                const oldStyle = document.getElementById('custom-progress-thumb-style');
                if (oldStyle) oldStyle.remove();

                document.head.appendChild(style);
              }
            } catch (error) {
              console.error('[进度条图标] 应用配置失败:', error);
            }
          };

          applyProgressThumbConfig();

          // 添加字幕切换和本地字幕上传功能；ASS/SSA/PGS 需要播放器 ready 后挂载专用渲染器
          const readySubtitles = (detailRef.current?.subtitles?.[currentEpisodeIndexRef.current] || []) as SourceSubtitleItem[];
          const readyDefaultSubtitle = readySubtitles[0];
          if (readyDefaultSubtitle && isCustomRendererSourceSubtitle(readyDefaultSubtitle)) {
            void switchSourceSubtitle(readyDefaultSubtitle)
              .catch((error) => {
                console.warn('[Subtitle] 高级字幕自动加载失败:', error);
                if (artPlayerRef.current) {
                  artPlayerRef.current.subtitle.show = false;
                }
                setSubtitleLabel(SUBTITLE_OFF);
              });
          }

          // iOS 设备：监听屏幕方向变化，自动调整全屏状态
          if (isIOS && artPlayerRef.current) {
            const handleOrientationChange = () => {
              if (!artPlayerRef.current) return;

              // 获取当前屏幕方向
              const isLandscape = window.matchMedia('(orientation: landscape)').matches;
              const isPortrait = window.matchMedia('(orientation: portrait)').matches;

              console.log('[iOS] 屏幕方向变化:', {
                isLandscape,
                isPortrait,
                fullscreenWeb: artPlayerRef.current.fullscreenWeb
              });

              // 如果在网页全屏状态下旋转到横屏，切换到正常全屏
              if (artPlayerRef.current.fullscreenWeb && isLandscape) {
                console.log('[iOS] 横屏模式：从网页全屏切换到正常全屏');
                // 先退出网页全屏
                artPlayerRef.current.fullscreenWeb = false;
                // 延迟一下再进入正常全屏，确保布局已更新
                setTimeout(() => {
                  if (artPlayerRef.current) {
                    artPlayerRef.current.fullscreenWeb = true;
                  }
                }, 100);
              }
            };

            // 监听屏幕方向变化
            window.addEventListener('orientationchange', handleOrientationChange);
            // 也监听 resize 事件（某些设备上更可靠）
            window.addEventListener('resize', handleOrientationChange);

            // 清理函数
            artPlayerRef.current.on('destroy', () => {
              window.removeEventListener('orientationchange', handleOrientationChange);
              window.removeEventListener('resize', handleOrientationChange);
            });
          }

          // 从 art.storage 读取弹幕设置并应用
          if (artPlayerRef.current) {
            const storedDanmakuSettings = artPlayerRef.current.storage.get('danmaku_settings');
            if (storedDanmakuSettings) {
              // 合并存储的设置到当前设置
              const mergedSettings = {
                ...danmakuSettingsRef.current,
                ...storedDanmakuSettings,
              };
              setDanmakuSettings(mergedSettings);
              saveDanmakuSettings(mergedSettings);
            }
          }

          // 保存弹幕插件引用
          if (artPlayerRef.current?.plugins?.artplayerPluginDanmuku) {
            danmakuPluginRef.current = artPlayerRef.current.plugins.artplayerPluginDanmuku;

            // 监听弹幕配置变化事件
            artPlayerRef.current.on('artplayerPluginDanmuku:config', () => {
              if (danmakuPluginRef.current?.option) {
                const newSettings = {
                  ...danmakuSettingsRef.current,
                  opacity: danmakuPluginRef.current.option.opacity || danmakuSettingsRef.current.opacity,
                  fontSize: danmakuPluginRef.current.option.fontSize || danmakuSettingsRef.current.fontSize,
                  speed: danmakuPluginRef.current.option.speed || danmakuSettingsRef.current.speed,
                  marginTop: (danmakuPluginRef.current.option.margin && danmakuPluginRef.current.option.margin[0]) ?? danmakuSettingsRef.current.marginTop,
                  marginBottom: (danmakuPluginRef.current.option.margin && danmakuPluginRef.current.option.margin[1]) ?? danmakuSettingsRef.current.marginBottom,
                };

                // 保存到 localStorage 和 art.storage
                setDanmakuSettings(newSettings);
                saveDanmakuSettings(newSettings);
                if (artPlayerRef.current?.storage) {
                  artPlayerRef.current.storage.set('danmaku_settings', newSettings);
                }

                console.log('弹幕设置已更新并保存:', newSettings);
              }
            });

            // 自动加载弹幕（与剧集切换共用同一入口，内部有并发去重与插件就绪重试，
            // 避免换集重建播放器后重复搜索导致选择弹窗弹出两次）
            await loadDanmakuForEpisode(currentEpisodeIndexRef.current);


            if (artPlayerRef.current) {
              // 监听弹幕显示/隐藏事件，保存开关状态到 localStorage
              artPlayerRef.current.on('artplayerPluginDanmuku:show', () => {
                danmakuDisplayStateRef.current = true;
                setDanmakuShown(true);
                saveDanmakuDisplayState(true);
              });

              artPlayerRef.current.on('artplayerPluginDanmuku:hide', () => {
                danmakuDisplayStateRef.current = false;
                setDanmakuShown(false);
                saveDanmakuDisplayState(false);
              });
            }

          }

          // 播放器就绪后，如果正在播放则请求 Wake Lock
          if (artPlayerRef.current && !artPlayerRef.current.paused) {
            requestWakeLock();
          }
        });

        // 监听播放状态变化，控制 Wake Lock
        artPlayerRef.current.on('play', () => {
          requestWakeLock();
        });

        artPlayerRef.current.on('pause', () => {
          releaseWakeLock();
          saveCurrentPlayProgress();
        });

        artPlayerRef.current.on('video:ended', () => {
          releaseWakeLock();
        });

        // 如果播放器初始化时已经在播放状态，则请求 Wake Lock
        if (artPlayerRef.current && !artPlayerRef.current.paused) {
          requestWakeLock();
        }

        artPlayerRef.current.on('video:volumechange', () => {
          lastVolumeRef.current = artPlayerRef.current.volume;
        });
        artPlayerRef.current.on('video:ratechange', () => {
          const currentRate = artPlayerRef.current.playbackRate;

          // 观影室同步来的倍速不写入个人偏好，退出房间后仍使用自己的倍速
          if (isRemoteRoomRateActive()) {
            syncPlaybackPitch();
            return;
          }

          const shouldIgnoreSafariReset =
            isWebkit &&
            Date.now() < playbackRateRestoreWindowUntilRef.current &&
            Math.abs(currentRate - 1) < 0.01 &&
            lastPlaybackRateRef.current > 1;

          if (shouldIgnoreSafariReset) {
            // Safari 切集后可能偷偷回到 1x，这不是用户真实选择，不要覆盖记忆值。
            schedulePlayerTimeout(() => {
              if (
                artPlayerRef.current &&
                Math.abs(
                  artPlayerRef.current.playbackRate - lastPlaybackRateRef.current
                ) > 0.01
              ) {
                artPlayerRef.current.playbackRate = lastPlaybackRateRef.current;
              }
            }, 0);
            syncPlaybackPitch();
            return;
          }

          lastPlaybackRateRef.current = currentRate;
          persistPlaybackRate(currentRate);
          syncPlaybackPitch();
        });
        artPlayerRef.current.on('video:playing', () => {
          if (
            isWebkit &&
            Date.now() < playbackRateRestoreWindowUntilRef.current &&
            Math.abs(
              artPlayerRef.current.playbackRate - lastPlaybackRateRef.current
            ) > 0.01
          ) {
            artPlayerRef.current.playbackRate = lastPlaybackRateRef.current;
          }
        });

        // 监听网页全屏事件，控制导航栏显示隐藏
        artPlayerRef.current.on('fullscreenWeb', (isFullscreen: boolean) => {
          console.log('网页全屏状态变化:', isFullscreen);
          setIsWebFullscreen(isFullscreen);
        });

        // 添加自定义热力图到播放器控制层
        if (!danmakuHeatmapDisabledRef.current) {
          artPlayerRef.current.controls.add({
            name: 'custom-heatmap',
            position: 'top',
            html: '<canvas id="custom-heatmap-canvas" style="width: 100%; height: 100%; display: block;"></canvas>',
            style: {
              position: 'absolute',
              bottom: '5px',
              left: '0',
              height: '60px',
              pointerEvents: 'none',
              zIndex: '30',
              display: danmakuHeatmapEnabledRef.current ? 'block' : 'none',
            },
            mounted: ($el: HTMLElement) => {
              const canvas = $el.querySelector('#custom-heatmap-canvas') as HTMLCanvasElement;
              if (!canvas) {
                return;
              }

              // 根据实际显示尺寸和设备像素比设置 canvas 分辨率
              const updateCanvasSize = () => {
                const rect = canvas.getBoundingClientRect();
                const dpr = window.devicePixelRatio || 1;
                const newWidth = Math.round(rect.width * dpr);
                const newHeight = Math.round(rect.height * dpr);

                // 只在尺寸真正改变时才更新，避免闪烁
                if (canvas.width !== newWidth || canvas.height !== newHeight) {
                  canvas.width = newWidth;
                  canvas.height = newHeight;
                  return true; // 返回 true 表示尺寸已更新
                }
                return false; // 返回 false 表示尺寸未变化
              };

              // 动态获取进度条的实际位置并调整热力图
              const adjustHeatmapPosition = () => {
                const progressBar = document.querySelector('.art-control-progress') as HTMLElement;

                if (!progressBar) {
                  return;
                }

                if (!$el.parentElement) {
                  return;
                }

                if (progressBar && $el.parentElement) {
                  const rect = progressBar.getBoundingClientRect();
                  const parentRect = $el.parentElement.getBoundingClientRect();

                  // 调整热力图位置以完全匹配进度条
                  $el.style.left = `${rect.left - parentRect.left}px`;
                  $el.style.bottom = `${parentRect.bottom - rect.bottom + 5}px`;
                  $el.style.width = `${rect.width}px`;

                  // 更新 canvas 分辨率
                  updateCanvasSize();
                }
              };

              // 初始调整
              setTimeout(adjustHeatmapPosition, 500);

              // 监听进度条尺寸变化
              const progressBar = document.querySelector('.art-control-progress') as HTMLElement;
              let progressResizeObserver: ResizeObserver | null = null;
              if (progressBar && typeof ResizeObserver !== 'undefined') {
                progressResizeObserver = new ResizeObserver(() => {
                  adjustHeatmapPosition();
                  // 进度条长度变化时也需要重新计算和绘制热力图
                  setTimeout(updateHeatmapData, 100);
                });
                progressResizeObserver.observe(progressBar);
              }

              // 监听全屏状态变化
              if (artPlayerRef.current) {
                artPlayerRef.current.on('fullscreen', () => {
                  setTimeout(adjustHeatmapPosition, 300);
                });

                artPlayerRef.current.on('fullscreenWeb', () => {
                  setTimeout(adjustHeatmapPosition, 300);
                });
              }

              // 监听窗口大小变化
              const resizeHandler = () => {
                adjustHeatmapPosition();
              };
              window.addEventListener('resize', resizeHandler);

              let heatmapData: number[] = [];

              // 监听热力图开关状态变化
              let lastEnabled = localStorage.getItem('danmaku_heatmap_enabled') === 'true';
              const updateVisibility = () => {
                const enabled = localStorage.getItem('danmaku_heatmap_enabled') === 'true';

                // 只在状态真正改变时才更新 DOM
                if (enabled !== lastEnabled) {
                  $el.style.display = enabled ? 'block' : 'none';

                  // 如果从关闭变为打开，重新调整位置和尺寸
                  if (enabled) {
                    setTimeout(() => {
                      adjustHeatmapPosition();
                      drawHeatmap();
                    }, 50);
                  }

                  lastEnabled = enabled;
                }
              };

              // 定期检查开关状态
              const visibilityInterval = setInterval(updateVisibility, 500);

              // 计算热力图数据（按视频长度的5%分段，使热力图更平滑）
              const calculateHeatmapData = (danmakuList: any[], duration: number) => {
                if (!duration || duration <= 0 || danmakuList.length === 0) {
                  return [];
                }

                // 按视频长度的5%分段，最少20段
                const segments = Math.max(20, Math.ceil(duration * 0.05));
                const segmentDuration = duration / segments;
                const heatData = new Array(segments).fill(0);

                danmakuList.forEach((danmaku: any) => {
                  const segmentIndex = Math.floor(danmaku.time / segmentDuration);
                  if (segmentIndex >= 0 && segmentIndex < segments) {
                    heatData[segmentIndex]++;
                  }
                });

                const maxCount = Math.max(...heatData, 1);
                return heatData.map((count: number) => count / maxCount);
              };

              // 绘制热力图
              const drawHeatmap = () => {
                // 检查热力图是否启用（与初始状态逻辑保持一致）
                const storedValue = localStorage.getItem('danmaku_heatmap_enabled');
                const enabled = storedValue !== null ? storedValue === 'true' : true; // 默认开启
                if (!enabled) {
                  // 热力图已关闭，跳过绘制
                  return;
                }

                if (!artPlayerRef.current) {
                  return;
                }

                const ctx = canvas.getContext('2d');
                if (!ctx) {
                  return;
                }

                const dpr = window.devicePixelRatio || 1;
                const width = canvas.width / dpr;
                const height = canvas.height / dpr;

                ctx.save();
                ctx.scale(dpr, dpr);
                ctx.clearRect(0, 0, width, height);

                // 没有弹幕数据时，清空画布后直接返回，避免残留上一集的热力曲线
                if (heatmapData.length === 0) {
                  ctx.restore();
                  return;
                }

                const duration = artPlayerRef.current.duration || 0;
                const currentTime = artPlayerRef.current.currentTime || 0;

                const progressRatio = duration > 0 ? currentTime / duration : 0;
                const progressX = progressRatio * width;

                // 绘制未播放部分的曲线
                ctx.beginPath();
                ctx.moveTo(0, height);

                heatmapData.forEach((value: number, index: number) => {
                  const x = (index / heatmapData.length) * width;
                  const y = height - (value * height);

                  if (index === 0) {
                    ctx.lineTo(x, y);
                  } else {
                    // 使用二次贝塞尔曲线使线条平滑
                    const prevX = ((index - 1) / heatmapData.length) * width;
                    const prevY = height - (heatmapData[index - 1] * height);
                    const cpX = (prevX + x) / 2;
                    const cpY = (prevY + y) / 2;
                    ctx.quadraticCurveTo(prevX, prevY, cpX, cpY);
                    ctx.lineTo(x, y);
                  }
                });

                ctx.lineTo(width, height);
                ctx.closePath();
                ctx.fillStyle = 'rgba(128, 128, 128, 0.3)';
                ctx.fill();

                // 绘制已播放部分的曲线（深色）
                if (progressRatio > 0) {
                  ctx.save();
                  ctx.beginPath();
                  ctx.rect(0, 0, progressX, height);
                  ctx.clip();

                  ctx.beginPath();
                  ctx.moveTo(0, height);

                  heatmapData.forEach((value: number, index: number) => {
                    const x = (index / heatmapData.length) * width;
                    const y = height - (value * height);

                    if (index === 0) {
                      ctx.lineTo(x, y);
                    } else {
                      const prevX = ((index - 1) / heatmapData.length) * width;
                      const prevY = height - (heatmapData[index - 1] * height);
                      const cpX = (prevX + x) / 2;
                      const cpY = (prevY + y) / 2;
                      ctx.quadraticCurveTo(prevX, prevY, cpX, cpY);
                      ctx.lineTo(x, y);
                    }
                  });

                  ctx.lineTo(width, height);
                  ctx.closePath();
                  ctx.fillStyle = 'rgba(128, 128, 128, 0.6)';
                  ctx.fill();

                  ctx.restore();
                }

                ctx.restore();
              };

              // 监听时间更新
              artPlayerRef.current.on('video:timeupdate', drawHeatmap);

              // 监听弹幕数据更新
              const updateHeatmapData = () => {
                if (!artPlayerRef.current) {
                  return;
                }

                if (!danmakuPluginRef.current) {
                  return;
                }

                const duration = artPlayerRef.current.duration || 0;

                // 直接从弹幕插件获取弹幕数据
                const danmakuList = danmakuPluginRef.current.option?.danmuku || [];

                if (danmakuList.length > 0 && duration > 0) {
                  heatmapData = calculateHeatmapData(danmakuList, duration);
                } else {
                  // 无弹幕（换集后下一集无弹幕/加载失败）时清空热力图数据，避免残留上一集曲线
                  heatmapData = [];
                }
                // 立即绘制热力图（无数据时会清空画布）
                drawHeatmap();
                // 强制再次绘制，确保显示
                setTimeout(drawHeatmap, 100);
              };

              artPlayerRef.current.on('video:loadedmetadata', updateHeatmapData);

              // 监听弹幕加载完成事件
              artPlayerRef.current.on('danmaku:loaded', () => {
                updateHeatmapData();
              });

              // 监听弹幕插件的配置变化
              if (danmakuPluginRef.current) {
                const originalConfig = danmakuPluginRef.current.config;
                danmakuPluginRef.current.config = function (...args: any[]) {
                  const result = originalConfig.apply(this, args);
                  setTimeout(updateHeatmapData, 100);
                  return result;
                };
              }

              // 使用轮询机制等待弹幕插件准备好（替代固定延迟）
              let pollAttempts = 0;
              const maxPollAttempts = 120; // 最多尝试 120 次（60 秒）
              const pollInterval = 500; // 每 500ms 检查一次

              const pollForDanmakuPlugin = () => {
                const pluginDanmuku = danmakuPluginRef.current?.option?.danmuku;
                if (
                  danmakuPluginRef.current &&
                  Array.isArray(pluginDanmuku) &&
                  pluginDanmuku.length > 0
                ) {
                  // 弹幕插件已准备好且有真实数据
                  updateHeatmapData();
                  return; // 成功，停止轮询
                }

                pollAttempts++;
                if (pollAttempts < maxPollAttempts) {
                  // 继续轮询
                  setTimeout(pollForDanmakuPlugin, pollInterval);
                }
              };

              // 开始轮询
              setTimeout(pollForDanmakuPlugin, 500);

              // 清理
              return () => {
                clearInterval(visibilityInterval);
                window.removeEventListener('resize', resizeHandler);
                if (progressResizeObserver) {
                  progressResizeObserver.disconnect();
                }
              };
            },
          });
        }

        artPlayerRef.current.on('video:loadedmetadata', () => {
          mediaReadyRef.current = true;
          // 投的時候這裡還沒載入，載入後會自己播；電視等一下就接手了
          if (waitingTVRef.current) {
            artPlayerRef.current.once('video:canplay', () =>
              artPlayerRef.current?.pause()
            );
          }
        });

        // 监听视频可播放事件，这时恢复播放进度更可靠
        artPlayerRef.current.on('video:canplay', () => {
          let restoredResumeTime = false;

          // 若存在需要恢复的播放进度，则跳转
          if (resumeTimeRef.current && resumeTimeRef.current > 0) {
            try {
              const duration = artPlayerRef.current.duration || 0;
              let target = resumeTimeRef.current;
              if (duration && target >= duration - 2) {
                target = Math.max(0, duration - 5);
              }
              artPlayerRef.current.currentTime = target;
              restoredResumeTime = true;
              console.log('成功恢复播放进度到:', resumeTimeRef.current);
            } catch (err) {
              console.warn('恢复播放进度失败:', err);
            }
          }
          resumeTimeRef.current = null;

          const shouldResumePlaying =
            resumePlayingAfterHlsModeSwitchRef.current;
          resumePlayingAfterHlsModeSwitchRef.current = null;
          if (shouldResumePlaying === false) {
            artPlayerRef.current.pause();
          } else if (shouldResumePlaying === true) {
            Promise.resolve(artPlayerRef.current.play()).catch((error) => {
              console.warn('[Harmony HLS] 恢复播放失败:', error);
            });
          }

          schedulePlayerTimeout(() => {
            if (!artPlayerRef.current) {
              return;
            }

            const restorePlaybackRate = () => {
              if (!artPlayerRef.current) {
                return;
              }

              // 观影室房员恢复到房主同步的倍速，其他人恢复到记忆倍速
              const targetRate =
                getRoomRemotePlaybackRate() ?? lastPlaybackRateRef.current;
              if (
                Math.abs(artPlayerRef.current.playbackRate - targetRate) >
                  0.01 &&
                isWebkit
              ) {
                artPlayerRef.current.playbackRate = targetRate;
              }
            };

            if (
              Math.abs(artPlayerRef.current.volume - lastVolumeRef.current) > 0.01
            ) {
              artPlayerRef.current.volume = lastVolumeRef.current;
            }

            // Safari 在 seek 刚发生时立刻恢复 3x，容易卡进持续 seeking 状态。
            // 这里等 seek 稳定后再恢复倍速，避免恢复进度和变速互相打架。
            if (restoredResumeTime && isWebkit && artPlayerRef.current?.video) {
              const video = artPlayerRef.current.video as HTMLVideoElement;
              const applyRateAfterSeek = () => {
                restorePlaybackRate();
              };

              if (video.seeking) {
                const handleSeeked = () => {
                  clearTrackedTimeout(seekedTimeout);
                  applyRateAfterSeek();
                };
                const seekedTimeout = schedulePlayerTimeout(() => {
                  video.removeEventListener('seeked', handleSeeked);
                  applyRateAfterSeek();
                }, 300);

                video.addEventListener(
                  'seeked',
                  handleSeeked,
                  { once: true }
                );
              } else {
                restorePlaybackRate();
              }
            } else {
              restorePlaybackRate();
            }
            syncPlaybackPitch();
            artPlayerRef.current.notice.show = '';
          }, 0);

          // 旧播放器的就绪事件不能清除正在展示的换源失败提示。
          if (!videoErrorRetryRef.current) {
            setIsVideoLoading(false);
            setVideoError(null);
            setCorsFailedUrl(null);
            failedSourcesRef.current.clear();
            if (switchedToastRef.current) {
              toast(switchedToastRef.current);
              switchedToastRef.current = '';
            }
          }
        });

        // 监听视频播放事件，检查是否需要显示播放记录跳转按钮
        artPlayerRef.current.on('video:playing', () => {
          // 检查是否需要显示播放记录跳转按钮
          // 条件：当前播放时间 < 10秒 且 播放记录时间 > 10秒
          const checkPlayRecordJump = async () => {
            try {
              // 短剧不显示"上次播放到"提示（短剧单集太短，提示意义不大）
              if (searchParams.get('duanju') === '1') {
                playRecordJumpInitialCheckRef.current = false;
                return;
              }

              // 仅在进入播放后的首次检查时处理，避免本次会话新生成的记录触发恢复按钮
              if (!playRecordJumpInitialCheckRef.current) {
                return;
              }

              // 如果用户已经关闭过跳转按钮，不再显示
              if (playRecordJumpDismissedRef.current) {
                return;
              }

              const currentTime = artPlayerRef.current?.currentTime || 0;

              // 如果当前播放时间已经大于等于10秒，不显示跳转按钮
              if (currentTime >= 10) {
                // 标记已经进行过首次检查，避免切集后再显示
                playRecordJumpInitialCheckRef.current = false;
                return;
              }

              // 获取播放记录
              const allRecords = await getAllPlayRecords();
              const key = generateStorageKey(
                currentSourceRef.current,
                currentIdRef.current
              );
              const record = allRecords[key];

              if (record) {
                const recordIndex = record.index - 1;
                const recordTime = resumeSpot(record).at;

                // 检查是否是当前集数且播放记录时间大于10秒且当前时间小于10秒
                if (
                  recordIndex === currentEpisodeIndexRef.current &&
                  recordTime > 10 &&
                  currentTime < 10
                ) {
                  setResumeAt(recordTime);
                }
              }
              // 有沒有紀錄、要不要顯示，都只檢查這一次
              playRecordJumpInitialCheckRef.current = false;
            } catch (err) {
              console.error('[PlayRecordJump] 检查播放记录失败:', err);
              // 即使出错也标记为已检查过
              playRecordJumpInitialCheckRef.current = false;
            }
          };

          // 延迟检查，确保播放器已经稳定
          setTimeout(checkPlayRecordJump, 500);
        });

        // 短剧单集常不足90秒，跳过防广告误判。上游 v227 起短剧网址不再带 duanju=1，
        // 再用播放记录 is_duanju 同一套分类名判断
        const isDuanjuPlayback = () =>
          searchParams.get('duanju') === '1' ||
          isDuanjuTypeName(
            detailRef.current?.type_name || detailRef.current?.class || ''
          );

        // 监听视频时间更新事件，实现跳过片头片尾
        artPlayerRef.current.on('video:timeupdate', () => {
          if (!skipConfigRef.current.enable) return;

          const currentTime = artPlayerRef.current.currentTime || 0;
          const duration = artPlayerRef.current.duration || 0;
          const now = Date.now();

          // 限制跳过检查频率为1.5秒一次
          if (now - lastSkipCheckRef.current < 1500) return;
          lastSkipCheckRef.current = now;

          // 跳过片头
          if (
            skipConfigRef.current.intro_time > 0 &&
            currentTime < skipConfigRef.current.intro_time
          ) {
            artPlayerRef.current.currentTime = skipConfigRef.current.intro_time;
            artPlayerRef.current.notice.show = '跳過片頭了';
          }

          // 跳过片尾。才播幾十秒就到片尾的多半是廣告，跳了會一路跳到最後一集
          if (
            skipConfigRef.current.outro_time < 0 &&
            duration > 0 &&
            currentTime >
            artPlayerRef.current.duration + skipConfigRef.current.outro_time &&
            (isDuanjuPlayback() || !isTooShort(currentTime))
          ) {
            if (
              currentEpisodeIndexRef.current <
                (detailRef.current?.episodes?.length || 1) - 1 &&
              !isDubSet(detailRef.current?.episodes_titles)
            ) {
              handleNextEpisode();
            } else {
              artPlayerRef.current.pause();
            }
            artPlayerRef.current.notice.show = '跳過片尾了';
          }
        });

        artPlayerRef.current.on('error', (err: any) => {
          console.error('播放器错误:', err);
          // CORS 回退（单文件直链/网盘挂载原生 HLS）：乐观设置的 crossOrigin 在
          // 无 ACAO 的 CDN 上首次播放即失败，去掉 crossOrigin 以 no-cors 重试一次。
          // 必须放在 currentTime 守卫与 HLS 分流之前，覆盖原生 HLS 的 m3u8 失败。
          {
            const fallbackVideo = artPlayerRef.current
              ?.video as HTMLVideoElement | undefined;
            if (
              fallbackVideo &&
              (artPlayerRef.current?.currentTime || 0) === 0 &&
              fallbackVideo.crossOrigin === 'anonymous' &&
              !mediaCorsFallbackRef.current &&
              (videoMediaTypeRef.current === 'file' ||
                isNetdiskNativeHlsActive(currentSourceRef.current))
            ) {
              mediaCorsFallbackRef.current = true;
              console.warn(
                '[play] CORS 模式播放失败，回退 no-cors（无扩展/无 ACAO 的 CDN）'
              );
              try {
                fallbackVideo.crossOrigin = null;
              } catch {
                // ignore
              }
              const fallbackUrl =
                artPlayerRef.current?.option?.url || videoUrl;
              ensureVideoSource(fallbackVideo, fallbackUrl);
              fallbackVideo.load();
              try {
                const playPromise = fallbackVideo.play();
                if (playPromise && typeof playPromise.catch === 'function') {
                  playPromise.catch(() => undefined);
                }
              } catch {
                // ignore
              }
              return;
            }
          }
          // 如果已经成功播放过一段时间，忽略后续错误（可能是短暂网络波动）
          if (artPlayerRef.current && artPlayerRef.current.currentTime > 0) {
            return;
          }
          // 原生 <video> 播放失败（非 HLS.js 管理的场景，如无后缀的直链）
          // 需要触发播放失败 UI，否则会永远卡在"加载中"
          const currentUrl = artPlayerRef.current?.option?.url || videoUrl;
          const isUsingHls = currentUrl.includes('/api/proxy-m3u8') || currentUrl.includes('/api/proxy/vod/m3u8') || currentUrl.toLowerCase().includes('.m3u8') || currentUrl.toLowerCase().includes('.m3u');
          if (!isUsingHls) {
            // 非 HLS 场景下的原生视频错误，显示错误 UI
            if (proxyAttemptedRef.current) {
              // 代理已经尝试过（走了 415→直连 的路径），直连也失败了，不再提供代理按钮
              setVideoError('這種影片格式瀏覽器播不出來。');
            } else if (currentSourceRef.current === 'directplay' && !currentUrl.includes('/api/proxy-m3u8')) {
              setCorsFailedUrl(currentUrl);
              setVideoError('對方沒有回應，或不讓別的網站直接播。');
            } else {
              setVideoError('影片讀不出來。');
            }
          }
        });

        // 监听视频播放结束事件，自动播放下一集（房员禁用）
        artPlayerRef.current.on('video:ended', () => {
          const currentTime = artPlayerRef.current?.currentTime || 0;
          const duration = artPlayerRef.current?.duration || 0;

          if (
            !isDuanjuPlayback() &&
            shouldBlockSuspiciousAutoNext(currentTime, duration)
          ) {
            console.warn('[PlayPage] Blocked suspicious early auto-next', {
              currentTime,
              duration,
              source: currentSourceRef.current,
              id: currentIdRef.current,
            });
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = '這個來源好像只播了廣告就結束，先不自動接下一集';
            }
            return;
          }

          // 房员禁用自动播放下一集
          if (playSync.shouldDisableControls) {
            console.log('[PlayPage] Member cannot auto-play next episode');
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = '等房主換下一集';
            }
            return;
          }

          const d = detailRef.current;
          const idx = currentEpisodeIndexRef.current;

          if (!d || !d.episodes || idx >= d.episodes.length - 1) {
            return;
          }
          // 後面那個檔是另一種配音，不是下一集
          if (isDubSet(d.episodes_titles)) return;

          // 查找下一个未被过滤的集数
          let nextIdx = idx + 1;
          while (nextIdx < d.episodes.length) {
            const episodeTitle = d.episodes_titles?.[nextIdx];
            const isFiltered = episodeTitle && isEpisodeFilteredByTitle(episodeTitle);

            if (!isFiltered) {
              setTimeout(() => {
                setCurrentEpisodeIndex(nextIdx);
              }, 1000);
              return;
            }
            nextIdx++;
          }

          // 所有后续集数都被屏蔽
          if (artPlayerRef.current) {
            artPlayerRef.current.notice.show = '後面的集數都被你藏起來了';
          }
        });

        artPlayerRef.current.on('video:timeupdate', () => {
          const now = Date.now();
          let interval = 5000;
          if (process.env.NEXT_PUBLIC_STORAGE_TYPE === 'upstash') {
            interval = 20000;
          }
          if (now - lastSaveTimeRef.current > interval) {
            saveCurrentPlayProgress();
            lastSaveTimeRef.current = now;
          }

          // 下集预缓冲逻辑
          const nextEpisodePreCacheEnabled = typeof window !== 'undefined'
            ? localStorage.getItem('nextEpisodePreCache') === 'true'
            : false;

          if (nextEpisodePreCacheEnabled) {
            const currentTime = artPlayerRef.current?.currentTime || 0;
            const duration = artPlayerRef.current?.duration || 0;
            const progress = duration > 0 ? currentTime / duration : 0;

            // 检查是否已经到达90%播放进度
            if (duration > 0 && progress >= 0.9 && !nextEpisodePreCacheTriggeredRef.current) {
              // 标记已触发，防止重复执行
              nextEpisodePreCacheTriggeredRef.current = true;

              // 获取下一集信息
              const currentIdx = currentEpisodeIndexRef.current;
              const episodes = detailRef.current?.episodes;

              if (!episodes || currentIdx >= episodes.length - 1) {
                return;
              }

              const nextEpisodeIndex = currentIdx + 1;
              const nextEpisodeUrl = episodes[nextEpisodeIndex];

              if (!nextEpisodeUrl) {
                return;
              }

              // 使用 fetch 预加载资源，利用浏览器缓存
              const preloadNextEpisode = async () => {
                try {
                  // 判断是否是m3u8流
                  if (nextEpisodeUrl.includes('.m3u8') || nextEpisodeUrl.includes('m3u8')) {
                    // 1. 先fetch m3u8文件
                    const m3u8Response = await fetch(nextEpisodeUrl);
                    const m3u8Text = await m3u8Response.text();

                    // 2. 解析m3u8，提取ts分片URL
                    const lines = m3u8Text.split('\n');
                    const tsUrls: string[] = [];
                    const baseUrl = nextEpisodeUrl.substring(0, nextEpisodeUrl.lastIndexOf('/') + 1);

                    for (const line of lines) {
                      const trimmedLine = line.trim();
                      // 跳过注释和空行
                      if (!trimmedLine || trimmedLine.startsWith('#')) {
                        continue;
                      }
                      // 构建完整的ts URL
                      const tsUrl = trimmedLine.startsWith('http')
                        ? trimmedLine
                        : baseUrl + trimmedLine;
                      tsUrls.push(tsUrl);
                    }

                    // 3. 预加载前20个ts分片
                    const maxFragmentsToPreload = Math.min(20, tsUrls.length);

                    for (let i = 0; i < maxFragmentsToPreload; i++) {
                      try {
                        await fetch(tsUrls[i]);
                      } catch (err) {
                        // 静默处理分片加载失败
                      }
                    }
                  }
                } catch (error) {
                  // 静默处理预缓冲失败
                }
              };

              // 异步执行预缓冲
              preloadNextEpisode();
            }
          }

          // 下集弹幕预加载逻辑
          const nextEpisodeDanmakuPreloadEnabled = typeof window !== 'undefined'
            ? localStorage.getItem('nextEpisodeDanmakuPreload') === 'true'
            : false;

          if (nextEpisodeDanmakuPreloadEnabled) {
            const currentTime = artPlayerRef.current?.currentTime || 0;
            const duration = artPlayerRef.current?.duration || 0;
            const progress = duration > 0 ? currentTime / duration : 0;

            // 检查是否已经到达90%播放进度
            if (duration > 0 && progress >= 0.9 && !nextEpisodeDanmakuPreloadTriggeredRef.current) {
              // 标记已触发，防止重复执行
              nextEpisodeDanmakuPreloadTriggeredRef.current = true;

              // 异步执行弹幕预加载
              preloadNextEpisodeDanmaku();
            }
          }
        });

        activeHarmonyHlsPlaybackModeRef.current = canToggleNativeHls
          ? harmonyHlsPlaybackMode
          : 'hlsjs';
        activeNativeHlsAdBlockRef.current = nativeHlsAdBlockEnabled;
        activeNetdiskHlsPlaybackModeRef.current = isNetdiskMountSource(
          currentSourceRef.current
        )
          ? netdiskHlsPlaybackMode
          : null;

        if (artPlayerRef.current?.video) {
          const exposedVideoUrl =
            isNetdiskNativeHlsActive(currentSourceRef.current)
              ? videoUrl
              : canToggleNativeHls && harmonyHlsPlaybackMode === 'native'
                ? buildNativeHlsPlaybackUrl(videoUrl)
                : videoUrl;
          ensureVideoSource(
            artPlayerRef.current.video as HTMLVideoElement,
            exposedVideoUrl
          );
        }
      } catch (err) {
        console.error('创建播放器失败:', err);
        videoErrorRetryRef.current = async () => window.location.reload();
        setVideoError('播放器沒有打開。');
      }
    };

    // 调用异步初始化函数
    initPlayer();
  }, [
    videoUrl,
    loading,
    blockAdEnabled,
    harmonyHlsPlaybackMode,
    nativeHlsAdBlockEnabled,
    netdiskHlsPlaybackMode,
    playbackTokenVersion,
    Boolean(onTV),
  ]);

  // 当组件卸载时清理定时器、Wake Lock 和播放器资源
  useEffect(() => {
    return () => {
      // 清理定时器
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
      }

      // 释放 Wake Lock
      releaseWakeLock();

      // 清理Anime4K
      cleanupAnime4K();

      // 销毁播放器实例
      cleanupPlayer();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 畫面
  // ---------------------------------------------------------------------------
  useLayer(isWebFullscreen, () => {
    if (artPlayerRef.current) artPlayerRef.current.fullscreenWeb = false;
  });

  // 換了集、來源、線路，或播放器重建過，上次看到的秒數和換到一半的清晰度都不算了
  useEffect(() => {
    setResumeAt(null);
    qualityFailedRef.current = null;
    qualityBaseRef.current = null;
  }, [currentEpisodeIndex, videoUrl, playerArt]);

  useEffect(() => {
    if (videoError) qualityFailedRef.current?.();
  }, [videoError]);

  /** 頁面上是哪一集 */
  const spot = spotOf(detail, currentEpisodeIndex);
  /** 投過去從第幾秒開始 */
  const castStart = () => {
    // 同一集換來源、換線路，接電視現在的地方
    if (onTV?.now?.index === currentEpisodeIndex + 1) {
      return finished ? 0 : castAt(onTV);
    }
    return mediaReadyRef.current
      ? currentSpot().at
      : (resumeTimeRef.current ?? 0);
  };
  /** 交給電視播的這一集。電視讀不到這個來源就是 null */
  const castMedia = () => {
    const url = castUrl(
      [
        detail?.episodes?.[currentEpisodeIndex],
        videoFor === spot ? videoUrl : '',
      ],
      window.location.origin
    );
    if (!url) return null;
    const key = generateStorageKey(currentSource, currentId);
    const record = keepMarks(
      playRecordBase(),
      getCachedPlayRecordsSnapshot()[key]
    );
    const titles = detail?.episodes_titles ?? [];
    const media: Omit<CastMedia, 'id'> = {
      // 這個來源集數不夠、先看別集的，不能蓋掉原本看到哪
      key: keptSpotRef.current ? '' : key,
      source: currentSource,
      url,
      hls: videoMediaTypeRef.current
        ? videoMediaTypeRef.current === 'hls'
        : looksHls(url),
      adblock: blockAdEnabled,
      episode: episodeText,
      start: castStart(),
      record,
      // 後面的檔是另一種配音就不是下一集
      nexts:
        keptSpotRef.current || isDubSet(titles)
          ? []
          : castNexts(
              detail?.episodes ?? [],
              currentEpisodeIndex,
              window.location.origin,
              (index) =>
                Boolean(titles[index]) &&
                isEpisodeFilteredByTitle(titles[index]),
              episodeTextOf
            ),
      short: searchParams.get('duanju') === '1' || record.is_duanju,
    };
    return { spot, media };
  };
  /** 頁面上的這一集送到正在遙控的那台 */
  const followTV = async () => {
    const sent = await tv.follow();
    if (!sent) return;
    switchedToastRef.current = '';
    await moveRecord(sent);
  };
  /** 換到這一集了，把原本來源的紀錄搬過去 */
  const moveRecord = async (to: string) => {
    const kept = castMoveRef.current;
    if (kept?.spot !== to) return;
    castMoveRef.current = null;
    await kept.move();
  };

  // 換來源、停止投放之後都從這裡接，要一直是電視的秒數
  useEffect(() => {
    if (onTV?.now && onTV.spot === spot) {
      resumeTimeRef.current = finished ? 0 : castAt(onTV);
      // 換了來源、在這裡還沒播出來就投到電視：電視播出來也算
      if (
        movingRef.current &&
        !onTV.now.by &&
        onTV.now.id === onTV.id &&
        onTV.now.status === 'playing'
      ) {
        void saveSpot(castAt(onTV), onTV.now.duration);
      }
    }
  }, [onTV]);
  // 電視自己接到下一集了：頁面跟過去，不用再叫它換
  useEffect(() => {
    const index = (onTV?.now?.index ?? 0) - 1;
    if (
      onTV?.spot !== spot ||
      onTV.now?.id !== onTV.id ||
      index <= currentEpisodeIndex ||
      !detail?.episodes[index]
    ) {
      return;
    }
    suppressPlayRecordJumpOnNextEpisodeChangeRef.current = true;
    setVideoError(null);
    setCurrentEpisodeIndex(index);
    tv.sync(spotOf(detail, index));
  }, [spot, onTV?.now?.index]);

  /** 已經叫電視換到這一集了。網址晚一步解出來的時候不要再叫一次 */
  const askedSpotRef = useRef('');
  // 換到一半又換回來，電視收下的會和這裡不同，所以電視換了也要再對一次
  useEffect(() => {
    if (!onTV || onTV.spot === spot) askedSpotRef.current = '';
    else if (askedSpotRef.current === spot) return;
    else if (!tvFollows) tv.leave();
    else if (castMedia()) {
      askedSpotRef.current = spot;
      void followTV();
    }
    // 要先解出網址的來源，解出來才知道電視能不能播
    else if (videoFor === spot) {
      tv.fail('這個來源的影片電視讀不到，換一個來源。');
    }
  }, [spot, videoFor, onTV?.spot]);

  const inRoom = playSync.isInRoom;
  const room = watchRoomContext?.currentRoom;
  /** 跟著房主看：不能換集、換來源、改倍速 */
  const guest = playSync.shouldDisableControls;
  const series = totalEpisodes > 1;
  const title = videoTitle || detail?.title || searchTitle || '播放';

  const episodeTextOf = (index: number) => {
    const number = episodeLabel(detail?.episodes_titles?.[index], index + 1);
    // 預告、花絮沒有集號，直接用原本的標題
    return [
      /^\d/.test(number) ? `第 ${number} 集` : number,
      richEpisodeNames?.[index]?.trim(),
    ]
      .filter(Boolean)
      .join('　');
  };
  const episodeText = series ? episodeTextOf(currentEpisodeIndex) : '';

  const known = (text?: string) => (text && text !== '未知' ? text : '');
  const quality = known(currentSourceVideoInfo?.quality);
  const sourceText = playbackSourceBadge
    ? '播下載好的檔案'
    : [detail?.source_name, quality].filter(Boolean).join('　');

  const year =
    doubanYear || netdiskTMDBMeta?.year || detail?.year || videoYear;
  const kind = Array.from(
    new Set([detail?.class, detail?.type_name].filter(Boolean))
  ).join('　');
  const status = getSeriesStatus(detail);
  const desc = [
    doubanCardSubtitle,
    netdiskTMDBMeta?.desc || correctedDesc || detail?.desc,
  ]
    .filter(Boolean)
    .join('\n\n');

  const findAgain = searchHref(searchTitle || title);

  // 指定的來源拿不到，其他的也找完了還是沒有
  const nothing =
    error === 'none' ||
    (error === 'source' &&
      !backgroundSourcesLoading &&
      availableSources.length === 0);
  const nearFilms = fallbackRecommendations.filter(({ near }) => near);
  const otherFilms = fallbackRecommendations.filter(({ near }) => !near);
  const blank = nothing || (error !== null && error !== 'source');
  const broken =
    !loading &&
    !blank &&
    (error === 'source' ||
      Boolean(videoError) ||
      Boolean(detail && !detail.episodes?.length));

  const retry = () => {
    if (error === 'source') {
      window.location.reload();
      return;
    }
    if (videoErrorRetryRef.current) {
      void videoErrorRetryRef.current();
      return;
    }
    setVideoError(null);
    setIsVideoLoading(true);
    if (artPlayerRef.current) artPlayerRef.current.url = videoUrl;
  };

  const canRelay =
    !proxyAttemptedRef.current &&
    Boolean(
      corsFailedUrl ||
        (isDirectPlay && videoUrl && !videoUrl.includes('/api/proxy-m3u8'))
    );
  const relay = () => {
    const originalUrl = corsFailedUrl || videoUrl;
    addDirectplayProxyDomain(originalUrl);
    videoErrorRetryRef.current = null;
    setVideoError(null);
    setCorsFailedUrl(null);
    setIsVideoLoading(true);
    proxyAttemptedRef.current = true;
    const tokenParam = proxyToken
      ? `&token=${encodeURIComponent(proxyToken)}`
      : '';
    setVideoUrl(
      `/api/proxy-m3u8?url=${encodeURIComponent(originalUrl)}&source=directplay${tokenParam}`
    );
  };

  let notice: ReactNode = null;
  if (onTV && !loading) {
    notice = (
      <CastRemote
        tv={tv}
        casting={onTV}
        finished={finished}
        moving={onTV.spot !== spot}
        problem={videoError || tv.error}
        onRetry={videoError ? retry : () => void followTV()}
        onPrev={currentEpisodeIndex > 0 ? handlePreviousEpisode : undefined}
        onNext={
          currentEpisodeIndex < totalEpisodes - 1
            ? handleNextEpisode
            : undefined
        }
        onHere={() => {
          setVideoError(null);
          setVideoLoadingStage('initing');
          setIsVideoLoading(true);
          tv.leave();
          // 電視還沒換過去就回這裡看：改等這裡播出來再搬
          if (castMoveRef.current?.spot === spot) {
            movingRef.current = castMoveRef.current.from;
            castMoveRef.current = null;
            keepSpot(null);
          }
        }}
      />
    );
  } else if (loading) {
    notice =
      loadingStage === 'preferring' ? (
        <PlayerNotice title='正在找最快的來源'>
          {testing && (
            <>
              已經試了 <span className='ui-num'>{testing.done}</span> 個，共{' '}
              <span className='ui-num'>{testing.total}</span> 個，
            </>
          )}
          選好就自動開始播。
        </PlayerNotice>
      ) : loadingStage === 'searching' ? (
        <PlayerNotice title='正在找哪裡有這部片'>
          每個來源都會問一遍，找到就開始播。
        </PlayerNotice>
      ) : loadingStage === 'renaming' ? (
        <PlayerNotice title='換別的譯名再找一次'>
          沒有一模一樣的片名，各個來源的譯名常常不一樣。
        </PlayerNotice>
      ) : (
        <PlayerNotice title='正在打開影片' />
      );
  } else if (broken && isDirectPlay) {
    notice = (
      <PlayerNotice
        bad
        title='這個網址播不出來'
        acts={
          <>
            {canRelay && (
              <Btn kind='p' icon={RefreshCw} onClick={relay}>
                改由網站轉接
              </Btn>
            )}
            <Btn onClick={retry}>重試</Btn>
          </>
        }
      >
        {canRelay ? (
          <>
            對方不讓別的網站直接播。
            <br />
            改由這個網站轉接，通常就能看。
          </>
        ) : (
          `${videoError}確認網址還能用，或換別的網址。`
        )}
      </PlayerNotice>
    );
  } else if (broken) {
    const next = guest
      ? undefined
      : findNextSource({
          sources: availableSources,
          source: currentSource,
          id: currentId,
          episodeIndex: currentEpisodeIndex,
          dub: dubPlaying(detail ?? { title: videoTitle }, currentEpisodeIndex),
          playing: detail?.episodes_titles,
          tests: precomputedVideoInfo,
          failed: failedSourcesRef.current,
        });
    const searching = sourceSearchLoading || backgroundSourcesLoading;
    const at = artPlayerRef.current?.currentTime || resumeTimeRef.current || 0;
    const reason =
      videoError || (error === 'source' ? '' : '這個來源沒有可以播的集數。');
    let advice: ReactNode = '等一下再試，或用片名重新搜尋。';
    if (next && at > 10) {
      advice = (
        <>
          換一個來源，會從剛剛的 <span className='ui-num'>{clock(at)}</span>{' '}
          接著播。
        </>
      );
    } else if (next) advice = '換一個來源就能看。';
    else if (guest) advice = '等房主換一個來源，你會跟著換。';
    else if (searching) advice = '還在找別的來源，找到就可以換。';
    else if (availableSources.length > 1)
      advice = '沒有配音一樣的來源了，要換別種的，到「換來源」自己選。';
    notice = (
      <PlayerNotice
        bad
        title='這個來源現在連不上'
        acts={
          <>
            {next && (
              <Btn
                kind='p'
                icon={Replace}
                onClick={() => {
                  const { item, line, file } = next;
                  failedSourcesRef.current.add(
                    buildSourceTestKey(currentSource, currentId)
                  );
                  handleSourceChange(item.source, item.id, item.title, line, file);
                }}
              >
                換下一個來源
              </Btn>
            )}
            <Btn onClick={retry}>重試</Btn>
            {!next && !guest && !searching && (
              <Btn icon={Search} href={findAgain}>
                用片名重新搜尋
              </Btn>
            )}
          </>
        }
      >
        {reason}
        {advice}
      </PlayerNotice>
    );
  } else if (!blank && isVideoLoading) {
    notice = (
      <PlayerNotice
        title={
          videoLoadingStage === 'sourceChanging'
            ? '正在換來源'
            : videoLoadingStage === 'episodeChanging'
              ? '正在換集'
              : '正在打開影片'
        }
      />
    );
  }
  // 全螢幕時只有播放器裡面的東西看得到
  const inPlayer = Boolean(
    playerArt && (isWebFullscreen || isNativeFullscreen)
  );

  const openSources = () => {
    setIsEpisodeSelectorCollapsed(false);
    setTab('sources');
  };
  const openChat = () => {
    setIsEpisodeSelectorCollapsed(false);
    setTab('chat');
  };
  const openDetail = () => {
    setHasOpenedDetailPanel(true);
    setPanel('detail');
  };

  const showDanmaku = (shown: boolean) => {
    danmakuDisplayStateRef.current = shown;
    setDanmakuShown(shown);
    saveDanmakuDisplayState(shown);
    if (shown) danmakuPluginRef.current?.show();
    else danmakuPluginRef.current?.hide();
  };
  const changeDanmakuLook = (patch: Partial<DanmakuSettings>) => {
    const next = { ...danmakuSettingsRef.current, ...patch };
    // 外掛套用時會拿這幾份再合併一次，要先寫好
    danmakuSettingsRef.current = next;
    setDanmakuSettings(next);
    saveDanmakuSettings(next);
    artPlayerRef.current?.storage.set('danmaku_settings', next);
    danmakuPluginRef.current?.config({
      speed: next.speed,
      opacity: next.opacity,
      fontSize: next.fontSize,
      margin: [next.marginTop, next.marginBottom],
      synchronousPlayback: next.synchronousPlayback,
      modes: next.modes,
      antiOverlap: next.antiOverlap,
    });
    // 外掛靠這幾個標記藏彈幕，但只有剛建立時會寫
    const flags = artPlayerRef.current?.template.$player.dataset;
    ([0, 1, 2] as const).forEach((mode) => {
      if (flags) flags[`danmukuMode${mode}`] = `${next.modes.includes(mode)}`;
    });
  };

  /** 換不過去就回到原本的清晰度和秒數；回傳有沒有換成功 */
  const changeQuality = async (url: string) => {
    const art = artPlayerRef.current;
    if (!art) return false;
    const base: NonNullable<typeof qualityBaseRef.current> =
      (qualityBaseRef.current ??= {
        url: art.option.url,
        at: art.currentTime,
        playing: art.playing,
      });
    const stopped = new Promise<'hls'>((resolve) => {
      qualityFailedRef.current = () => resolve('hls');
    });
    const mine = qualityFailedRef.current;
    const failed = await Promise.race([
      art.switchQuality(url).then(
        () => null,
        () => 'file' as const
      ),
      stopped,
    ]);
    // 等的時候又換了集、來源或別的清晰度，這次就不用管了
    if (qualityFailedRef.current !== mine) return true;
    qualityFailedRef.current = null;
    if (!failed) {
      qualityBaseRef.current = null;
      return true;
    }
    // 換成檔案的，播放器一秒後會自己用這個網址重新連
    art.option.url = base.url;
    if (failed === 'hls') {
      setVideoError(null);
      art.url = base.url;
    }
    // 還沒讀到影片時設的是「從哪裡開始」；不先設，重新連的時候會被當成播不出來
    art.video.currentTime = base.at;
    const goBack = () => {
      if (qualityBaseRef.current !== base) return;
      art.currentTime = base.at;
      if (base.playing) art.play().catch(() => undefined);
    };
    base.goBack = goBack;
    // 換回來之後，播放器一秒後可能又自己連一次，那次也要回到同一秒
    art.on('video:loadedmetadata', goBack);
    window.setTimeout(() => {
      art.off('video:loadedmetadata', goBack);
      // 這幾秒又換了別的清晰度，就等那一次結束
      if (
        qualityBaseRef.current === base &&
        base.goBack === goBack &&
        !qualityFailedRef.current
      ) {
        qualityBaseRef.current = null;
      }
    }, 3000);
    toast('這個清晰度播不出來，換回原本的了', { bad: true });
    return false;
  };
  const changeDanmakuRules = (config: DanmakuFilterConfig) => {
    setDanmakuFilterConfig(config);
    danmakuFilterConfigRef.current = config;
    lastLoadedEpisodeIndexForDanmakuRef.current = null;
    void loadDanmakuForEpisode(currentEpisodeIndex);
  };

  const toggleBlockAd = () => {
    const next = !blockAdEnabled;
    localStorage.setItem('enable_blockad', String(next));
    // 過濾廣告是讀影片時做的，要重建播放器才會套用
    const art = artPlayerRef.current;
    if (art) {
      resumeTimeRef.current = art.currentTime;
      art.video.hls?.destroy();
      art.destroy();
      artPlayerRef.current = null;
    }
    setBlockAdEnabled(next);
  };

  let nativeHls: { on: boolean; onChange: (on: boolean) => void } | undefined;
  if (isHlsPlaybackUrl(videoUrl)) {
    if (canToggleNativeHls) {
      nativeHls = {
        on: harmonyHlsPlaybackMode === 'native',
        onChange: (on) => switchHarmonyHlsPlaybackMode(on ? 'native' : 'hlsjs'),
      };
    } else if (isNetdiskMountSource(currentSource) && supportsNativeHls) {
      nativeHls = {
        on: netdiskHlsPlaybackMode === 'native',
        onChange: (on) => switchNetdiskHlsPlaybackMode(on ? 'native' : 'hlsjs'),
      };
    }
  }

  const copyVideoUrl = async () => {
    const url = await getShareUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast('網址複製好了');
    } catch {
      toast('這個瀏覽器不能自動複製，換一個瀏覽器再試', { bad: true });
    }
  };

  const saveShot = async (art: Artplayer) => {
    try {
      await art.screenshot(`${title} ${clock(art.currentTime)}`);
      toast('圖片存好了');
    } catch {
      toast('這個來源不讓人存圖，換一個來源再試', { bad: true });
    }
  };

  const openPip = () => {
    if (isIOSStandaloneWebApp()) return () => setPanel('safari');
    if (!playerArt || !supportsProgrammaticPictureInPicture()) return undefined;
    return () => {
      playerArt.pip = true;
    };
  };

  const canGoVertical =
    currentSource &&
    currentId &&
    !duanjuVerticalDisabled &&
    !room &&
    isDuanjuTypeName(detail?.type_name || detail?.class || '');
  const goVertical = () => {
    saveCurrentPlayProgress();
    const params = new URLSearchParams({
      source: currentSource,
      id: currentId,
      title,
    });
    if (videoYear || detail?.year) {
      params.set('year', videoYear || detail?.year || '');
    }
    if (fileName) params.set('fileName', fileName);
    router.push(`/duanju/play?${params}`);
  };

  const showSubtitle = async (show: () => void | Promise<void>) => {
    try {
      await show();
    } catch (reason) {
      console.warn('[Subtitle] 切换字幕失败:', reason);
      toast('字幕放不出來，換另一份試試', { bad: true });
    }
  };
  const subtitles = [
    { label: SUBTITLE_OFF, show: closeSubtitle },
    ...(
      (detail?.subtitles?.[currentEpisodeIndex] ?? []) as SourceSubtitleItem[]
    ).map((item) => ({
      label: item.label,
      show: () => switchSourceSubtitle(item),
    })),
  ];
  const custom = customSubtitleRef.current;
  if (custom?.episodeIndex === currentEpisodeIndex) {
    const label = customSubtitleLabel(custom.name);
    subtitles.push({
      label,
      show: () => {
        if (custom.binaryContent) {
          return switchBitsubSubtitle({ content: custom.binaryContent }, label);
        }
        if (custom.content) return switchAdvancedSubtitle(custom.content, label);
        return switchSubtitle(custom.url || '', label);
      },
    });
  }

  const changeSource: typeof handleSourceChange = async (
    source,
    id,
    name,
    line,
    file
  ) => {
    if (guest || pickWhileWaiting(source, id, line, file)) return;
    await handleSourceChange(source, id, name, line, file);
  };
  const fillBridgeDetail = (filled: SearchResult) => {
    // 目前就是這個來源：把線路和集數補進來。已經有線路就不動，
    // 不然補回來的第一條會蓋掉網址或紀錄裡選的那一條
    setDetail((prev) =>
      prev &&
      prev.source === filled.source &&
      prev.id === filled.id &&
      getTVBoxBridgeLines(prev).length === 0
        ? {
            ...prev,
            episodes: filled.episodes?.length ? filled.episodes : prev.episodes,
            episodes_titles: filled.episodes_titles?.length
              ? filled.episodes_titles
              : prev.episodes_titles,
            lines: filled.lines,
            activeLine: filled.activeLine ?? prev.activeLine,
          }
        : prev
    );
  };

  const others = (watchRoomContext?.members ?? [])
    .filter((member) => !member.isOwner)
    .map((member) => member.name);

  const about = (
    <AboutTab
      desc={desc}
      rows={[
        [
          '評分',
          doubanRating && doubanRating.value > 0 && (
            <>
              豆瓣{' '}
              <span className='ui-num'>{doubanRating.value.toFixed(1)}</span>
              {'　'}
              <span className='ui-num'>
                {doubanRating.count.toLocaleString()}
              </span>{' '}
              人評分
            </>
          ),
        ],
        ['又名', doubanAka.join('、')],
        ['類型', [kind, year].filter(Boolean).join('　')],
        [
          '來源',
          detail && (
            <>
              {[
                detail.source_name,
                quality,
                known(currentSourceVideoInfo?.bitrate),
              ]
                .filter(Boolean)
                .join('　')}
              {!quality && (
                <Btn
                  kind='q'
                  sm
                  onClick={() => fetchCurrentSourceVideoInfo(true)}
                >
                  看畫質
                </Btn>
              )}
            </>
          ),
        ],
      ]}
      onDetail={detail ? openDetail : undefined}
      doubanId={videoDoubanId || undefined}
      tmdbId={resolvedTmdbIdStr}
      actors={doubanActors}
    >
      {videoDoubanId !== 0 && enableComments && (
        <Sec title='短評'>
          <DoubanComments doubanId={videoDoubanId} />
        </Sec>
      )}
      {videoTitle && enableAIComments && <AIComments movieName={videoTitle} />}
      {!isWide && videoTitle && (
        <SmartRecommendations
          title='看完這部可以看'
          doubanId={videoDoubanId || undefined}
          videoTitle={videoTitle}
        />
      )}
    </AboutTab>
  );

  // 這幾種來源的資料存在 TMDB，其他用豆瓣或來源自己給的
  const fromTmdb = Boolean(
    detail &&
      (detail.source === 'openlist' ||
        detail.source === 'xiaoya' ||
        detail.source.startsWith('emby') ||
        isNetdiskSource(detail.source))
  );
  const mediaType = detail?.type_name === '电影' ? 'movie' : 'tv';

  return (
    <PageLayout
      title={title}
      sub={
        room
          ? [room.name, `${watchRoomContext?.members.length ?? 1} 人`].join('　')
          : episodeText || (!isDirectPlay && sourceText)
      }
      back='/'
      wide
      zone={null}
      active={
        isDirectPlay
          ? 'direct'
          : detail
            ? series
              ? 'tv'
              : 'movie'
            : searchType
      }
      hideNavigation={isWebFullscreen}
      className={clsx('ui-v-play', room && 'ui-pb-w')}
    >
      <div
        className={clsx(
          'ui-play',
          (blank || isDirectPlay) && 'ui-pa-solo',
          isEpisodeSelectorCollapsed && 'ui-pa-fold'
        )}
      >
        {/* 播放器掛上去之後不能拆：任何狀態都只能蓋住或藏起來 */}
        <div className='ui-play-v ui-pa-box' hidden={blank}>
          <div className='ui-pl'>
            <div ref={artRef} className='ui-pa-art' />
          </div>
          {!inPlayer && notice}
        </div>

        {blank && (
          <div className='ui-pa-none'>
            {nothing ? (
              <Empty
                icon={SearchX}
                title={
                  sourceSearchError
                    ? '找來源的時候斷線了'
                    : nearFilms.length
                    ? '沒有一模一樣的片名'
                    : '找不到可以播的來源'
                }
                acts={
                  <>
                    <Btn kind='p' icon={Search} href={findAgain}>
                      用片名重新搜尋
                    </Btn>
                    <Btn
                      icon={RefreshCw}
                      onClick={() => window.location.reload()}
                    >
                      重新整理
                    </Btn>
                    {!sourceSearchError && (
                      <Btn
                        icon={Film}
                        href={`/movie-request?q=${encodeURIComponent(title)}`}
                      >
                        請站長加這部片
                      </Btn>
                    )}
                    {netdiskSearchEnabled && (
                      <Btn
                        icon={HardDrive}
                        onClick={() => setPanel('netdisk')}
                      >
                        找網盤
                      </Btn>
                    )}
                  </>
                }
              >
                {sourceSearchError
                  ? '檢查一下網路，再按「重新整理」。'
                  : nearFilms.length
                  ? '各個來源的譯名常常不一樣，看看下面有沒有你要找的。'
                  : '來源現在都沒有這個片名。可能是譯名不同，換個寫法再找一次試試；也可能還沒有人放上來。'}
              </Empty>
            ) : (
              typeof error === 'object' &&
              error && (
                <Empty
                  icon={isDirectPlay ? LinkIcon : Tv}
                  title={error.title}
                  acts={
                    isDirectPlay ? (
                      <Btn kind='p' icon={Pencil} href='/direct-play'>
                        換別的網址
                      </Btn>
                    ) : (
                      <>
                        <Btn kind='p' icon={Search} href={searchHref('')}>
                          找影片
                        </Btn>
                        <Btn href='/'>回首頁</Btn>
                      </>
                    )
                  }
                >
                  {error.text}
                </Empty>
              )
            )}
            {nothing &&
              hasCompletedSearchRequest &&
              [
                { title: '名字很像，是這部嗎？', films: nearFilms },
                { title: '也許你想看', films: otherFilms },
              ].map(
                ({ title: heading, films }) =>
                  films.length > 0 && (
                    <Sec key={heading} title={heading}>
                      <Rail>
                        {films.map(({ key, item, year, type, sourceNames, fullest, whole }) => {
                          const href = playHref(
                            {
                              title: item.title,
                              year,
                              type,
                              // 寫了整套幾集，就要開到有那麼多集的那個來源
                              ...(whole
                                ? { source: fullest.source, id: fullest.id }
                                : { prefer: true }),
                            },
                            inRoom
                          );
                          return (
                            <Poster
                              key={key}
                              name={item.title}
                              src={item.poster}
                              flag={whole ? `整套 ${fullest.episodes.length} 集` : undefined}
                              meta={[year, `${sourceNames.length} 個來源`]
                                .filter(Boolean)
                                .join('　')}
                              href={href}
                              onClick={(event) => {
                                event.preventDefault();
                                goPlay(router, href);
                              }}
                            />
                          );
                        })}
                      </Rail>
                    </Sec>
                  )
              )}
          </div>
        )}

        {!blank && (
          <div className={clsx('ui-play-i', room && 'ui-pb-i')}>
            <div className='ui-play-t ui-only-d'>
              <h1>{title}</h1>
              <div className='ui-pa-now'>
                {(episodeText || room) && (
                  <p className='ui-dim'>
                    {[episodeText, room && `在「${room.name}」一起看`]
                      .filter(Boolean)
                      .join('　')}
                  </p>
                )}
                {!isDirectPlay && sourceText && (
                  <Btn kind='q' sm icon={Replace} onClick={openSources}>
                    {sourceText}
                  </Btn>
                )}
              </div>
            </div>
            <div className='ui-tools ui-pa-tools'>
              {!isDirectPlay && (
                <Tool
                  icon={Heart}
                  on={favorited}
                  disabled={!detail}
                  onClick={handleToggleFavorite}
                >
                  {favorited ? '已收藏' : '收藏'}
                </Tool>
              )}
              <Tool
                icon={Download}
                disabled={!videoUrl}
                onClick={() => setPanel('download')}
              >
                下載
              </Tool>
              {!inRoom && (
                <Tool
                  icon={ScreenShare}
                  on={Boolean(onTV)}
                  disabled={!videoUrl || Boolean(onTV)}
                  onClick={() =>
                    castMedia()
                      ? setPanel('cast')
                      : toast('這個來源的影片電視讀不到，換一個來源再投', {
                          bad: true,
                        })
                  }
                >
                  投到電視
                </Tool>
              )}
              {watchRoomContext?.isEnabled && !tv.casting && (
                <Tool
                  icon={Users}
                  on={Boolean(room)}
                  disabled={!room && !detail}
                  onClick={room ? openChat : () => setPanel('together')}
                >
                  一起看
                </Tool>
              )}
              <Tool
                icon={Ellipsis}
                disabled={!detail}
                onClick={() => setPanel('more')}
              >
                更多
              </Tool>
            </div>
            {room && (
              <div className='ui-pa-room'>
                <RoomWho
                  title={guest ? `${room.ownerName}在控制播放` : '你在控制播放'}
                  sub={
                    guest
                      ? '你會自動跟上，不用按'
                      : others.length
                        ? `${others.join('、')}跟著你的進度`
                        : '房裡現在只有你'
                  }
                />
                <RoomTools>
                  {!guest && (
                    <Tool icon={Film} href={searchHref('')}>
                      換片
                    </Tool>
                  )}
                </RoomTools>
              </div>
            )}
          </div>
        )}

        {!blank && isDirectPlay && detail && (
          <div className='ui-play-p'>
            <div className='ui-play-b'>
              <div className='ui-pa-b ui-pa-in'>
                <Field
                  label='正在播的網址'
                  icon={LinkIcon}
                  readOnly
                  value={detail.episodes[0]}
                />
                <div className='ui-row'>
                  <Btn icon={Pencil} href='/direct-play'>
                    換別的網址
                  </Btn>
                </div>
                {((broken && canRelay) ||
                  videoUrl.includes('/api/proxy-m3u8')) && (
                  <p className='ui-dim'>
                    轉接時影片會先經過家裡的伺服器，多人同時看可能會變慢。
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {!blank && !isDirectPlay && (
          <div className='ui-play-p'>
            <EpisodeSelector
              tab={tab ?? (error === 'source' ? 'sources' : null)}
              onTab={setTab}
              about={about}
              chat={
                room
                  ? {
                      label: watchRoomContext?.unread
                        ? '聊天　' +
                          `${unreadText(watchRoomContext.unread)} 則新訊息`
                        : '聊天',
                      body: (
                        <>
                          <RoomPeople />
                          <RoomChat />
                        </>
                      ),
                    }
                  : undefined
              }
              danmaku={{
                shown: danmakuShown,
                onShown: showDanmaku,
                count: danmakuCount,
                originalCount: danmakuOriginalCount,
                loading: danmakuLoading,
                look: danmakuSettings,
                onLook: changeDanmakuLook,
                heat: danmakuHeatmapDisabled ? null : danmakuHeatmapEnabled,
                onHeat: (on) => {
                  localStorage.setItem('danmaku_heatmap_enabled', String(on));
                  setDanmakuHeatmapEnabled(on);
                },
                matches: danmakuMatches,
                onMatch: handleDanmakuSourceSelect,
                ruleCount:
                  danmakuFilterConfig?.rules.filter((rule) => rule.enabled)
                    .length ?? 0,
                onRules: () => setPanel('rules'),
              }}
              failed={broken}
              waiting={loading}
              guestNote={
                <Note
                  title={`${room?.ownerName}正在帶大家看`}
                  acts={<Btn onClick={openChat}>回到觀影室</Btn>}
                >
                  換集、換來源和倍速由他決定，你的畫面會跟著動。
                </Note>
              }
              settingsOpen={panel === 'episodeSettings'}
              onSettings={(open) => setPanel(open ? 'episodeSettings' : null)}
              totalEpisodes={totalEpisodes}
              episodes_titles={detail?.episodes_titles || NO_TITLES}
              richEpisodeNames={richEpisodeNames}
              value={currentEpisodeIndex + 1}
              onChange={guest ? undefined : handleEpisodeChange}
              onSourceChange={changeSource}
              onLineChange={(source, id, line) => {
                if (guest || pickWhileWaiting(source, id, line)) return;
                handleLineChange(source, id, line);
              }}
              isRoomMember={guest}
              currentSource={currentSource}
              currentId={currentId}
              episodeProgressContentKey={episodeProgressContentKey || undefined}
              videoTitle={searchTitle || videoTitle}
              availableSources={availableSources}
              sourceSearchLoading={
                sourceSearchLoading ||
                (loading && loadingStage !== 'preferring')
              }
              sourceSearchError={sourceSearchError}
              onRetrySourceSearch={
                sourceSearchLoading ? undefined : handleRetrySourceActivate
              }
              backgroundSourcesLoading={backgroundSourcesLoading}
              onBridgeDetail={fillBridgeDetail}
              precomputedVideoInfo={precomputedVideoInfo}
              onDanmakuSelect={(selection) =>
                handleDanmakuSelect(selection, true)
              }
              onDanmakuEpisodesLoaded={applyDanmakuEpisodes}
              currentDanmakuSelection={currentDanmakuSelection}
              onUploadDanmaku={handleUploadDanmaku}
              episodeFilterConfig={episodeFilterConfig}
              onFilterConfigUpdate={setEpisodeFilterConfig}
            />
          </div>
        )}

        {!blank && !isDirectPlay && detail && (
          <div className='ui-play-a ui-only-d'>
            <Pic src={videoCover} alt={title} />
            <div>
              <p className='ui-dim ui-pa-facts'>
                {year && <span className='ui-num'>{year}</span>}
                {kind && <span>{kind}</span>}
                {series && (
                  <span>
                    全 <span className='ui-num'>{totalEpisodes}</span> 集
                  </span>
                )}
                {series && status !== 'unknown' && (
                  <span>{status === 'completed' ? '已完結' : '還在更新'}</span>
                )}
                {doubanRating && doubanRating.value > 0 && (
                  <Rate value={doubanRating.value.toFixed(1)} />
                )}
              </p>
              {desc && <p className='ui-pa-desc'>{desc}</p>}
            </div>
          </div>
        )}
      </div>

      {isWide && !blank && !isDirectPlay && videoTitle && (
        <SmartRecommendations
          title='看完這部可以看'
          doubanId={videoDoubanId || undefined}
          videoTitle={videoTitle}
        />
      )}

      {playerArt && (
        <PlayerBar
          art={playerArt}
          title={title}
          episode={episodeText}
          onPrev={currentEpisodeIndex > 0 ? handlePreviousEpisode : undefined}
          onNext={
            currentEpisodeIndex < totalEpisodes - 1
              ? handleNextEpisode
              : undefined
          }
          onEpisodes={
            series && !guest ? () => setPanel('episodes') : undefined
          }
          danmaku={{ shown: danmakuShown, onShown: showDanmaku }}
          seekSeconds={seekStepSeconds}
          jumpSeconds={quickForwardSeconds}
          onSeek={seekByStep}
          onJump={seekQuickForward}
          onSettings={() => setPanel('settings')}
          onFullscreen={toggleFullscreen}
          resume={
            resumeAt === null
              ? null
              : {
                  time: resumeAt,
                  onGo: () => {
                    playerArt.currentTime = resumeAt;
                    playRecordJumpDismissedRef.current = true;
                    setResumeAt(null);
                  },
                  onClose: () => {
                    playRecordJumpDismissedRef.current = true;
                    setResumeAt(null);
                  },
                }
          }
          hint={
            isRefreshingUrl
              ? '影片網址過期了，正在拿新的'
              : danmakuLoading
                ? danmakuCount > 0
                  ? '正在載入彈幕　' + `已經有 ${danmakuCount} 則`
                  : '正在載入彈幕'
                : undefined
          }
          notice={inPlayer && notice}
        />
      )}

      <MoreSheet
        open={panel === 'more'}
        onClose={closePanel}
        adBlock={{ on: blockAdEnabled, onChange: toggleBlockAd }}
        native={nativeHls}
        onTranscode={
          showExternalTranscodeButton && !inRoom
            ? handleCreateTranscodeSession
            : undefined
        }
        transcoding={isTranscoding}
        onEpisodeSettings={
          series && !guest
            ? () => {
                setIsEpisodeSelectorCollapsed(false);
                setTab('episodes');
                setPanel('episodeSettings');
              }
            : undefined
        }
        onFixTitle={
          detail?.source === 'xiaoya' ? () => setPanel('correct') : undefined
        }
        onCopyUrl={videoUrl && !inRoom ? copyVideoUrl : undefined}
        onExternal={
          videoUrl && !inRoom ? () => setPanel('external') : undefined
        }
        onNetdisk={
          netdiskSearchEnabled && !isDirectPlay
            ? () => setPanel('netdisk')
            : undefined
        }
        onAsk={
          aiEnabled && detail && !isDirectPlay
            ? () => {
                setHasOpenedAIChat(true);
                setPanel('ai');
              }
            : undefined
        }
        onSettings={playerArt ? () => setPanel('settings') : undefined}
        onAirplay={
          playerArt &&
          typeof window !== 'undefined' &&
          'WebKitPlaybackTargetAvailabilityEvent' in window
            ? () => playerArt.airplay()
            : undefined
        }
        onPip={openPip()}
        onShot={playerArt ? () => saveShot(playerArt) : undefined}
        onVertical={canGoVertical ? goVertical : undefined}
        collapsed={isEpisodeSelectorCollapsed}
        onCollapse={
          isWide && !isDirectPlay
            ? () => setIsEpisodeSelectorCollapsed(!isEpisodeSelectorCollapsed)
            : undefined
        }
        onKeys={() => setPanel('keys')}
      />
      <KeysSheet open={panel === 'keys'} onClose={closePanel} />
      <ExternalSheet
        open={panel === 'external'}
        onClose={closePanel}
        adBlock={externalPlayerAdBlock}
        onAdBlock={toggleToolbarAdBlock}
        getUrl={getShareUrl}
        title={[title, episodeText].filter(Boolean).join(' ')}
      />
      <FullscreenSheet
        open={panel === 'fullscreen'}
        onClose={closePanel}
        onPage={() => {
          if (artPlayerRef.current) artPlayerRef.current.fullscreenWeb = true;
        }}
        onNative={() => {
          const video = artPlayerRef.current?.template.$video as
            | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
            | undefined;
          if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
          else video?.requestFullscreen?.();
        }}
      />
      <EpisodesSheet
        source={currentSource}
        id={currentId}
        contentKey={episodeProgressContentKey || undefined}
        open={panel === 'episodes'}
        onClose={closePanel}
        onPick={(episode) => handleEpisodeChange(episode - 1)}
        total={totalEpisodes}
        titles={detail?.episodes_titles || NO_TITLES}
        names={richEpisodeNames}
        current={currentEpisodeIndex + 1}
        filter={episodeFilterConfig ?? undefined}
        failed={broken}
      />
      {playerArt && (
        <SettingsSheet
          open={panel === 'settings'}
          onClose={closePanel}
          art={playerArt}
          guest={guest}
          onRate={(rate) => {
            playerArt.playbackRate = rate;
          }}
          subtitles={subtitles.map(({ label, show }) => ({
            label,
            on: label === subtitleLabel,
            onPick: () => showSubtitle(show),
          }))}
          onAddSubtitle={() => customSubtitleInputRef.current?.click()}
          skip={skipConfig}
          onSkip={handleSkipConfigChange}
          seekSeconds={seekStepSeconds}
          onSeekSeconds={(seconds) => {
            setSeekStepSeconds(seconds);
            localStorage.setItem(SEEK_STEP_STORAGE_KEY, String(seconds));
          }}
          jumpSeconds={quickForwardSeconds}
          onJumpSeconds={(seconds) => {
            setQuickForwardSeconds(seconds);
            localStorage.setItem(QUICK_FORWARD_STORAGE_KEY, String(seconds));
          }}
          qualities={videoQualities}
          onQuality={changeQuality}
          sharpen={{
            supported: webGPUSupported,
            on: anime4kEnabled,
            mode: anime4kMode,
            scale: anime4kScale,
            onChange: toggleAnime4K,
            onMode: changeAnime4KMode,
            onScale: changeAnime4KScale,
          }}
        />
      )}
      <input
        ref={customSubtitleInputRef}
        type='file'
        accept={CUSTOM_SUBTITLE_ACCEPT}
        aria-label='選擇字幕檔'
        hidden
        onChange={handleCustomSubtitleFileChange}
      />
      <CastSheet
        open={panel === 'cast'}
        onClose={closePanel}
        tv={tv}
      />
      <TogetherSheet
        open={panel === 'together'}
        onClose={closePanel}
        title={title}
        userName={authInfo?.username || '訪客'}
      />
      <DownloadEpisodeSelector
        isOpen={panel === 'download'}
        onClose={closePanel}
        totalEpisodes={totalEpisodes}
        episodesTitles={detail?.episodes_titles || NO_TITLES}
        videoTitle={videoTitle}
        currentEpisodeIndex={currentEpisodeIndex}
        onDownload={handleDownloadEpisode}
        enableOfflineDownload={enableOfflineDownload}
        hasOfflinePermission={hasOfflinePermission}
      />
      <DanmakuFilterSettings
        isOpen={panel === 'rules'}
        onClose={closePanel}
        onConfigUpdate={changeDanmakuRules}
      />
      <Sheet
        open={panel === 'netdisk'}
        onClose={closePanel}
        title='找網盤'
        sub={title}
        wide
      >
        <PansouSearch keyword={title} triggerSearch />
      </Sheet>
      <PwaSafariPrompt open={panel === 'safari'} onClose={closePanel} />

      {aiEnabled && detail && hasOpenedAIChat && (
        <LazyPanelBoundary>
          <AIChatPanel
            isOpen={panel === 'ai'}
            onClose={closePanel}
            context={{
              title: detail.title,
              year: detail.year,
              douban_id: videoDoubanId || undefined,
              currentEpisode: currentEpisodeIndex + 1,
            }}
            welcomeMessage={
              aiDefaultMessageWithVideo.replace('{title}', detail.title) ||
              undefined
            }
            useDrawer
          />
        </LazyPanelBoundary>
      )}
      {detail?.source === 'xiaoya' && (
        <CorrectDialog
          isOpen={panel === 'correct'}
          onClose={closePanel}
          videoKey={`${detail.source}_${detail.id}`}
          currentTitle={detail.title}
          currentVideo={{
            tmdbId: detail.tmdb_id,
            doubanId: detail.douban_id ? String(detail.douban_id) : undefined,
            poster: detail.poster,
            releaseDate: detail.year,
            overview: detail.desc,
            voteAverage: detail.rating,
            mediaType,
          }}
          source='xiaoya'
          onCorrect={handleCorrectSuccess}
        />
      )}
      {detail && hasOpenedDetailPanel && (
        <LazyPanelBoundary>
          <DetailPanel
            isOpen={panel === 'detail'}
            onClose={closePanel}
            title={detail.title}
            poster={detail.poster}
            doubanId={(!fromTmdb && detail.douban_id) || undefined}
            tmdbId={fromTmdb ? detail.tmdb_id : undefined}
            type={mediaType}
            year={detail.year}
            currentEpisode={currentEpisodeIndex + 1}
            episodes={detail.episodes?.length}
            cmsData={
              fromTmdb || detail.douban_id
                ? undefined
                : {
                    desc: detail.desc,
                    episodes: detail.episodes,
                    episodes_titles: detail.episodes_titles,
                  }
            }
            sourceId={detail.id}
            source={detail.source}
            sourceName={detail.source_name}
            useDrawer
          />
        </LazyPanelBoundary>
      )}
    </PageLayout>
  );
}

// 从 localStorage 读取小雅源的纠错信息
const getXiaoyaCorrection = (source: string, id: string) => {
  try {
    const storageKey = `xiaoya_correction_${source}_${id}`;
    const correctionJson = localStorage.getItem(storageKey);
    if (correctionJson) {
      return JSON.parse(correctionJson);
    }
  } catch (error) {
    console.error('读取纠错信息失败:', error);
  }
  return null;
};

// 应用纠错信息到 detail 对象
const applyCorrection = (detail: SearchResult, correction: any): SearchResult => {
  return {
    ...detail,
    title: correction.title || detail.title,
    poster: correction.posterPath ? processImageUrl(getTMDBImageUrl(correction.posterPath)) : detail.poster,
    year: correction.releaseDate || detail.year,
    desc: correction.overview || detail.desc,
    rating: correction.voteAverage || detail.rating,
    tmdb_id: correction.tmdbId || detail.tmdb_id,
    douban_id: correction.doubanId ? (typeof correction.doubanId === 'string' ? parseInt(correction.doubanId, 10) : correction.doubanId) : detail.douban_id,
    type_name: correction.mediaType === 'movie' ? '电影' : (correction.mediaType === 'tv' ? '电视剧' : detail.type_name),
  };
};

// 批量应用纠错信息到源列表
const applyCorrectionsToSources = (sources: SearchResult[]): SearchResult[] => {
  return sources.map(source => {
    if (source.source === 'xiaoya') {
      const correction = getXiaoyaCorrection(source.source, source.id);
      if (correction) {
        return applyCorrection(source, correction);
      }
    }
    return source;
  });
};

export default function PlayPage() {
  return (
    <Suspense
      fallback={
        <div className='ui'>
          <PlayerNotice title='正在打開影片' />
        </div>
      }
    >
      <PlayPageClient />
    </Suspense>
  );
}
