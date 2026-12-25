'use client';

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type {
  DanmakuComment,
  DanmakuEpisode,
  DanmakuSelection,
} from '@/lib/danmaku/types';
import {
  generateStorageKey,
  getCachedPlayRecordsSnapshot,
} from '@/lib/db.client';
import { loadAllLocalEpisodeProgressRecords } from '@/lib/episode-progress';
import { isNetdiskSource } from '@/lib/netdisk/source';
import {
  type Watched,
  compareSources,
  speedKBps,
  watchedState,
} from '@/lib/play-panel';
import { appendSpecialSourceParam } from '@/lib/special-source.client';
import { probeTVBoxBridgePlaybackLines } from '@/lib/tvbox-bridge.client';
import {
  buildSourceTestKey,
  buildTVBoxBridgeSourceValue,
  getActiveTVBoxBridgeLine,
  getTVBoxBridgeLines,
  isTVBoxBridgeSource,
  parseTVBoxBridgePlayUrl,
} from '@/lib/tvbox-bridge.shared';
import type {
  EpisodeFilterConfig,
  SearchResult,
  SourceVideoInfo,
} from '@/lib/types';
import type { SpeedTestErrorType } from '@/lib/utils';
import { getVideoResolutionFromM3u8, SpeedTestError } from '@/lib/utils';

import DanmakuPanel, { type DanmakuControls } from '@/components/DanmakuPanel';
import EpisodeFilterSettings, {
  type EpisodeView,
} from '@/components/EpisodeFilterSettings';
import EpisodeList from '@/components/EpisodeList';
import EpisodeTitleCorrectDialog from '@/components/EpisodeTitleCorrectDialog';
import SourceList, { type SourceRow } from '@/components/SourceList';
import { Tabs } from '@/components/ui';

/** 线路本身不支持测速（直播 / 需要二次解析），与「测速失败」区分开展示 */
class UnsupportedLineError extends Error {
  reason?: string;
  constructor(reason?: string) {
    super(reason || '不支持测速');
    this.name = 'UnsupportedLineError';
    this.reason = reason;
  }
}

type VideoInfo = SourceVideoInfo;

export type PlayTab = 'chat' | 'episodes' | 'sources' | 'danmaku' | 'about';

/** 播放頁常傳新的空陣列，固定用這一個，清單才不會每秒重畫 */
const NO_TITLES: string[] = [];

/** 自己的影片庫不用測速 */
const isTestable = ({ source }: SearchResult) =>
  source !== 'openlist' &&
  source !== 'emby' &&
  !source.startsWith('emby_') &&
  source !== 'xiaoya';

interface EpisodeSelectorProps {
  /** 打開哪一頁；null 由這裡決定：集數多的是選集，只有一集的是介紹 */
  tab: PlayTab | null;
  onTab: (tab: PlayTab) => void;
  /** 「介紹」的內容 */
  about: ReactNode;
  /** 人在觀影室時，最前面多一頁聊天 */
  chat?: { label: string; body: ReactNode };
  danmaku: DanmakuControls;
  /** 目前的來源播不了 */
  failed?: boolean;
  /** 還在挑來源，還沒開始播 */
  waiting?: boolean;
  /** 觀影室房員看到的說明，放在選集和換來源最上面 */
  guestNote?: ReactNode;
  settingsOpen: boolean;
  onSettings: (open: boolean) => void;
  /** 总集数 */
  totalEpisodes: number;
  /** 剧集标题 */
  episodes_titles: string[];
  /** 弹幕/TMDB 提供的分集名称（按 episodeNumber-1 索引）；存在时选集以列表形式展示 */
  richEpisodeNames?: (string | undefined)[];
  /** 每页显示多少集，默认 50 */
  episodesPerPage?: number;
  /** 当前选中的集数（1 开始） */
  value?: number;
  /** 用户点击选集后的回调 */
  onChange?: (episodeNumber: number) => void;
  /** 换源相关 */
  onSourceChange?: (
    source: string,
    id: string,
    title: string,
    line?: string
  ) => void;
  /** 切换线路（同一源内的线路，tvbox 源可用） */
  onLineChange?: (source: string, id: string, line: string) => void;
  currentSource?: string;
  currentId?: string;
  episodeProgressContentKey?: string;
  videoTitle?: string;
  videoYear?: string;
  availableSources?: SearchResult[];
  sourceSearchLoading?: boolean;
  sourceSearchError?: string | null;
  /** 重新搜索换源（搜索失败时面板上「重试」用） */
  onRetrySourceSearch?: () => void;
  /** 后台源加载状态 */
  backgroundSourcesLoading?: boolean;
  /** 补到 tvbox 详情（线路/剧集）后回传给播放页，用于补全当前详情 */
  onBridgeDetail?: (detail: SearchResult) => void;
  /** 预计算的测速结果，避免重复测速 */
  precomputedVideoInfo?: Map<string, VideoInfo>;
  /** 弹幕相关 */
  onDanmakuSelect: (selection: DanmakuSelection) => void;
  currentDanmakuSelection?: DanmakuSelection | null;
  onUploadDanmaku?: (comments: DanmakuComment[]) => void;
  /** 手动选集弹幕时回传该源的完整分集列表，供刷新分集标题 */
  onDanmakuEpisodesLoaded?: (episodes: DanmakuEpisode[]) => void;
  /** 观影室房员状态 - 禁用选集和换源，但保留弹幕 */
  isRoomMember?: boolean;
  /** 集数过滤配置 */
  episodeFilterConfig?: EpisodeFilterConfig | null;
  onFilterConfigUpdate?: (config: EpisodeFilterConfig) => void;
}

/** 播放頁右邊（手機在影片下面）的面板：選集、換來源、彈幕、介紹 */
export default function EpisodeSelector({
  tab,
  onTab,
  about,
  chat,
  danmaku,
  failed = false,
  waiting = false,
  guestNote,
  settingsOpen,
  onSettings,
  totalEpisodes,
  episodes_titles,
  richEpisodeNames,
  episodesPerPage = 50,
  value = 1,
  onChange,
  onSourceChange,
  onLineChange,
  currentSource,
  currentId,
  episodeProgressContentKey,
  videoTitle,
  availableSources = [],
  sourceSearchLoading = false,
  sourceSearchError = null,
  onRetrySourceSearch,
  backgroundSourcesLoading = false,
  onBridgeDetail,
  precomputedVideoInfo,
  onDanmakuSelect,
  currentDanmakuSelection,
  onUploadDanmaku,
  onDanmakuEpisodesLoaded,
  isRoomMember = false,
  episodeFilterConfig = null,
  onFilterConfigUpdate,
}: EpisodeSelectorProps) {
  // 播放頁每秒重畫一次，傳進來的函式每次都是新的；放在 ref 裡，清單才不用跟著重畫
  const latest = useRef({
    value,
    onChange,
    onSourceChange,
    onLineChange,
    onBridgeDetail,
    onRetrySourceSearch,
    onSettings,
  });
  latest.current = {
    value,
    onChange,
    onSourceChange,
    onLineChange,
    onBridgeDetail,
    onRetrySourceSearch,
    onSettings,
  };

  // 電影或只有一集時沒有選集可選；還在挑來源時先看搜尋結果有幾集
  const single = waiting
    ? availableSources.length > 0 &&
      availableSources.every((source) => source.episodes?.length === 1)
    : totalEpisodes <= 1;
  let activeTab = tab;
  if (activeTab === 'chat' && !chat) activeTab = null;
  if (activeTab === 'episodes' && single) activeTab = 'about';
  if (!activeTab) {
    if (chat) activeTab = 'chat';
    else if (waiting) activeTab = 'sources';
    else activeTab = single ? 'about' : 'episodes';
  }

  // 存储每个源的视频信息
  const [videoInfoMap, setVideoInfoMap] = useState<Map<string, VideoInfo>>(
    () => new Map(precomputedVideoInfo)
  );
  // 存储正在重新测试的源
  const [retestingSources, setRetestingSources] = useState<Set<string>>(
    new Set()
  );
  // 标记初始测速是否已完成
  const [initialTestingCompleted, setInitialTestingCompleted] = useState(false);
  // 标记是否正在进行全部重测
  const [isRetestingAll, setIsRetestingAll] = useState(false);
  const [watched, setWatched] = useState<Map<number, Watched>>(new Map());

  // 使用 ref 来避免闭包问题
  const videoInfoMapRef = useRef<Map<string, VideoInfo>>(videoInfoMap);
  const sourceTestTasksRef = useRef<Map<string, Promise<void>>>(new Map());

  useEffect(() => {
    videoInfoMapRef.current = videoInfoMap;
  }, [videoInfoMap]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !currentSource ||
      !currentId ||
      !episodeProgressContentKey
    ) {
      setWatched(new Map());
      return;
    }

    const seen = new Map<number, Watched>();

    try {
      const records = getCachedPlayRecordsSnapshot();
      const record = records[generateStorageKey(currentSource, currentId)];
      const state =
        record?.index > 0 && watchedState(record.play_time, record.total_time);
      if (state) seen.set(record.index, state);
    } catch (error) {
      console.warn('[EpisodeSelector] Failed to read cached play records:', error);
    }

    try {
      const episodeRecords = loadAllLocalEpisodeProgressRecords(
        episodeProgressContentKey
      );

      for (const [episodeIndex, record] of Object.entries(episodeRecords)) {
        const state = watchedState(
          Number(record?.playTime),
          Number(record?.totalTime)
        );
        const episodeNumber = Number(episodeIndex) + 1;
        if (state && episodeNumber >= 1 && episodeNumber <= totalEpisodes) {
          seen.set(episodeNumber, state);
        }
      }
    } catch (error) {
      console.warn('[EpisodeSelector] Failed to read local episode progress:', error);
    }

    setWatched(seen);
  }, [currentSource, currentId, episodeProgressContentKey, totalEpisodes, value]);

  const [correcting, setCorrecting] = useState(false);
  const [view, setView] = useState<EpisodeView>({
    mode: 'list',
    rawNames: false,
  });
  useEffect(() => {
    setView({
      mode: localStorage.getItem('episodeViewMode') === 'grid' ? 'grid' : 'list',
      rawNames: localStorage.getItem('episodeShowRawNames') === 'true',
    });
  }, []);

  // 读取本地"优选和测速"开关，默认开启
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

  // 读取测速超时设置，默认6秒
  const [speedTestTimeout] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('speedTestTimeout');
      if (saved !== null) {
        return Number(saved);
      }
    }
    return 6000;
  });

  /** 桥接解析（含 Spider）的独立上限。 */
  const BRIDGE_PARSE_TIMEOUT = 15000;

  /**
   * tvbox 搜索结果的线路只有 /api/detail 才知道（搜索阶段 episodes 一律为空）。
   * 换源列表里的卡片大多来自搜索结果，测速前要先补一次详情，否则既没有线路、
   * 也没有可测的播放地址。结果做进程内缓存，详情是懒加载且各卡片共用同一 id。
   */
  const bridgeDetailCacheRef = useRef<Map<string, Promise<SearchResult | null>>>(
    new Map()
  );
  /** 已拿到的详情（同步可读），getSourceTestEntries 同步展开线路用 */
  const bridgeDetailMapRef = useRef<Map<string, SearchResult>>(new Map());
  /** 正在展开线路的卡，避免同一轮测速里重复补详情 */
  const bridgeExpandRef = useRef<Map<string, Promise<void>>>(new Map());
  /** 已经补过详情的 tvbox 卡 key（成功失败都记，避免反复打桥接） */
  const expandedBridgeKeysRef = useRef<Set<string>>(new Set());
  const [bridgeExpandTick, setBridgeExpandTick] = useState(0);

  const getSourceWithBridgeDetail = useCallback((source: SearchResult) => {
    // 播放页已经选定线路时，以它的详情为准，测速缓存不能覆盖当前线路。
    if (getTVBoxBridgeLines(source).length > 0) return source;
    const cached = bridgeDetailMapRef.current.get(`${source.source}-${source.id}`);
    return cached ? { ...source, ...cached } : source;
  }, []);

  const displayedSources = useMemo(
    () => availableSources.map(getSourceWithBridgeDetail),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 详情缓存保存在 ref 中，通过 tick 刷新卡片。
    [availableSources, bridgeExpandTick, getSourceWithBridgeDetail]
  );

  const getBridgeDetail = useCallback(
    (source: SearchResult, line?: string): Promise<SearchResult | null> => {
      // 指定线路时不走「默认第一条」的缓存，单独请求
      const cacheKey = line
        ? `${source.source}-${source.id}@${line}`
        : `${source.source}-${source.id}`;
      const cached = bridgeDetailCacheRef.current.get(cacheKey);
      if (cached) return cached;

      const request = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          BRIDGE_PARSE_TIMEOUT
        );
        try {
          // 搜索结果的 tvbox 源带的是裸 siteKey，统一换成 tvbox: 前缀，源名称/线路才认得出来
          const detailSource = isTVBoxBridgeSource(source.source)
            ? source.source
            : buildTVBoxBridgeSourceValue(source.source);
          const response = await fetch(
            appendSpecialSourceParam(
              `/api/source-detail?source=${encodeURIComponent(
                detailSource
              )}&id=${encodeURIComponent(source.id)}&title=${encodeURIComponent(
                source.title
              )}${line ? `&line=${encodeURIComponent(line)}` : ''}`
            ),
            { signal: controller.signal }
          );
          if (!response.ok) throw new Error('获取线路详情失败');
          const detail = (await response.json()) as SearchResult;
          if (!detail) throw new Error('线路详情为空');
          // 详情里带着站点 key；万一桥接回包缺了，按请求源补上，否则会被当成普通源
          if (!detail.source) detail.source = detailSource;
          if (getTVBoxBridgeLines(detail).length === 0) {
            throw new Error('线路详情为空');
          }
          // 详情本身进缓存：测速条目直接复用它，不必再等第二次详情请求
          // 同一张卡可能有「默认线路」和「选中线路」两份详情，合并保存，后到的线路不丢
          const cardKey = `${source.source}-${source.id}`;
          const previous = bridgeDetailMapRef.current.get(cardKey);
          bridgeDetailMapRef.current.set(cardKey, {
            ...(previous || detail),
            ...detail,
            // 已经有过活动线路就别被后到的默认详情（第一条）顶掉：
            // 播放中选中的线路以 URL / 播放记录为准
            activeLine: previous?.activeLine ?? detail.activeLine,
            episodes: previous?.activeLine
              ? previous.episodes
              : detail.episodes?.length
                ? detail.episodes
                : previous?.episodes || [],
            episodes_titles: previous?.activeLine
              ? previous.episodes_titles || []
              : detail.episodes?.length
                ? detail.episodes_titles || []
                : previous?.episodes_titles || [],
          });
          if (line) setBridgeExpandTick((tick) => tick + 1);
          return detail;
        } catch {
          // 失败不缓存，下次重测可以再试
          bridgeDetailCacheRef.current.delete(cacheKey);
          if (!line) {
            bridgeDetailMapRef.current.delete(`${source.source}-${source.id}`);
          }
          return null;
        } finally {
          clearTimeout(timeout);
        }
      })();

      bridgeDetailCacheRef.current.set(cacheKey, request);
      return request;
    },
    []
  );

  /**
   * 测速探测地址。
   *
   * tvbox 线路的播放地址是本地懒解析接口（/api/tvbox-bridge/play），直接测它测的是
   * 本地接口，而且它会 307 跳转到跨域的媒体地址，浏览器 fetch 必然失败。
   * 所以先走 /api/tvbox-bridge/probe（同源、JSON）拿到真实媒体地址；
   * 直播 / 需二次解析的线路 probe 会回 unsupported，界面显示「不支持测速」。
   */
  const resolveSpeedTestUrl = useCallback(
    async (
      episodeUrl: string,
      signal?: AbortSignal
    ): Promise<
      | { kind: 'url'; url: string }
      | { kind: 'unsupported'; reason?: string }
      | { kind: 'failed' }
    > => {
      const play = parseTVBoxBridgePlayUrl(episodeUrl);
      if (!play) return { kind: 'url', url: episodeUrl };
      try {
        const data = (
          await probeTVBoxBridgePlaybackLines([episodeUrl], signal)
        ).get(episodeUrl);
        if (data && !data.ok && data.unsupported) {
          return { kind: 'unsupported', reason: data.reason };
        }
        if (!data?.ok) return { kind: 'failed' };
        if (typeof data.url !== 'string' || !data.url) return { kind: 'failed' };
        return { kind: 'url', url: data.url };
      } catch {
        return { kind: 'failed' };
      }
    },
    []
  );

  /**
   * 测一次播放地址。
   *
   * TVBox 线路解析后与普通源共用浏览器测速。
   */
  const probeStream = useCallback(
    async (episodeUrl: string): Promise<
      Awaited<ReturnType<typeof getVideoResolutionFromM3u8>>
    > => {
      if (!parseTVBoxBridgePlayUrl(episodeUrl)) {
        return getVideoResolutionFromM3u8(episodeUrl, speedTestTimeout);
      }

      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), BRIDGE_PARSE_TIMEOUT);
      });
      let resolved: Awaited<ReturnType<typeof resolveSpeedTestUrl>> | null;
      try {
        resolved = await Promise.race([
          resolveSpeedTestUrl(episodeUrl, controller.signal),
          timeout,
        ]);
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
      if (!resolved) {
        throw new SpeedTestError('timeout', '解析播放地址超时');
      }
      if (resolved.kind === 'unsupported') {
        throw new UnsupportedLineError(resolved.reason);
      }
      if (resolved.kind === 'failed') {
        throw new SpeedTestError('unreachable', '获取媒体流地址失败');
      }

      return getVideoResolutionFromM3u8(resolved.url, speedTestTimeout);
    },
    [resolveSpeedTestUrl, speedTestTimeout]
  );

  // 详情已由 testSource 展开，这里只探测对应线路的地址。
  const getVideoInfo = useCallback(async (source: SearchResult, line?: string) => {
    // tvbox 源按线路分别测速，key 里带线路名；其他源保持「源-id」
    const sourceKey = buildSourceTestKey(source.source, source.id, line);

    const testable = source;

    const lineInfo = line
      ? getTVBoxBridgeLines(testable).find((item) => item.name === line)
      : undefined;
    const episodes = lineInfo ? lineInfo.episodes : testable.episodes;

    // 没有剧集就没有可测的地址。这里必须落一个终态并把 key 标成已测，
    // 否则这张卡/这条线路永远停在「等待测速」，也永远不会触发「测完」判断。
    if (!episodes || episodes.length === 0) {
      const emptyInfo: VideoInfo = {
        quality: '错误',
        loadSpeed: '未知',
        pingTime: 0,
        bitrate: '未知',
        hasError: true,
        errorType: 'unreachable',
        reason: '无剧集',
      };
      videoInfoMapRef.current.set(sourceKey, emptyInfo);
      setVideoInfoMap((prev) => new Map(prev).set(sourceKey, emptyInfo));
      return;
    }
    const episodeUrl =
      episodes.length > 1 ? episodes[1] : episodes[0];

    const writeErrorInfo = (errorType: SpeedTestErrorType) => {
      const errorInfo: VideoInfo = {
        quality: '错误',
        loadSpeed: '未知',
        pingTime: 0,
        bitrate: '未知',
        hasError: true,
        errorType,
      };
      videoInfoMapRef.current.set(sourceKey, errorInfo);
      setVideoInfoMap((prev) => new Map(prev).set(sourceKey, errorInfo));
    };

    try {
      const info = await probeStream(episodeUrl);
      if (isTVBoxBridgeSource(source.source) && info.loadSpeed === '未知') {
        writeErrorInfo('timeout');
        return;
      }
      videoInfoMapRef.current.set(sourceKey, info);
      setVideoInfoMap((prev) => new Map(prev).set(sourceKey, info));
    } catch (error) {
      if (error instanceof UnsupportedLineError) {
        // 直播 / 需二次解析：占位成「不支持测速」，不当成故障
        const unsupportedInfo: VideoInfo = {
          quality: '错误',
          loadSpeed: '未知',
          pingTime: 0,
          bitrate: '未知',
          unsupported: true,
          reason: error.reason,
        };
        videoInfoMapRef.current.set(sourceKey, unsupportedInfo);
        setVideoInfoMap((prev) => new Map(prev).set(sourceKey, unsupportedInfo));
        return;
      }
      // 失败时保存错误状态，并区分超时与无法访问
      const errorType: SpeedTestErrorType =
        error instanceof SpeedTestError ? error.type : 'unreachable';
      writeErrorInfo(errorType);
    }
  }, [probeStream]);

  /**
   * 一张卡的所有测速条目（同步）。
   *
   * tvbox 源是「一源一卡 + 卡内多线路」，进入播放后的线路测速是**全部线路**
   * （优选阶段的 5 条上限只作用于搜索阶段，不在这里）。
   * 来自搜索结果的 tvbox 卡没有 lines，此时只返回「源-id」这一条占位，
   * 由 ensureSourceExpanded 补完详情再把状态替换成按线路展开的版本。
   */
  const getSourceTestEntries = useCallback(
    (source: SearchResult): Array<{ key: string; line?: string; isActive?: boolean }> => {
      if (!isTVBoxBridgeSource(source.source)) {
        return [{ key: buildSourceTestKey(source.source, source.id) }];
      }
      const displaySource = getSourceWithBridgeDetail(source);
      const lines = getTVBoxBridgeLines(displaySource);
      if (lines.length === 0) {
        return [{ key: buildSourceTestKey(source.source, source.id) }];
      }
      // 播放中的卡用播放页给的活动线路，其余卡用详情里的默认线路（第一条）
      const isPlayingCard =
        source.source === currentSource && source.id === currentId;
      const activeLine = getActiveTVBoxBridgeLine({
        ...displaySource,
        activeLine: isPlayingCard ? displaySource.activeLine : undefined,
      })?.name;
      return lines.map((line) => ({
        key: buildSourceTestKey(source.source, source.id, line.name),
        line: line.name,
        isActive: line.name === activeLine,
      }));
    },
    [getSourceWithBridgeDetail, currentSource, currentId]
  );

  /**
   * 补到详情的当前 tvbox 卡回传给播放页。
   *
   * 从历史记录 / 搜索结果直接进入播放时，详情可能缺剧集，选集和换源都不可用；
   * 换源页补到的详情正好补上（带线路的那一刻回传一次）。
   */
  const mergeBridgeDetail = useCallback(
    (detail: SearchResult) => {
      if (
        currentSource === detail.source &&
        currentId === detail.id &&
        getTVBoxBridgeLines(detail).length > 0
      ) {
        latest.current.onBridgeDetail?.(detail);
      }
    },
    [currentId, currentSource]
  );

  /**
   * 搜索结果的 tvbox 卡先补详情，再按线路测速。
   *
   * 搜索阶段 episodes / lines 一律为空，不补详情既没有可测地址，
   * 也不知道有几条线路。补到后记进 bridgeDetailMapRef，测速条目按线路展开；
   * bridgeExpandTick 让测速批量任务在下一轮重新计算（不依赖父组件是否回填 availableSources）。
   * 同一张卡只补一次（expandedBridgeKeysRef），失败也不重试，避免反复打桥接。
   */
  const ensureSourceExpanded = useCallback(
    async (source: SearchResult) => {
      if (!isTVBoxBridgeSource(source.source) || !source.id) return;
      const cardKey = `${source.source}-${source.id}`;
      if (getTVBoxBridgeLines(getSourceWithBridgeDetail(source)).length > 0) return;
      // 已尝试的详情不自动重拉，失败的卡由单卡重测或全部重测触发重试。
      if (expandedBridgeKeysRef.current.has(cardKey)) return;
      const running = bridgeExpandRef.current.get(cardKey);
      if (running) return running;

      // 播放中的卡按它真正生效的线路取详情，别用默认第一条把选中线路顶掉
      const line =
        source.source === currentSource && source.id === currentId
          ? source.activeLine
          : undefined;

      const task = (async () => {
        try {
          const detail = await getBridgeDetail(source, line);
          if (detail) {
            // 缓存里带着 siteKey；搜索结果是裸 key 时补上 tvbox: 前缀，线路才认得出来
            mergeBridgeDetail({
              ...detail,
              source: isTVBoxBridgeSource(source.source)
                ? source.source
                : buildTVBoxBridgeSourceValue(detail.source || source.source),
            });
            setBridgeExpandTick((tick) => tick + 1);
          }
        } finally {
          // 成功失败都记；失败会写入卡片测速结果，手动重测时清除标记。
          expandedBridgeKeysRef.current.add(cardKey);
        }
      })();

      bridgeExpandRef.current.set(cardKey, task);
      try {
        await task;
      } finally {
        bridgeExpandRef.current.delete(cardKey);
      }
    },
    [getBridgeDetail, getSourceWithBridgeDetail, mergeBridgeDetail, currentSource, currentId]
  );

  /** 一张卡是否已经全部测过（tvbox 要求每条线路都有结果） */
  const isSourceFullyTested = useCallback(
    (source: SearchResult) => {
      const entries = getSourceTestEntries(source);
      if (entries.length === 0) return false;
      return entries.every((entry) => videoInfoMapRef.current.has(entry.key));
    },
    [getSourceTestEntries]
  );

  /** 测一张卡：tvbox 源逐条线路测（全部线路），同一站点内限 2 条并发，避免被源站限流 */
  const testSource = useCallback(
    async (source: SearchResult) => {
      const cardKey = `${source.source}-${source.id}`;
      const running = sourceTestTasksRef.current.get(cardKey);
      if (running) return running;

      setRetestingSources((prev) => new Set(prev).add(cardKey));
      const task = (async () => {
        await ensureSourceExpanded(source);
        const testable = getSourceWithBridgeDetail(source);
        const entries = getSourceTestEntries(testable).filter(
          (entry) => !videoInfoMapRef.current.has(entry.key)
        );
        // 每条线路的解析从 probeStream 的超时窗口内开始，不能在这里先等整批解析。
        // 一条完成后马上显示结果并继续下一条，慢线路不阻塞其他线路。
        let nextIndex = 0;
        const worker = async () => {
          while (nextIndex < entries.length) {
            const entry = entries[nextIndex++];
            await getVideoInfo(testable, entry.line);
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(2, entries.length) }, worker)
        );
      })();
      sourceTestTasksRef.current.set(cardKey, task);
      try {
        await task;
      } finally {
        sourceTestTasksRef.current.delete(cardKey);
        setRetestingSources((prev) => {
          const next = new Set(prev);
          next.delete(cardKey);
          return next;
        });
      }
    },
    [ensureSourceExpanded, getSourceWithBridgeDetail, getSourceTestEntries, getVideoInfo]
  );

  // 重测所有源的函数
  const retestAllSources = useCallback(async () => {
    if (!availableSources.length || sourceTestTasksRef.current.size > 0) return;

    setIsRetestingAll(true);

    // 重测期间把卡上所有线路都标成「测速中」，已测出的旧结果先清掉，避免显示成没在动
    const replacedKeys = new Set<string>();
    availableSources.forEach((source) => {
      // 搜索结果里的 tvbox 卡此刻还没展开线路，补详情后 key 会变，干脆连占位 key 一起清
      replacedKeys.add(buildSourceTestKey(source.source, source.id));
      getSourceTestEntries(source).forEach((entry) => replacedKeys.add(entry.key));
    });
    setVideoInfoMap((prev) => {
      const next = new Map(prev);
      replacedKeys.forEach((key) => next.delete(key));
      return next;
    });
    replacedKeys.forEach((key) => videoInfoMapRef.current.delete(key));

    // 上次补详情失败的卡这一轮重新补，旧的失败提示一并清掉
    expandedBridgeKeysRef.current.clear();

    // 每张卡先补详情，再按线路实测；补详情失败也写入失败结果，允许手动重试。
    const sourcesToTest = availableSources.filter(isTestable);
    // 分批测速，每批最多5个源，tvbox 卡内按线路展开测全部线路
    const batchSize = 5;
    try {
      for (let i = 0; i < sourcesToTest.length; i += batchSize) {
        const batch = sourcesToTest.slice(i, i + batchSize);
        await Promise.all(batch.map((source) => testSource(source)));
      }
    } finally {
      setIsRetestingAll(false);
    }
  }, [availableSources, getSourceTestEntries, testSource]);

  // 当有预计算结果时，先合并到videoInfoMap中
  useEffect(() => {
    if (precomputedVideoInfo && precomputedVideoInfo.size > 0) {
      // 原子性地更新两个状态，避免时序问题
      setVideoInfoMap((prev) => {
        const newMap = new Map(prev);
        precomputedVideoInfo.forEach((value, key) => {
          newMap.set(key, value);
        });
        return newMap;
      });

      // 已有的逐线路结果无需重复探测。
      precomputedVideoInfo.forEach((info, key) => {
        videoInfoMapRef.current.set(key, info);
      });
    }
  }, [precomputedVideoInfo]);

  /**
   * 一批卡里挑出「线路已展开、且还没测完」的卡。
   *
   * tvbox 卡来自搜索结果时先补详情；已带线路的卡直接参与测速。
   * 完成与否只看逐线路结果，不把开始请求当作测完。
   */
  const pickPendingSources = useCallback(
    async (sources: SearchResult[]) => {
      const pendingSources: SearchResult[] = [];
      for (const source of sources.filter(isTestable)) {
        if (isSourceFullyTested(source)) continue;
        pendingSources.push(getSourceWithBridgeDetail(source));
      }
      return pendingSources;
    },
    [getSourceWithBridgeDetail, isSourceFullyTested]
  );

  // 打開換來源才自動測；還在挑來源時播放頁自己在測，房員不能換來源所以不測
  const autoTest =
    optimizationEnabled && activeTab === 'sources' && !waiting && !isRoomMember;

  // 初始列表与后台新增结果共用同一条测速流程，每张卡只有一个正在执行的任务。
  useEffect(() => {
    let cancelled = false;
    const fetchVideoInfosInBatches = async () => {
      if (
        !autoTest ||
        isRetestingAll ||
        availableSources.length === 0
      )
        return;

      const pendingSources = await pickPendingSources(availableSources);

      if (cancelled) return;
      if (pendingSources.length === 0) {
        setInitialTestingCompleted(true);
        return;
      }

      const batchSize = 5;

      for (let start = 0; start < pendingSources.length; start += batchSize) {
        if (cancelled) return;
        const batch = pendingSources.slice(start, start + batchSize);
        await Promise.all(batch.map((source) => testSource(source)));
      }

      // 初始测速完成后，标记为已完成
      if (!cancelled) setInitialTestingCompleted(true);
    };

    fetchVideoInfosInBatches();
    return () => { cancelled = true; };
  }, [
    autoTest,
    availableSources,
    pickPendingSources,
    testSource,
    backgroundSourcesLoading,
    bridgeExpandTick,
    isRetestingAll,
  ]);

  const pickEpisode = useCallback((episode: number) => {
    if (episode !== latest.current.value) latest.current.onChange?.(episode - 1);
  }, []);
  const openSettings = useCallback(() => latest.current.onSettings(true), []);
  const retrySearch = useCallback(
    () => latest.current.onRetrySourceSearch?.(),
    []
  );
  // tvbox 一源一卡，卡内当前选中的线路随换源一起带过去
  const pickSource = useCallback(
    (source: SearchResult) =>
      latest.current.onSourceChange?.(
        source.source,
        source.id,
        source.title,
        getActiveTVBoxBridgeLine(source)?.name
      ),
    []
  );
  // 目前的來源原地換線路（留住進度），其他來源等於換過去用那條線路
  const pickLine = useCallback(
    (source: SearchResult, line: string) => {
      if (source.source === currentSource && source.id === currentId) {
        latest.current.onLineChange?.(source.source, source.id, line);
      } else {
        latest.current.onSourceChange?.(
          source.source,
          source.id,
          source.title,
          line
        );
      }
    },
    [currentSource, currentId]
  );

  // 重新测试单个源
  const handleRetestSource = useCallback(
    async (source: SearchResult) => {
      const sourceKey = `${source.source}-${source.id}`;
      if (sourceTestTasksRef.current.has(sourceKey)) return;

      // 标记为正在测试
      setRetestingSources((prev) => new Set(prev).add(sourceKey));

      // 上次补详情失败的卡允许再打一次桥接（「重试」按钮走的就是这里），
      // 缓存里失败的结果已在 getBridgeDetail 里清掉
      expandedBridgeKeysRef.current.delete(sourceKey);

      // 执行测试（tvbox 卡：先补详情，再把该卡所有线路一起重测）
      try {
        await ensureSourceExpanded(source);
        const testKeys = [sourceKey, ...getSourceTestEntries(source).map((entry) => entry.key)];
        setVideoInfoMap((prev) => {
          const next = new Map(prev);
          testKeys.forEach((key) => next.delete(key));
          return next;
        });

        // 同步更新 ref
        testKeys.forEach((key) => {
          videoInfoMapRef.current.delete(key);
        });

        await testSource(source);
      } finally {
        // 无论成功或失败，都移除测试标记
        setRetestingSources((prev) => {
          const newSet = new Set(prev);
          newSet.delete(sourceKey);
          return newSet;
        });
      }
    },
    [ensureSourceExpanded, getSourceTestEntries, testSource]
  );

  // 還有來源排隊等測試。這段時間清單不重排，免得要按的那一個跑掉
  const testing =
    isRetestingAll ||
    (autoTest && !initialTestingCompleted) ||
    (waiting && optimizationEnabled);
  const order = useRef<string[]>([]);
  const rows = useMemo(() => {
    const keyOf = ({ source }: SourceRow) => `${source.source}-${source.id}`;
    const built = displayedSources.map((source): SourceRow => {
      const current = source.source === currentSource && source.id === currentId;
      const testable = isTestable(source);
      const busy =
        testable &&
        (testing || retestingSources.has(`${source.source}-${source.id}`));
      const entries = getSourceTestEntries(source);
      const lines = entries.map(({ key, line, isActive }) => {
        const info = videoInfoMap.get(key);
        return {
          key,
          name: line,
          active: current && !!isActive,
          testing: busy && !info,
          info,
        };
      });
      const episodes =
        getActiveTVBoxBridgeLine(source)?.episodes.length ??
        source.episodes?.length ??
        0;
      return {
        source,
        current,
        testable,
        episodes,
        lines,
        line: lines[Math.max(0, entries.findIndex((entry) => entry.isActive))],
        // 正在播的就是連得上，測試時沒回應也不算
        bad: current
          ? failed
          : testable && lines.every((line) => line.info?.hasError),
        missing: episodes > 0 && value > episodes,
        testing: busy,
      };
    });

    if (order.current.length > 0 && (testing || retestingSources.size > 0)) {
      const placeOf = (row: SourceRow) => {
        const place = order.current.indexOf(keyOf(row));
        return place < 0 ? order.current.length : place;
      };
      built.sort((a, b) => placeOf(a) - placeOf(b));
    } else {
      const rankOf = ({ bad, missing, line }: SourceRow) => ({
        bad,
        missing,
        kbps: speedKBps(line.info?.loadSpeed),
      });
      built.sort((a, b) => compareSources(rankOf(a), rankOf(b)));
    }
    order.current = built.map(keyOf);

    // 使用中的固定在最前面，播不了的話固定在最後面
    const pin = (row: SourceRow) => (row.current ? (failed ? 1 : -1) : 0);
    return built.sort((a, b) => pin(a) - pin(b));
  }, [
    displayedSources,
    currentSource,
    currentId,
    failed,
    value,
    testing,
    retestingSources,
    videoInfoMap,
    getSourceTestEntries,
  ]);

  const titles = episodes_titles?.length ? episodes_titles : NO_TITLES;
  // 弹幕/TMDB 提供了分集名称时，选集才用列表形式展示
  const hasNames = useMemo(
    () => !!richEpisodeNames?.some((name) => name?.trim()),
    [richEpisodeNames]
  );
  const isNetdisk = isNetdiskSource(currentSource);
  const rawNames = isNetdisk && view.rawNames && titles.length > 0;

  /** 房員跟著房主看，選集和換來源看得到但不能按 */
  const guard = (body: ReactNode) =>
    isRoomMember ? (
      <>
        {guestNote}
        <fieldset className='ui-pa-off ui-pa-b' disabled>
          {body}
        </fieldset>
      </>
    ) : (
      body
    );

  const aboutTab = { value: 'about' as const, label: '介紹' };
  const others = [
    { value: 'sources' as const, label: '換來源' },
    { value: 'danmaku' as const, label: '彈幕', disabled: waiting },
  ];

  return (
    <>
      <Tabs<PlayTab>
        label='播放頁的內容'
        value={activeTab}
        onChange={onTab}
        items={[
          ...(chat ? [{ value: 'chat' as const, label: chat.label }] : []),
          ...(single
            ? [aboutTab, ...others]
            : [
                {
                  value: 'episodes' as const,
                  label: '選集',
                  disabled: waiting,
                },
                ...others,
                aboutTab,
              ]),
        ]}
      />
      <div className='ui-play-b'>
        <div className='ui-pa-b'>
          {activeTab === 'chat' && chat?.body}
          {activeTab === 'episodes' &&
            guard(
              <EpisodeList
                total={totalEpisodes}
                titles={titles}
                names={richEpisodeNames}
                current={value}
                failed={failed}
                watched={watched}
                filter={episodeFilterConfig ?? undefined}
                perPage={episodesPerPage}
                list={rawNames || (hasNames && view.mode === 'list')}
                rawNames={rawNames}
                onSettings={isRoomMember ? undefined : openSettings}
                onPick={pickEpisode}
              />
            )}
          {activeTab === 'sources' &&
            guard(
              <SourceList
                rows={rows}
                episode={value}
                totalEpisodes={totalEpisodes}
                videoTitle={videoTitle}
                failed={failed}
                waiting={waiting}
                loading={sourceSearchLoading}
                error={sourceSearchError}
                searching={backgroundSourcesLoading}
                testingAll={testing || retestingSources.size > 0}
                onPick={pickSource}
                onLine={pickLine}
                onRetest={handleRetestSource}
                onRetestAll={retestAllSources}
                onRetrySearch={onRetrySourceSearch && retrySearch}
              />
            )}
          {activeTab === 'danmaku' && (
            <DanmakuPanel
              controls={danmaku}
              videoTitle={videoTitle || ''}
              currentEpisodeIndex={value - 1}
              onDanmakuSelect={onDanmakuSelect}
              currentSelection={currentDanmakuSelection || null}
              onUploadDanmaku={onUploadDanmaku}
              onEpisodesLoaded={onDanmakuEpisodesLoaded}
            />
          )}
          {activeTab === 'about' && about}
        </div>
      </div>

      <EpisodeFilterSettings
        isOpen={settingsOpen}
        onClose={() => onSettings(false)}
        onConfigUpdate={onFilterConfigUpdate}
        view={view}
        onView={(next) => {
          setView(next);
          localStorage.setItem('episodeViewMode', next.mode);
          localStorage.setItem('episodeShowRawNames', String(next.rawNames));
        }}
        titles={titles}
        hasNames={hasNames}
        isNetdisk={isNetdisk}
        onCorrect={() => setCorrecting(true)}
      />
      <EpisodeTitleCorrectDialog
        isOpen={correcting}
        onClose={() => setCorrecting(false)}
        videoTitle={videoTitle || ''}
        totalEpisodes={totalEpisodes}
        names={richEpisodeNames}
      />
    </>
  );
}
