/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import clsx from 'clsx';
import {
  ChevronRight,
  Ellipsis,
  Heart,
  PanelRightOpen,
  RefreshCw,
  Tv,
  Unplug,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import '@/styles/ui/play.css';

import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import {
  deleteFavorite,
  generateStorageKey,
  isFavorited as checkIsFavorited,
  isLiveAutoSpeedTestEnabled,
  isLivePlayRecordSavingEnabled,
  saveFavorite,
  savePlayRecord,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { supportsProgrammaticPictureInPicture } from '@/lib/ios-pwa';
import { parseCustomTimeFormat } from '@/lib/time';
import { TVBOX_LIVE_RELAY_PATH } from '@/lib/tvbox-live.shared';
import { useLiveSync } from '@/hooks/useLiveSync';
import { useFavorites } from '@/hooks/useMine';

import EpgScrollableRow, { EpgStrip } from '@/components/EpgScrollableRow';
import { useSite } from '@/components/SiteProvider';
import { Btn, Empty, Sec, Tabs, toast } from '@/components/ui';

import {
  type ChannelItem,
  type Guide,
  type LineTest,
  type LiveChannel,
  type LiveSource,
  clock,
  fetchGuide,
  HOUR,
  lineName,
  logoUrl,
  mergeChannels,
  minutes,
  seconds,
  showAt,
  toShows,
} from './channels';
import {
  ALL_GROUP,
  ChannelPanel,
  ChannelRow,
  ChannelSkel,
  FAV_GROUP,
  SourcePanel,
  useNow,
} from './panels';
import {
  type Flip,
  type Panel,
  type Stage,
  LiveError,
  LiveFrame,
  LiveLoading,
  LiveMore,
  Off,
  PlayerWait,
} from './shared';

// 扩展 HTMLVideoElement 类型以支持 hls 和 flv 属性
declare global {
  interface HTMLVideoElement {
    hls?: any;
    flv?: any;
  }
}

// 动态导入浏览器专用库
let Artplayer: any = null;
let Hls: any = null;
let flvjs: any = null;

type LiveTab = 'channels' | 'guide' | 'sources';

function LivePageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // 动态加载浏览器专用库
  useEffect(() => {
    if (typeof window !== 'undefined') {
      Promise.all([import('artplayer'), import('hls.js'), import('flv.js')])
        .then(([art, hls, flv]) => {
          Artplayer = art.default;
          Hls = hls.default;
          flvjs = flv.default;
          setLibsReady(true);
        })
        .catch((err) => {
          console.error('播放器沒有載入:', err);
          setError('播放器沒有載入');
        });

      const runtimeConfig = (window as any).RUNTIME_CONFIG;
      if (runtimeConfig?.LIVE_ENABLED === false) {
        router.replace('/');
      }
    }
  }, [router]);

  // -----------------------------------------------------------------------------
  // 状态变量（State）
  // -----------------------------------------------------------------------------
  const [loading, setLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<Stage>('loading');
  const [error, setError] = useState<string | null>(null);
  const [libsReady, setLibsReady] = useState(false);

  // 直播源相关
  const [liveSources, setLiveSources] = useState<LiveSource[]>([]);
  const [currentSource, setCurrentSource] = useState<LiveSource | null>(null);
  const currentSourceRef = useRef<LiveSource | null>(null);
  useEffect(() => {
    currentSourceRef.current = currentSource;
  }, [currentSource]);

  // 频道相关
  const [currentChannels, setCurrentChannels] = useState<LiveChannel[]>([]);
  const [currentChannel, setCurrentChannel] = useState<LiveChannel | null>(null);
  useEffect(() => {
    currentChannelRef.current = currentChannel;
  }, [currentChannel]);

  const [needLoadSource] = useState(searchParams.get('source'));
  const [needLoadChannel] = useState(searchParams.get('id'));

  // 播放器相关
  const [videoUrl, setVideoUrl] = useState('');
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  // 沒有畫面：off 連不上、format 格式播不了；wide 是別台也連不上，問題在整個來源
  const [trouble, setTrouble] = useState<{
    why: 'off' | 'format';
    wide?: boolean;
  } | null>(null);
  // lost：已經斷線，但還在播剩下的緩衝；播完才說連不上（off）
  const signalRef = useRef<'on' | 'lost' | 'off'>('on');
  // 每次換台加一，選同一台也會重新接上
  const [attempt, setAttempt] = useState(0);
  // 讀不到頻道的來源（和「真的沒有頻道」分開）
  const [badSources, setBadSources] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>('');
  const [flip, setFlip] = useState<Flip>('normal');

  // 切换直播源状态
  const [isSwitchingSource, setIsSwitchingSource] = useState(false);

  // 分组相关
  const [groupedChannels, setGroupedChannels] = useState<{ [key: string]: LiveChannel[] }>({});
  const [selectedGroup, setSelectedGroup] = useState<string>('');

  // Tab 切换
  const [activeTab, setActiveTab] = useState<LiveTab>('channels');

  // 频道列表收起状态
  const [isChannelListCollapsed, setIsChannelListCollapsed] = useState(false);

  // 搜索关键词
  const [searchKeyword, setSearchKeyword] = useState('');
  const searchRef = useRef('');
  // 頻道名稱多半是簡體，畫面會轉成繁體；找的時候兩邊都換成簡體再比
  const [toSimplified, setToSimplified] = useState<(text: string) => string>(
    () => (text: string) => text
  );
  const [lineTestResults, setLineTestResults] = useState<Record<string, LineTest>>({});
  const [liveAutoSpeedTest, setLiveAutoSpeedTest] = useState(false);

  // 节目单信息
  const [epgData, setEpgData] = useState<Guide | null>(null);

  // EPG 数据加载状态
  const [isEpgLoading, setIsEpgLoading] = useState(false);
  const [epgFailed, setEpgFailed] = useState(false);
  // 現在要的是哪一台的節目單；換台後才到的舊回應丟掉
  const epgForRef = useRef('');

  // 收藏状态
  const [favorited, setFavorited] = useState(false);
  const favoritedRef = useRef(false);
  const currentChannelRef = useRef<LiveChannel | null>(null);

  // 房主在看哪一台。還在讀頻道或換來源時先記著，好了再跟過去；
  // 同一台的重複通知不算，房員自己換台後不會一直被拉回去
  const [ownerAt, setOwnerAt] = useState<{
    id: string;
    source?: string;
  } | null>(null);
  const followedRef = useRef(ownerAt);

  // 观影室同步功能
  const liveSync = useLiveSync({
    currentChannelId: currentChannel?.id || '',
    currentChannelName: currentChannel?.name || '',
    currentChannelUrl: currentChannel?.url || '',
    currentSourceKey: currentSource?.key,
    onChannelChange: (id, source) =>
      setOwnerAt((last) =>
        last?.id === id && last.source === source ? last : { id, source }
      ),
  });

  useEffect(() => {
    if (loading || isSwitchingSource || followedRef.current === ownerAt) return;
    followedRef.current = ownerAt;
    if (!ownerAt) return;
    if (ownerAt.source && ownerAt.source !== currentSource?.key) {
      const source = liveSources.find((s) => s.key === ownerAt.source);
      if (source) handleSourceChange(source, ownerAt.id);
      return;
    }
    const channel = currentChannels.find((c) => c.id === ownerAt.id);
    // 已經在看就不要重新接
    if (channel && channel.id !== currentChannel?.id) {
      handleChannelChange(channel);
    }
  }, [ownerAt, loading, isSwitchingSource]);

  // EPG数据清洗函数 - 去除重叠的节目，保留时间较短的，显示今日节目（18点后包含明天10点前的节目）
  const cleanEpgData = (programs: Array<{ start: string; end: string; title: string }>) => {
    if (!programs || programs.length === 0) return programs;

    // 获取当前时间
    const now = new Date();
    const currentHour = now.getHours();

    // 获取今日日期（只考虑年月日，忽略时间）
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const todayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

    // 如果当前时间超过18点，扩展到明天10点
    let endTime = todayEnd;
    if (currentHour >= 18) {
      // 明天10点
      endTime = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 10, 0, 0);
    }

    // 首先过滤出符合时间范围的节目（包括跨天节目）
    const filteredPrograms = programs.filter(program => {
      const programStart = parseCustomTimeFormat(program.start);
      const programEnd = parseCustomTimeFormat(program.end);

      // 使用时间戳进行比较
      const programStartTime = programStart.getTime();
      const programEndTime = programEnd.getTime();
      const todayStartTime = todayStart.getTime();
      const endTimeValue = endTime.getTime();

      // 节目的开始时间在范围内，或者节目在范围内播放（开始时间早于范围开始，但结束时间在范围内）
      return programStartTime < endTimeValue && programEndTime > todayStartTime;
    });

    // 按开始时间排序
    const sortedPrograms = [...filteredPrograms].sort((a, b) => {
      const startA = parseCustomTimeFormat(a.start).getTime();
      const startB = parseCustomTimeFormat(b.start).getTime();
      return startA - startB;
    });

    const cleanedPrograms: Array<{ start: string; end: string; title: string }> = [];

    for (let i = 0; i < sortedPrograms.length; i++) {
      const currentProgram = sortedPrograms[i];
      const currentStart = parseCustomTimeFormat(currentProgram.start);
      const currentEnd = parseCustomTimeFormat(currentProgram.end);

      // 检查是否与已添加的节目重叠
      let hasOverlap = false;

      for (const existingProgram of cleanedPrograms) {
        const existingStart = parseCustomTimeFormat(existingProgram.start);
        const existingEnd = parseCustomTimeFormat(existingProgram.end);

        // 检查时间重叠（考虑完整的日期和时间）
        if (
          (currentStart >= existingStart && currentStart < existingEnd) || // 当前节目开始时间在已存在节目时间段内
          (currentEnd > existingStart && currentEnd <= existingEnd) || // 当前节目结束时间在已存在节目时间段内
          (currentStart <= existingStart && currentEnd >= existingEnd) // 当前节目完全包含已存在节目
        ) {
          hasOverlap = true;
          break;
        }
      }

      // 如果没有重叠，则添加该节目
      if (!hasOverlap) {
        cleanedPrograms.push(currentProgram);
      } else {
        // 如果有重叠，检查是否需要替换已存在的节目
        for (let j = 0; j < cleanedPrograms.length; j++) {
          const existingProgram = cleanedPrograms[j];
          const existingStart = parseCustomTimeFormat(existingProgram.start);
          const existingEnd = parseCustomTimeFormat(existingProgram.end);

          // 检查是否与当前节目重叠（考虑完整的日期和时间）
          if (
            (currentStart >= existingStart && currentStart < existingEnd) ||
            (currentEnd > existingStart && currentEnd <= existingEnd) ||
            (currentStart <= existingStart && currentEnd >= existingEnd)
          ) {
            // 计算节目时长
            const currentDuration = currentEnd.getTime() - currentStart.getTime();
            const existingDuration = existingEnd.getTime() - existingStart.getTime();

            // 如果当前节目时间更短，则替换已存在的节目
            if (currentDuration < existingDuration) {
              cleanedPrograms[j] = currentProgram;
            }
            break;
          }
        }
      }
    }

    return cleanedPrograms;
  };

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

  // 播放器引用
  const artPlayerRef = useRef<any>(null);
  const artRef = useRef<HTMLDivElement | null>(null);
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

  // 记录自动测速已处理过的「直播源:分组」，避免重复测速
  const autoTestedGroupRef = useRef<string>('');
  // 当前测速会话的中断控制器：自动/手动测速共用，切换分组或直播源时统一中断
  const testAbortRef = useRef<AbortController | null>(null);
  // 這一台沒有畫面時試別台用的；換台或離開頁面就中斷
  const probeAbortRef = useRef<AbortController | null>(null);
  // 離開頁面了：還沒讀完的頻道晚回來，不能再去改網址
  const goneRef = useRef(false);
  // 正在测速的线路 key（同步锁，避免自动/手动在同一帧内重复测同一条线路）
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  // lineTestResults 的同步镜像：handleTestLines 内部逻辑据此判断「已完成/在测」
  const lineTestResultsRef = useRef<Record<string, LineTest>>({});

  // -----------------------------------------------------------------------------
  // 工具函数（Utils）
  // -----------------------------------------------------------------------------

  // 获取直播源列表
  const fetchLiveSources = async () => {
    try {
      setLoadingStage('fetching');

      // 获取 AdminConfig 中的直播源信息
      const response = await fetch('/api/live/sources');
      if (response.status === 403) {
        setError('你的帳號不能看電視直播');
        setLoading(false);
        return;
      }
      const result = response.ok ? await response.json() : null;
      if (!result?.success) {
        throw new Error(result?.error || `HTTP ${response.status}`);
      }

      const sources = result.data;
      setLiveSources(sources);

      if (sources.length > 0) {
        // 默认选中第一个源
        const firstSource = sources[0];
        if (needLoadSource) {
          const foundSource = sources.find((s: LiveSource) => s.key === needLoadSource);
          if (foundSource) {
            setCurrentSource(foundSource);
            await fetchChannels(foundSource);
          } else {
            setCurrentSource(firstSource);
            await fetchChannels(firstSource);
          }
        } else {
          setCurrentSource(firstSource);
          await fetchChannels(firstSource);
        }
      }

      setLoadingStage('ready');

      setTimeout(() => {
        setLoading(false);
      }, 1000);
    } catch (err) {
      console.error('获取直播源失败:', err);
      setError('讀不到直播來源');
      setLoading(false);
    }
  };

  // 获取频道列表
  const fetchChannels = async (source: LiveSource, wanted = needLoadChannel) => {
    try {
      setIsVideoLoading(true);
      setBadSources((prev) => prev.filter((key) => key !== source.key));

      // 从 cachedLiveChannels 获取频道信息
      const response = await fetch(
        `/api/live/channels?source=${encodeURIComponent(source.key)}`
      );
      // 404 是來源讀得到、但一台都沒有
      if (!response.ok && response.status !== 404) {
        throw new Error(`HTTP ${response.status}`);
      }

      const result = response.ok ? await response.json() : { success: true };
      if (goneRef.current) return;
      if (!result.success) {
        throw new Error(result.error || '获取频道列表失败');
      }

      const channelsData = result.data;
      if (!channelsData || channelsData.length === 0) {
        // 不抛出错误，而是设置空频道列表
        setCurrentChannels([]);
        setGroupedChannels({});
        setActiveTab('sources');

        // 更新直播源的频道数为 0
        setLiveSources(prevSources =>
          prevSources.map(s =>
            s.key === source.key ? { ...s, channelNumber: 0 } : s
          )
        );

        setIsVideoLoading(false);
        return;
      }

      // 转换频道数据格式
      const channels: LiveChannel[] = channelsData.map((channel: any) => ({
        id: channel.id,
        tvgId: channel.tvgId || channel.name,
        name: channel.name,
        logo: channel.logo,
        group: channel.group || '其他',
        url: channel.url
      }));

      setCurrentChannels(channels);

      // 更新直播源的频道数
      setLiveSources(prevSources =>
        prevSources.map(s =>
          s.key === source.key ? { ...s, channelNumber: channels.length } : s
        )
      );

      // 默认选中第一个频道
      if (channels.length > 0) {
        let selectedChannel: LiveChannel | null = null;

        if (wanted) {
          const foundChannel = channels.find((c: LiveChannel) => c.id === wanted);
          if (foundChannel) {
            selectedChannel = foundChannel;
            setCurrentChannel(foundChannel);
            setVideoUrl(foundChannel.url);
          } else {
            selectedChannel = channels[0];
            setCurrentChannel(channels[0]);
            setVideoUrl(channels[0].url);
          }
        } else {
          selectedChannel = channels[0];
          setCurrentChannel(channels[0]);
          setVideoUrl(channels[0].url);
        }

        // 异步获取初始频道的节目单（不阻塞页面加载）
        if (selectedChannel) {
          fetchEpgData(selectedChannel, source);

          // 保存播放记录（由本地设置控制，默认关闭）
          if (isLivePlayRecordSavingEnabled()) {
            try {
              await savePlayRecord(`live_${source.key}`, `live_${selectedChannel.id}`, {
                title: selectedChannel.name,
                source_name: source.name,
                year: '',
                cover: logoUrl(selectedChannel.logo, source.key),
                index: 1,
                total_episodes: 1,
                play_time: 0,
                total_time: 0,
                save_time: Date.now(),
                search_title: '',
                origin: 'live',
              });
            } catch (err) {
              console.error('保存播放记录失败:', err);
            }
          }

          // 更新URL参数
          const newSearchParams = new URLSearchParams(searchParams.toString());
          newSearchParams.set('source', source.key);
          newSearchParams.set('id', selectedChannel.id);

          const newUrl = `?${newSearchParams.toString()}`;
          router.replace(newUrl);
        }
      }

      // 按分组组织频道
      const grouped = channels.reduce((acc, channel) => {
        const group = channel.group || '其他';
        if (!acc[group]) {
          acc[group] = [];
        }
        acc[group].push(channel);
        return acc;
      }, {} as { [key: string]: LiveChannel[] });

      setGroupedChannels(grouped);

      // 默认选中当前加载的channel所在的分组，如果没有则选中第一个分组
      let targetGroup = '';
      if (wanted) {
        const foundChannel = channels.find((c: LiveChannel) => c.id === wanted);
        if (foundChannel) {
          targetGroup = foundChannel.group || '其他';
        }
      }

      // 如果目标分组不存在，则使用第一个分组
      if (!targetGroup || !grouped[targetGroup]) {
        targetGroup = Object.keys(grouped)[0] || '';
      }

      setSelectedGroup(targetGroup);
      setActiveTab('channels');
    } catch (err) {
      console.error('获取频道列表失败:', err);
      setCurrentChannels([]);
      setGroupedChannels({});
      setBadSources((prev) => [...prev, source.key]);
      setActiveTab('sources');
      setIsVideoLoading(false);
    }
  };

  // 切换直播源；wanted 是跟著房主過去時要看的那一台
  const handleSourceChange = async (source: LiveSource, wanted?: string) => {
    try {
      // 设置切换状态，锁住频道切换器
      setIsSwitchingSource(true);

      // 首先销毁当前播放器
      cleanupPlayer();

      // 上一個來源的頻道、節目單、關鍵字都不留
      setCurrentChannel(null);
      setVideoUrl('');
      epgForRef.current = '';
      setEpgData(null);
      setSearchKeyword('');

      setCurrentSource(source);
      await fetchChannels(source, wanted);
      if (goneRef.current) return;

      // 更新URL参数 - 切换直播源时清除频道id，因为新的直播源会有不同的频道列表
      const newSearchParams = new URLSearchParams(searchParams.toString());
      newSearchParams.set('source', source.key);
      if (wanted) newSearchParams.set('id', wanted);
      else newSearchParams.delete('id'); // 清除频道id

      const newUrl = `?${newSearchParams.toString()}`;
      router.replace(newUrl);
    } catch (err) {
      console.error('切换直播源失败:', err);
      // 不设置错误，保持当前状态
    } finally {
      // 切换完成，解锁频道切换器
      setIsSwitchingSource(false);
    }
  };

  // 获取节目单信息的辅助函数。同一台再問一次時，原本的先留著，問不到也不動
  const fetchEpgData = async (channel: LiveChannel, source: LiveSource) => {
    const key = `${source.key}:${channel.id}`;
    const keep = epgForRef.current === key && Boolean(epgData);
    epgForRef.current = key;
    if (!keep) setEpgData(null);
    setEpgFailed(false);
    if (!channel.tvgId) {
      setIsEpgLoading(false);
      return;
    }
    setIsEpgLoading(!keep);
    try {
      const guide = await fetchGuide(source.key, channel.tvgId);
      if (epgForRef.current !== key) return;
      // 清洗EPG数据，去除重叠的节目
      setEpgData({ ...guide, programs: cleanEpgData(guide.programs) });
    } catch (error) {
      console.error('获取节目单信息失败:', error);
      if (epgForRef.current === key && !keep) setEpgFailed(true);
    } finally {
      if (epgForRef.current === key) setIsEpgLoading(false);
    }
  };

  // 切换频道
  const handleChannelChange = async (channel: LiveChannel) => {
    // 如果正在切换直播源，则禁用频道切换
    if (isSwitchingSource) return;

    // 首先销毁当前播放器
    cleanupPlayer();

    setCurrentChannel(channel);
    setVideoUrl(channel.url);
    setAttempt((count) => count + 1);

    // 更新URL参数
    if (currentSource) {
      const newSearchParams = new URLSearchParams(searchParams.toString());
      newSearchParams.set('source', currentSource.key);
      newSearchParams.set('id', channel.id);

      const newUrl = `?${newSearchParams.toString()}`;
      router.replace(newUrl);
    }

    // 获取节目单信息
    if (currentSource) {
      await fetchEpgData(channel, currentSource);
    }

    // 保存播放记录（由本地设置控制，默认关闭）
    if (currentSource && isLivePlayRecordSavingEnabled()) {
      try {
        await savePlayRecord(`live_${currentSource.key}`, `live_${channel.id}`, {
          title: channel.name,
          source_name: currentSource.name,
          year: '',
          cover: logoUrl(channel.logo, currentSource.key),
          index: 1,
          total_episodes: 1,
          play_time: 0,
          total_time: 0,
          save_time: Date.now(),
          search_title: '',
          origin: 'live',
        });
      } catch (err) {
        console.error('保存播放记录失败:', err);
      }
    }
  };

  // 初始化Anime4K超分
  const initAnime4K = async () => {
    if (!artPlayerRef.current?.video) return;

    let frameRequestId: number | null = null;
    let outputCanvas: HTMLCanvasElement | null = null;

    try {
      if (anime4kRef.current) {
        anime4kRef.current.stop?.();
        anime4kRef.current = null;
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
          if (video.videoWidth && video.videoHeight) {
            video.removeEventListener('loadedmetadata', handler);
            resolve();
          }
        });
      }

      if (!video.videoWidth || !video.videoHeight) {
        throw new Error('无法获取视频尺寸');
      }

      // 检测是否为Firefox
      const isFirefox = navigator.userAgent.toLowerCase().includes('firefox');

      // 创建输出canvas
      outputCanvas = document.createElement('canvas');
      const container = artPlayerRef.current.template.$video.parentElement;

      const scale = anime4kScaleRef.current;
      outputCanvas.width = Math.floor(video.videoWidth * scale);
      outputCanvas.height = Math.floor(video.videoHeight * scale);

      if (!outputCanvas.width || !outputCanvas.height ||
          !isFinite(outputCanvas.width) || !isFinite(outputCanvas.height)) {
        throw new Error(`outputCanvas尺寸无效: ${outputCanvas.width}x${outputCanvas.height}`);
      }

      outputCanvas.style.position = 'absolute';
      outputCanvas.style.top = '0';
      outputCanvas.style.left = '0';
      outputCanvas.style.width = '100%';
      outputCanvas.style.height = '100%';
      outputCanvas.style.objectFit = 'contain';
      outputCanvas.style.cursor = 'pointer';
      outputCanvas.style.zIndex = '1';
      outputCanvas.style.backgroundColor = 'transparent';

      // Firefox兼容性处理
      let sourceCanvas: HTMLCanvasElement | null = null;
      let sourceCtx: CanvasRenderingContext2D | null = null;

      if (isFirefox) {
        sourceCanvas = document.createElement('canvas');
        const canvasW = Math.floor(video.videoWidth);
        const canvasH = Math.floor(video.videoHeight);
        sourceCanvas.width = canvasW;
        sourceCanvas.height = canvasH;

        if (!sourceCanvas.width || !sourceCanvas.height) {
          throw new Error(`sourceCanvas尺寸无效: ${sourceCanvas.width}x${sourceCanvas.height}`);
        }

        sourceCtx = sourceCanvas.getContext('2d', {
          willReadFrequently: true,
          alpha: false
        });

        if (!sourceCtx) {
          throw new Error('无法创建2D上下文');
        }

        if (video.readyState >= video.HAVE_CURRENT_DATA) {
          sourceCtx.drawImage(video, 0, 0, sourceCanvas.width, sourceCanvas.height);
        }
      }

      // 监听点击和双击事件
      const handleCanvasClick = () => {
        if (artPlayerRef.current) {
          artPlayerRef.current.toggle();
        }
      };
      const handleCanvasDblClick = () => {
        if (artPlayerRef.current) {
          artPlayerRef.current.fullscreen = !artPlayerRef.current.fullscreen;
        }
      };
      outputCanvas.addEventListener('click', handleCanvasClick);
      outputCanvas.addEventListener('dblclick', handleCanvasDblClick);

      // 隐藏原始video
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      video.style.position = 'absolute';
      video.style.zIndex = '-1';

      container.insertBefore(outputCanvas, video);

      // Firefox视频帧捕获
      if (isFirefox && sourceCtx && sourceCanvas) {
        const captureVideoFrame = () => {
          if (sourceCtx && sourceCanvas && video.readyState >= video.HAVE_CURRENT_DATA) {
            sourceCtx.drawImage(video, 0, 0, sourceCanvas.width, sourceCanvas.height);
          }
          frameRequestId = requestAnimationFrame(captureVideoFrame);
        };
        captureVideoFrame();
      }

      // 动态导入anime4k-webgpu
      const { render: anime4kRender, ModeA, ModeB, ModeC, ModeAA, ModeBB, ModeCA } = await import(
        /* webpackChunkName: "anime4k-webgpu" */
        /* webpackMode: "lazy" */
        'anime4k-webgpu'
      );

      let ModeClass: any;
      const modeName = anime4kModeRef.current;

      switch (modeName) {
        case 'ModeA': ModeClass = ModeA; break;
        case 'ModeB': ModeClass = ModeB; break;
        case 'ModeC': ModeClass = ModeC; break;
        case 'ModeAA': ModeClass = ModeAA; break;
        case 'ModeBB': ModeClass = ModeBB; break;
        case 'ModeCA': ModeClass = ModeCA; break;
        default: ModeClass = ModeA;
      }

      const renderConfig: any = {
        video: isFirefox ? sourceCanvas : video,
        canvas: outputCanvas,
        pipelineBuilder: (device: GPUDevice, inputTexture: GPUTexture) => {
          if (!outputCanvas) {
            throw new Error('outputCanvas is null in pipelineBuilder');
          }
          const mode = new ModeClass({
            device,
            inputTexture,
            nativeDimensions: {
              width: Math.floor(video.videoWidth),
              height: Math.floor(video.videoHeight),
            },
            targetDimensions: {
              width: Math.floor(outputCanvas.width),
              height: Math.floor(outputCanvas.height),
            },
          });
          return [mode];
        },
      };

      const controller = await anime4kRender(renderConfig);

      anime4kRef.current = {
        controller,
        canvas: outputCanvas,
        sourceCanvas: isFirefox ? sourceCanvas : null,
        frameRequestId: isFirefox ? frameRequestId : null,
        handleCanvasClick,
        handleCanvasDblClick,
      };
      syncAnime4KCanvasFlip();

      console.log('Anime4K超分已启用，模式:', anime4kModeRef.current, '倍数:', scale);
    } catch (err) {
      console.error('初始化Anime4K失败:', err);

      // 清理已创建的资源
      if (frameRequestId) {
        cancelAnimationFrame(frameRequestId);
      }

      if (outputCanvas && outputCanvas.parentNode) {
        outputCanvas.parentNode.removeChild(outputCanvas);
      }

      if (artPlayerRef.current?.video) {
        artPlayerRef.current.video.style.opacity = '1';
        artPlayerRef.current.video.style.pointerEvents = 'auto';
        artPlayerRef.current.video.style.position = '';
        artPlayerRef.current.video.style.zIndex = '';
      }

      // 重新抛出错误，让调用者知道失败了
      throw err;
    }
  };

  // 清理Anime4K
  const cleanupAnime4K = async () => {
    if (anime4kRef.current) {
      try {
        if (anime4kRef.current.frameRequestId) {
          cancelAnimationFrame(anime4kRef.current.frameRequestId);
        }

        anime4kRef.current.controller?.stop?.();

        if (anime4kRef.current.canvas) {
          if (anime4kRef.current.handleCanvasClick) {
            anime4kRef.current.canvas.removeEventListener('click', anime4kRef.current.handleCanvasClick);
          }
          if (anime4kRef.current.handleCanvasDblClick) {
            anime4kRef.current.canvas.removeEventListener('dblclick', anime4kRef.current.handleCanvasDblClick);
          }
        }

        if (anime4kRef.current.canvas && anime4kRef.current.canvas.parentNode) {
          anime4kRef.current.canvas.parentNode.removeChild(anime4kRef.current.canvas);
        }

        if (anime4kRef.current.sourceCanvas) {
          const ctx = anime4kRef.current.sourceCanvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, anime4kRef.current.sourceCanvas.width, anime4kRef.current.sourceCanvas.height);
          }
        }

        anime4kRef.current = null;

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

  /** 開不起來就關掉，不要讓開關寫著開、畫面卻沒變 */
  const startAnime4K = async () => {
    if (!artPlayerRef.current?.video) {
      toast('等畫面出來再開畫質增強', { bad: true });
      return false;
    }
    try {
      await cleanupAnime4K();
      await initAnime4K();
      return true;
    } catch {
      toast('這個裝置開不了畫質增強，已經關掉', { bad: true });
      return false;
    }
  };

  const toggleAnime4K = async (enabled: boolean) => {
    setAnime4kEnabled(enabled);
    let on = enabled;
    if (enabled) on = await startAnime4K();
    else await cleanupAnime4K();
    setAnime4kEnabled(on);
    localStorage.setItem('enable_anime4k', String(on));
  };

  const changeAnime4KMode = async (mode: string) => {
    setAnime4kMode(mode);
    anime4kModeRef.current = mode;
    localStorage.setItem('anime4k_mode', mode);
    if (anime4kEnabledRef.current && !(await startAnime4K())) {
      toggleAnime4K(false);
    }
  };

  const changeAnime4KScale = async (scale: number) => {
    setAnime4kScale(scale);
    anime4kScaleRef.current = scale;
    localStorage.setItem('anime4k_scale', scale.toString());
    if (anime4kEnabledRef.current && !(await startAnime4K())) {
      toggleAnime4K(false);
    }
  };

  // 清理播放器资源的统一函数
  const cleanupPlayer = () => {
    setTrouble(null);
    signalRef.current = 'on';

    // 清理Anime4K
    cleanupAnime4K();

    if (artPlayerRef.current) {
      try {
        // 先暂停播放
        if (artPlayerRef.current.video) {
          artPlayerRef.current.video.pause();
          artPlayerRef.current.video.src = '';
          artPlayerRef.current.video.load();
        }

        // 销毁 HLS 实例
        if (artPlayerRef.current.video && artPlayerRef.current.video.hls) {
          artPlayerRef.current.video.hls.destroy();
          artPlayerRef.current.video.hls = null;
        }

        // 销毁 FLV 实例 - 增强清理逻辑
        if (artPlayerRef.current.video && artPlayerRef.current.video.flv) {
          try {
            // 先停止加载
            if (artPlayerRef.current.video.flv.unload) {
              artPlayerRef.current.video.flv.unload();
            }
            // 销毁播放器
            artPlayerRef.current.video.flv.destroy();
            // 确保引用被清空
            artPlayerRef.current.video.flv = null;
          } catch (flvError) {
            console.warn('FLV实例销毁时出错:', flvError);
            // 强制清空引用
            artPlayerRef.current.video.flv = null;
          }
        }

        // 移除所有事件监听器
        artPlayerRef.current.off('ready');
        artPlayerRef.current.off('loadstart');
        artPlayerRef.current.off('loadeddata');
        artPlayerRef.current.off('canplay');
        artPlayerRef.current.off('waiting');
        artPlayerRef.current.off('error');

        // 销毁 ArtPlayer 实例
        artPlayerRef.current.destroy();
        artPlayerRef.current = null;
      } catch (err) {
        console.warn('清理播放器资源时出错:', err);
        artPlayerRef.current = null;
      }
    }
  };

  // 确保视频源正确设置
  const ensureVideoSource = (video: HTMLVideoElement | null, url: string) => {
    if (!video || !url) return;
    const sources = Array.from(video.getElementsByTagName('source'));
    const existed = sources.some((s) => s.src === url);
    if (!existed) {
      // 移除旧的 source，保持唯一
      sources.forEach((s) => s.remove());
      const sourceEl = document.createElement('source');
      sourceEl.src = url;
      video.appendChild(sourceEl);
    }

    // 始终允许远程播放（AirPlay / Cast）
    video.disableRemotePlayback = false;
    // 如果曾经有禁用属性，移除之
    if (video.hasAttribute('disableRemotePlayback')) {
      video.removeAttribute('disableRemotePlayback');
    }
  };

  const favorites = useFavorites();
  const favoriteKeys = useMemo(
    () => new Set(favorites?.map((favorite) => favorite.key)),
    [favorites]
  );

  // 同名的先合成一台，再看分組和關鍵字
  const allItems = useMemo(
    () => mergeChannels(currentChannels),
    [currentChannels]
  );
  const matches = (
    item: ChannelItem,
    group: string,
    keyword: string,
    convert = toSimplified
  ) => {
    if (group === FAV_GROUP) {
      const saved = item.channels.some((channel) =>
        favoriteKeys.has(
          generateStorageKey(`live_${currentSource?.key}`, `live_${channel.id}`)
        )
      );
      if (!saved) return false;
    } else if (group !== ALL_GROUP && item.group !== group) return false;
    const word = keyword.trim().toLowerCase();
    return !word || convert(item.name.toLowerCase()).includes(convert(word));
  };
  const shownItems = useMemo(
    () =>
      allItems.filter((item) => matches(item, selectedGroup, searchKeyword)),
    [allItems, selectedGroup, searchKeyword, favoriteKeys, toSimplified]
  );

  const getLineTestKey = (channel: LiveChannel) => {
    return `${currentSourceRef.current?.key || currentSource?.key || ''}:${channel.id}:${channel.url}`;
  };

  // 从测速结果中选出最优线路。刚测完时要传入即时结果，state 还没更新
  const getBestTestedLine = (channels: LiveChannel[], results: Record<string, LineTest> = lineTestResults) => {
    const okChannels = channels
      .map((channel) => ({ channel, result: results[getLineTestKey(channel)] }))
      .filter((item): item is { channel: LiveChannel; result: LineTest } => item.result?.status === 'ok');

    if (okChannels.length === 0) return null;

    return okChannels.sort((a, b) => {
      const speedDiff = (b.result.speedKBps || 0) - (a.result.speedKBps || 0);
      if (Math.abs(speedDiff) > 1) return speedDiff;
      return (a.result.firstByteMs || Number.MAX_SAFE_INTEGER) - (b.result.firstByteMs || Number.MAX_SAFE_INTEGER);
    })[0].channel;
  };

  const getPreferredLine = (channels: LiveChannel[]) => {
    if (!channels || channels.length === 0) return null;
    const activeLine = currentChannel ? channels.find((channel) => channel.id === currentChannel.id) : null;
    return activeLine || getBestTestedLine(channels) || channels[0];
  };

  // 清單上寫的測試結果：有一條通就寫最好的那條，全部不通才寫連不上
  const getItemTest = (item: ChannelItem) => {
    const best = getBestTestedLine(item.channels);
    if (best) return lineTestResults[getLineTestKey(best)];
    const results = item.channels.map((channel) => lineTestResults[getLineTestKey(channel)]);
    return (
      results.find((result) => result?.status === 'testing') ??
      (results.every((result) => result?.status === 'fail') ? results[0] : undefined)
    );
  };

  const isTestingLineGroup = (channels: LiveChannel[]) => {
    return channels.some((channel) => {
      const key = getLineTestKey(channel);
      // 同步锁优先，避免自动/手动在同一帧内重复测同一条线路
      return inFlightKeysRef.current.has(key) || lineTestResults[key]?.status === 'testing';
    });
  };

  // 复用或新建当前测速会话的中断控制器（已中断则重建）
  const ensureTestSignal = () => {
    if (!testAbortRef.current || testAbortRef.current.signal.aborted) {
      testAbortRef.current = new AbortController();
    }
    return testAbortRef.current.signal;
  };

  // 中断当前所有测速（自动 + 手动）
  const abortLiveTests = () => {
    testAbortRef.current?.abort();
    testAbortRef.current = null;
  };

  // 更新测速结果（同时同步 ref，供 handleTestLines 内部同步读取）
  const commitTestResults = (next: Record<string, LineTest>) => {
    lineTestResultsRef.current = next;
    setLineTestResults(next);
  };

  const resolveClientUrl = (baseUrl: string, relativePath: string) => {
    try {
      if (/^https?:\/\//i.test(relativePath)) return relativePath;
      if (relativePath.startsWith('//')) {
        const base = new URL(baseUrl, window.location.href);
        return `${base.protocol}${relativePath}`;
      }
      return new URL(relativePath, new URL(baseUrl, window.location.href)).href;
    } catch {
      return relativePath;
    }
  };

  const findFirstPlayableLine = (content: string) => {
    return content
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#')) || '';
  };

  const getClientTestUrl = (rawUrl: string, source?: LiveSource | null) => {
    if (rawUrl.startsWith(`${TVBOX_LIVE_RELAY_PATH}?`)) return rawUrl;
    const proxyMode = source?.proxyMode || 'full';
    const lower = rawUrl.toLowerCase();
    const path = lower.split('?')[0];
    const isM3u = path.endsWith('.m3u8') || path.endsWith('.m3u') || lower.includes('.m3u8') || lower.includes('.m3u');
    const isProgressive = path.endsWith('.flv') || path.endsWith('.mp4') || lower.includes('.flv?') || lower.includes('.mp4?');

    if (isProgressive || proxyMode === 'direct') return rawUrl;

    // 和实际播放链路保持一致：full 测代理后的分片，m3u8-only 测直连分片。
    if (isM3u || !isProgressive) {
      return `/api/proxy/m3u8?url=${encodeURIComponent(rawUrl)}&moontv-source=${encodeURIComponent(source?.key || '')}${proxyMode === 'm3u8-only' ? '&allowCORS=true' : ''}`;
    }

    return rawUrl;
  };

  const fetchTextByClient = async (url: string, signal: AbortSignal) => {
    const startedAt = performance.now();
    const response = await fetch(url, { cache: 'no-store', signal });
    const firstByteMs = performance.now() - startedAt;
    if (!response.ok) {
      response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    }
    const text = await response.text();
    return { text, finalUrl: response.url || url, firstByteMs };
  };

  const sampleByClient = async (url: string, signal: AbortSignal) => {
    const startedAt = performance.now();
    const response = await fetch(url, { cache: 'no-store', signal });
    if (!response.ok) {
      response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    }
    if (!response.body) throw new Error('empty body');

    const reader = response.body.getReader();
    let firstByteAt = 0;
    let bytesRead = 0;
    const sampleBytes = 512 * 1024;

    try {
      while (bytesRead < sampleBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value?.byteLength) {
          if (!firstByteAt) firstByteAt = performance.now();
          bytesRead += value.byteLength;
        }
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
      try {
        response.body.cancel();
      } catch {
        // ignore
      }
    }

    const endedAt = performance.now();
    const firstByteMs = (firstByteAt || endedAt) - startedAt;
    const transferMs = Math.max(1, endedAt - (firstByteAt || startedAt));
    const speedKBps = bytesRead > 0 ? (bytesRead / 1024) / (transferMs / 1000) : 0;

    return {
      firstByteMs: Math.round(firstByteMs),
      speedKBps: Math.round(speedKBps * 10) / 10,
      bytesRead,
    };
  };

  const testLiveLine = async (channel: LiveChannel, externalSignal?: AbortSignal): Promise<LineTest> => {
    const controller = new AbortController();
    // 外部中断（如切换分组）时立即终止本条测速
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    const source = currentSourceRef.current || currentSource;
    const testUrl = getClientTestUrl(channel.url, source);
    const lowerTestUrl = testUrl.toLowerCase();

    try {
      const shouldTreatAsM3u8 =
        lowerTestUrl.includes('.m3u') ||
        lowerTestUrl.includes('/api/proxy/m3u8');

      if (shouldTreatAsM3u8) {
        const manifest = await fetchTextByClient(testUrl, controller.signal);
        let mediaLine = findFirstPlayableLine(manifest.text);
        if (!mediaLine) throw new Error('empty m3u8');

        let mediaUrl = resolveClientUrl(manifest.finalUrl, mediaLine);

        if (manifest.text.includes('#EXT-X-STREAM-INF') || mediaUrl.toLowerCase().includes('.m3u')) {
          const child = await fetchTextByClient(mediaUrl, controller.signal);
          mediaLine = findFirstPlayableLine(child.text);
          if (!mediaLine) throw new Error('empty child m3u8');
          mediaUrl = resolveClientUrl(child.finalUrl, mediaLine);
        }

        const sample = await sampleByClient(mediaUrl, controller.signal);
        return {
          status: 'ok',
          type: 'm3u8',
          firstByteMs: Math.round(manifest.firstByteMs + sample.firstByteMs),
          speedKBps: sample.speedKBps,
          bytesRead: sample.bytesRead,
          testedAt: Date.now(),
        };
      }

      const sample = await sampleByClient(testUrl, controller.signal);
      return {
        status: 'ok',
        type: lowerTestUrl.includes('.flv') ? 'flv' : lowerTestUrl.includes('.mp4') ? 'mp4' : 'unknown',
        firstByteMs: sample.firstByteMs,
        speedKBps: sample.speedKBps,
        bytesRead: sample.bytesRead,
        testedAt: Date.now(),
      };
    } catch (error) {
      return {
        status: 'fail',
        type: 'unknown',
        firstByteMs: 0,
        speedKBps: 0,
        bytesRead: 0,
        testedAt: Date.now(),
        error: error instanceof Error ? error.message : '客户端测速失败',
      };
    } finally {
      window.clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  };

  const handleTestLines = async (
    channels: LiveChannel[],
    signal?: AbortSignal,
    skipCompleted = false
  ): Promise<Record<string, LineTest>> => {
    if (!channels.length) return {};

    const pendingChannels = channels;
    const results: Record<string, LineTest> = {};

    // 中断时清理尚未出结果的「测速中」状态，避免 UI 卡在加载中
    const clearPendingTesting = () => {
      const next = { ...lineTestResultsRef.current };
      pendingChannels.forEach((channel) => {
        const key = getLineTestKey(channel);
        if (next[key]?.status === 'testing') {
          delete next[key];
        }
      });
      commitTestResults(next);
    };

    if (signal?.aborted) return results;

    // 每 5 个一组并发测速，一组测完再测下一组
    const batchSize = 5;
    const runBatch = async (batch: LiveChannel[]) => {
      const startedAt = Date.now();
      // 只把真正开始测的这一组标记为「测速中」，尚未轮到的线路保持可手动测
      const next = { ...lineTestResultsRef.current };
      batch.forEach((channel) => {
        const key = getLineTestKey(channel);
        next[key] = { status: 'testing', testedAt: startedAt };
        inFlightKeysRef.current.add(key);
      });
      commitTestResults(next);

      await Promise.all(
        batch.map(async (channel) => {
          const key = getLineTestKey(channel);
          try {
            const result = await testLiveLine(channel, signal);
            // 已被中断则丢弃本条结果
            if (signal?.aborted) return;
            results[key] = result;
            commitTestResults({ ...lineTestResultsRef.current, [key]: result });
          } catch (error) {
            if (signal?.aborted) return;
            const failResult: LineTest = {
              status: 'fail',
              testedAt: Date.now(),
              error: error instanceof Error ? error.message : '测速失败',
            };
            results[key] = failResult;
            commitTestResults({
              ...lineTestResultsRef.current,
              [key]: failResult,
            });
          } finally {
            inFlightKeysRef.current.delete(key);
          }
        })
      );
    };

    for (let i = 0; i < pendingChannels.length; i += batchSize) {
      if (signal?.aborted) break;
      const batch = pendingChannels.slice(i, i + batchSize).filter((channel) => {
        const key = getLineTestKey(channel);
        // 正被其它测速任务测的线路跳过，避免重复
        if (inFlightKeysRef.current.has(key)) return false;
        // 自动测速跳过已出结果的线路（手动可以刷新重测）
        if (skipCompleted) {
          const status = lineTestResultsRef.current[key]?.status;
          if (status === 'ok' || status === 'fail') return false;
        }
        return true;
      });
      if (!batch.length) continue;
      await runBatch(batch);
    }

    if (signal?.aborted) {
      clearPendingTesting();
    }

    return results;
  };

  // 测速完成后自动播放评分最高的线路
  const handleTestAndPlayLines = async (channels: LiveChannel[]) => {
    if (!channels.length || isTestingLineGroup(channels)) return;
    const signal = ensureTestSignal();
    const results = await handleTestLines(channels, signal);
    const currentId = currentChannelRef.current?.id;
    // 測到一半已經換去看別台，就不要再把畫面拉回來
    if (signal.aborted || !channels.some((channel) => channel.id === currentId)) return;

    const best = getBestTestedLine(channels, results);
    if (!best) {
      toast(
        channels.length > 1
          ? `${channels.length} 條線路都連不上，先看別台或換來源`
          : '這條線路連不上，先看別台或換來源',
        { bad: true }
      );
      return;
    }
    const name = lineName(channels.indexOf(best));
    if (best.id !== currentId) {
      handleChannelChange(best);
      toast(`已換到最快的${name}`);
      return;
    }
    if (trouble) handleChannelChange(best);
    toast(
      channels.length > 1
        ? `${name}還是最快的，不用換`
        : `這條線路 ${seconds(results[getLineTestKey(best)].firstByteMs)}就有畫面`
    );
  };

  const handlePlayLines = (channels: LiveChannel[]) => {
    const preferred = getPreferredLine(channels);
    if (preferred) handleChannelChange(preferred);
  };

  // 读取「电视直播自动测速」开关，并监听设置面板的变更广播
  useEffect(() => {
    setLiveAutoSpeedTest(isLiveAutoSpeedTestEnabled());
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled?: boolean }>).detail;
      setLiveAutoSpeedTest(
        typeof detail?.enabled === 'boolean'
          ? detail.enabled
          : isLiveAutoSpeedTestEnabled()
      );
    };
    window.addEventListener('liveAutoSpeedTestChanged', handler);
    return () =>
      window.removeEventListener('liveAutoSpeedTestChanged', handler);
  }, []);

  // 切换直播源时重置自动测速记录，避免把旧源的测速结果错记到新源
  useEffect(() => {
    autoTestedGroupRef.current = '';
    // 切换直播源立即中断在跑的所有测速（自动 + 手动）
    abortLiveTests();
  }, [currentSource?.key]);

  // 开启自动测速后，自动测速当前分组下的线路
  useEffect(() => {
    if (!liveAutoSpeedTest) {
      autoTestedGroupRef.current = '';
      abortLiveTests();
      return;
    }
    if (!selectedGroup || isSwitchingSource) return;
    const channels = groupedChannels[selectedGroup];
    if (!channels || channels.length === 0) return;

    const groupKey = `${currentSource?.key || ''}:${selectedGroup}`;
    if (autoTestedGroupRef.current === groupKey) return;
    autoTestedGroupRef.current = groupKey;

    // 开始新分组的测速（跳过已出结果的线路），共用当前会话以便切换分组时统一中断
    handleTestLines(channels, ensureTestSignal(), true);

    return () => {
      abortLiveTests();
    };
  }, [
    liveAutoSpeedTest,
    selectedGroup,
    groupedChannels,
    currentSource,
    isSwitchingSource,
  ]);

  // 组件卸载时中断在跑的测速
  useEffect(() => () => {
    abortLiveTests();
    inFlightKeysRef.current.clear();
  }, []);

  // 切换分组
  const handleGroupChange = (group: string) => {
    // 如果正在切换直播源，则禁用分组切换
    if (isSwitchingSource || group === selectedGroup) return;

    // 切换分组立即中断上一分组正在进行的测速（自动 + 手动）
    abortLiveTests();
    autoTestedGroupRef.current = '';

    setSelectedGroup(group);
  };

  // 找頻道：這一組沒有，就跳到第一個有的分組
  const handleSearch = async (keyword: string) => {
    setSearchKeyword(keyword);
    searchRef.current = keyword;
    if (!keyword.trim()) return;

    const convert = await loadTraditionalToSimplifiedConverter();
    if (convert) setToSimplified(() => convert);
    if (searchRef.current !== keyword) return;

    const found = (group: string) =>
      allItems.find((item) => matches(item, group, keyword, convert ?? undefined));
    if (!found(selectedGroup)) {
      const other = found(ALL_GROUP);
      if (other) setSelectedGroup(other.group);
    }
  };

  // 切换收藏
  const handleToggleFavorite = async () => {
    if (!currentSourceRef.current || !currentChannelRef.current) return;

    try {
      const currentFavorited = favoritedRef.current;
      const newFavorited = !currentFavorited;

      // 立即更新状态
      setFavorited(newFavorited);
      favoritedRef.current = newFavorited;

      // 异步执行收藏操作
      try {
        if (newFavorited) {
          // 如果未收藏，添加收藏
          await saveFavorite(`live_${currentSourceRef.current.key}`, `live_${currentChannelRef.current.id}`, {
            title: currentChannelRef.current.name,
            source_name: currentSourceRef.current.name,
            year: '',
            cover: logoUrl(currentChannelRef.current.logo, currentSourceRef.current.key),
            total_episodes: 1,
            save_time: Date.now(),
            search_title: '',
            origin: 'live',
          });
        } else {
          // 如果已收藏，删除收藏
          await deleteFavorite(`live_${currentSourceRef.current.key}`, `live_${currentChannelRef.current.id}`);
        }
      } catch (err) {
        console.error('收藏操作失败:', err);
        // 如果操作失败，回滚状态
        setFavorited(currentFavorited);
        favoritedRef.current = currentFavorited;
        toast(newFavorited ? '沒有收藏成功，請再按一次' : '沒有取消成功，請再按一次', { bad: true });
      }
    } catch (err) {
      console.error('切换收藏失败:', err);
    }
  };

  // 检测WebGPU支持
  useEffect(() => {
    const checkWebGPUSupport = async () => {
      if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
        setWebGPUSupported(false);
        console.log('WebGPU不支持：浏览器不支持WebGPU API');
        return;
      }

      try {
        const adapter = await (navigator as any).gpu.requestAdapter();
        if (!adapter) {
          setWebGPUSupported(false);
          console.log('WebGPU不支持：无法获取GPU适配器');
          return;
        }

        setWebGPUSupported(true);
        console.log('WebGPU支持检测：✅ 支持');
      } catch (err) {
        setWebGPUSupported(false);
        console.log('WebGPU不支持：', err);
      }
    };

    checkWebGPUSupport();
  }, []);

  // 初始化
  useEffect(() => {
    fetchLiveSources();
  }, []);

  // 检查收藏状态
  useEffect(() => {
    if (!currentSource || !currentChannel) return;
    (async () => {
      try {
        const fav = await checkIsFavorited(`live_${currentSource.key}`, `live_${currentChannel.id}`);
        setFavorited(fav);
        favoritedRef.current = fav;
      } catch (err) {
        console.error('检查收藏状态失败:', err);
      }
    })();
  }, [currentSource, currentChannel]);

  // 监听收藏数据更新事件
  useEffect(() => {
    if (!currentSource || !currentChannel) return;

    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (favorites: Record<string, any>) => {
        const key = generateStorageKey(`live_${currentSource.key}`, `live_${currentChannel.id}`);
        const isFav = !!favorites[key];
        setFavorited(isFav);
        favoritedRef.current = isFav;
      }
    );

    return unsubscribe;
  }, [currentSource, currentChannel]);

  // 沒有畫面：這條線路記成連不上，再試兩台別的，分得出是這一台還是整個來源
  const failPlay = async (why: 'off' | 'format', channel: LiveChannel) => {
    if (currentChannelRef.current?.id !== channel.id || signalRef.current === 'off') return;
    signalRef.current = 'off';
    setIsVideoLoading(false);
    setTrouble({ why });
    if (why === 'format') return;
    commitTestResults({
      ...lineTestResultsRef.current,
      [getLineTestKey(channel)]: { status: 'fail', testedAt: Date.now() },
    });
    const others = allItems
      .filter((item) => !item.channels.some(({ id }) => id === channel.id))
      .slice(0, 2);
    const probe = new AbortController();
    probeAbortRef.current = probe;
    const results = await Promise.all(others.map((item) => testLiveLine(item.channels[0], probe.signal)));
    if (probe.signal.aborted) return;
    if (results.every((result) => result.status === 'fail')) {
      setTrouble((prev) => prev && { ...prev, wide: true });
    }
  };

  // 有畫面了（包括自己重新連上）
  const clearTrouble = (channel: LiveChannel) => {
    signalRef.current = 'on';
    setTrouble(null);
    const key = getLineTestKey(channel);
    if (lineTestResultsRef.current[key]?.status === 'fail') {
      const { [key]: _, ...rest } = lineTestResultsRef.current;
      commitTestResults(rest);
    }
  };

  /** 斷線了。還有緩衝就先讓它播完 */
  const loseSignal = (video: HTMLVideoElement, why: 'off' | 'format') => {
    if (!currentChannel || signalRef.current === 'off') return;
    signalRef.current = 'lost';
    if (video.paused || video.readyState < 3) failPlay(why, currentChannel);
  };

  function m3u8Loader(video: HTMLVideoElement, url: string) {
    if (!Hls) {
      console.error('HLS.js 未加载');
      return;
    }

    class CustomHlsJsLoader extends Hls.DefaultConfig.loader {
      constructor(config: any) {
        super(config);
        const load = this.load.bind(this);
        this.load = function (context: any, config: any, callbacks: any) {
          // 判断当前直播源的代理模式
          const currentLiveSource = currentSourceRef.current;
          const proxyMode = currentLiveSource?.proxyMode || 'full';

          // 拦截manifest和level请求
          if (
            (context as any).type === 'manifest' ||
            (context as any).type === 'level'
          ) {
            // manifest 请求处理
            if ((context as any).type === 'manifest') {
              if (proxyMode === 'full') {
                // 全量代理：添加 source 参数
                try {
                  const url = new URL(context.url);
                  url.searchParams.set('moontv-source', currentSourceRef.current?.key || '');
                  context.url = url.toString();
                } catch (error) {
                  // ignore
                }
              } else if (proxyMode === 'm3u8-only') {
                // 仅代理m3u8模式：添加 source 参数和 allowCORS 参数
                try {
                  const url = new URL(context.url);
                  url.searchParams.set('moontv-source', currentSourceRef.current?.key || '');
                  url.searchParams.set('allowCORS', 'true');
                  context.url = url.toString();
                } catch (error) {
                  context.url = context.url + '&allowCORS=true';
                }
              }
              // direct 模式：直接使用原始 URL，不添加任何参数
            }

            // level 请求（ts 分片）处理
            if ((context as any).type === 'level') {
              if (proxyMode === 'full') {
                // 全量代理：添加 source 参数
                try {
                  const url = new URL(context.url);
                  url.searchParams.set('moontv-source', currentSourceRef.current?.key || '');
                  context.url = url.toString();
                } catch (error) {
                  // ignore
                }
              }
              // m3u8-only 模式：ts 分片 URL 已经被代理服务器重写为原始 URL，不需要添加参数
              // direct 模式：ts 分片直接使用原始 URL，不添加任何参数
            }
          }
          // 执行原始load方法
          load(context, config, callbacks);
        };
      }
    }

    // 清理之前的 HLS 实例
    if (video.hls) {
      try {
        video.hls.destroy();
        video.hls = null;
      } catch (err) {
        console.warn('清理 HLS 实例时出错:', err);
      }
    }

    const hls = new Hls({
      debug: false,
      enableWorker: true,
      lowLatencyMode: true,
      maxBufferLength: 30,
      backBufferLength: 30,
      maxBufferSize: 60 * 1000 * 1000,
      loader: CustomHlsJsLoader,
    });

    hls.loadSource(url);
    hls.attachMedia(video);
    video.hls = hls;

    // 緩衝用完之前就接回來了，不算斷線
    hls.on(Hls.Events.FRAG_BUFFERED, () => {
      if (signalRef.current === 'lost') signalRef.current = 'on';
    });

    hls.on(Hls.Events.ERROR, function (event: any, data: any) {
      console.error('HLS Error:', event, data);

      if (data.fatal) {
        loseSignal(
          video,
          [
            Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR,
            Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR,
            Hls.ErrorDetails.BUFFER_INCOMPATIBLE_CODECS_ERROR,
          ].includes(data.details)
            ? 'format'
            : 'off'
        );
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            hls.startLoad();
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            // hls.recoverMediaError();
            break;
          default:
            hls.destroy();
            break;
        }
      }
    });
  }

  function flvLoader(video: HTMLVideoElement, url: string) {
    if (!flvjs) {
      console.error('FLV.js 未加载');
      return;
    }

    // 清理之前的 FLV 实例
    if (video.flv) {
      try {
        if (video.flv.unload) {
          video.flv.unload();
        }
        video.flv.destroy();
        video.flv = null;
      } catch (err) {
        console.warn('清理 FLV 实例时出错:', err);
      }
    }

    const flvPlayer = flvjs.createPlayer({
      type: 'flv',
      url,
      isLive: true
    });
    flvPlayer.attachMediaElement(video);
    flvPlayer.on(flvjs.Events.ERROR, (errorType: string, errorDetail: string) => {
      console.error('FLV.js error:', errorType, errorDetail);
      loseSignal(
        video,
        errorType === flvjs.ErrorTypes.MEDIA_ERROR ? 'format' : 'off'
      );
    });
    flvPlayer.load();
    video.flv = flvPlayer;
  }

  // 播放器初始化
  useEffect(() => {
    // 又換台了：前一次的檢查晚回來就不要再接著建播放器
    let cancelled = false;
    const preload = async () => {
      if (
        !Artplayer ||
        !Hls ||
        !flvjs ||
        !videoUrl ||
        !artRef.current ||
        !currentChannel
      ) {
        return;
      }

      console.log('视频URL:', videoUrl);
      setIsVideoLoading(true);

      // 销毁之前的播放器实例并创建新的
      if (artPlayerRef.current) {
        cleanupPlayer();
      }

      // precheck type
      let type = 'm3u8';
      const proxyMode = currentSourceRef.current?.proxyMode || 'full';

      // 直连模式：跳过服务器预检查，直接使用 m3u8
      if (proxyMode === 'direct' && !videoUrl.startsWith(`${TVBOX_LIVE_RELAY_PATH}?`)) {
        type = 'm3u8';
      } else {
        // 全量代理或仅代理m3u8：通过服务器预检查
        try {
          const precheckUrl = `/api/live/precheck?url=${encodeURIComponent(videoUrl)}&moontv-source=${currentSourceRef.current?.key || ''}`;
          const precheckResponse = await fetch(precheckUrl);
          if (cancelled) return;
          if (!precheckResponse.ok) {
            console.error('预检查失败:', precheckResponse.statusText);
            // 415 是伺服器看過、確定不是能播的格式
            failPlay(precheckResponse.status === 415 ? 'format' : 'off', currentChannel);
            return;
          }
          const precheckResult = await precheckResponse.json();
          if (cancelled) return;
          if (precheckResult?.success && precheckResult?.type) {
            type = precheckResult.type;
          } else {
            console.error('预检查返回无效结果:', precheckResult);
            failPlay('off', currentChannel);
            return;
          }
        } catch (err) {
          console.error('预检查异常:', err);
          if (!cancelled) failPlay('off', currentChannel);
          return;
        }
      }

      // 只播得了 m3u8、flv、mp4
      if (type !== 'm3u8' && type !== 'flv' && type !== 'mp4') {
        failPlay('format', currentChannel);
        return;
      }

      const customType = { m3u8: m3u8Loader, flv: flvLoader };

      // 根据代理模式决定 URL
      let targetUrl = videoUrl;
      if (type === 'm3u8') {
        if (proxyMode === 'direct' || videoUrl.startsWith(`${TVBOX_LIVE_RELAY_PATH}?`)) {
          // 直连模式：直接使用原始 URL
          targetUrl = videoUrl;
        } else {
          // 全量代理或仅代理m3u8：使用代理 URL
          targetUrl = `/api/proxy/m3u8?url=${encodeURIComponent(videoUrl)}&moontv-source=${currentSourceRef.current?.key || ''}`;
        }
      }

      try {
        // 创建新的播放器实例
        Artplayer.USE_RAF = true;

        artPlayerRef.current = new Artplayer({
          container: artRef.current,
          url: targetUrl,
          poster: currentChannel.logo,
          volume: 0.7,
          isLive: true, // 设置为直播模式
          muted: false,
          autoplay: true,
          pip: supportsProgrammaticPictureInPicture(),
          autoSize: false,
          autoMini: false,
          screenshot: false,
          setting: true,
          loop: false,
          flip: true,
          playbackRate: false,
          aspectRatio: false,
          fullscreen: true,
          fullscreenWeb: true,
          subtitleOffset: false,
          miniProgressBar: false,
          mutex: true,
          playsInline: true,
          autoPlayback: false,
          airplay: true,
          theme: 'var(--onDark)',
          lang: 'zh-cn',
          hotkey: false,
          fastForward: false, // 直播不需要快进
          autoOrientation: true,
          lock: true,
          moreVideoAttr: {
            crossOrigin: 'anonymous',
            preload: 'metadata',
          },
          type: type,
          customType: customType,
          // 讀取中由 .ui-pb-load 顯示，不用播放器自己的那顆
          icons: { loading: '<i></i>' },
        });

        setFlip('normal');
        artPlayerRef.current.on('flip', (value: Flip) => {
          syncAnime4KCanvasFlip(value);
          setFlip(value);
        });

        // 监听播放器事件
        artPlayerRef.current.on('ready', () => {
          setIsVideoLoading(false);
        });

        artPlayerRef.current.on('loadstart', () => {
          setIsVideoLoading(true);
        });

        artPlayerRef.current.on('loadeddata', () => {
          setIsVideoLoading(false);
          // 換台會換一個新的播放器，畫質增強要重新接上
          if (anime4kEnabledRef.current && !anime4kRef.current) {
            startAnime4K().then((on) => on || setAnime4kEnabled(false));
          }
        });

        artPlayerRef.current.on('canplay', () => {
          setIsVideoLoading(false);
          clearTrouble(currentChannel);
        });

        artPlayerRef.current.on('waiting', () => {
          if (signalRef.current === 'lost') failPlay('off', currentChannel);
          else setIsVideoLoading(true);
        });

        artPlayerRef.current.on('error', (err: any) => {
          console.error('播放器错误:', err);
          failPlay('off', currentChannel);
        });

        if (artPlayerRef.current?.video) {
          ensureVideoSource(
            artPlayerRef.current.video as HTMLVideoElement,
            targetUrl
          );
        }

      } catch (err) {
        console.error('创建播放器失败:', err);
        failPlay('off', currentChannel);
      }
    }
    preload();
    return () => {
      cancelled = true;
      probeAbortRef.current?.abort();
    };
  }, [libsReady, videoUrl, currentChannel, loading, attempt]);

  // 清理播放器资源
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
      abortLiveTests();
      cleanupPlayer();
    };
  }, []);

  // 页面卸载时的额外清理
  useEffect(() => {
    const handleBeforeUnload = () => {
      cleanupPlayer();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      cleanupPlayer();
    };
  }, []);

  // 全局快捷键处理
  useEffect(() => {
    const handleKeyboardShortcuts = (e: KeyboardEvent) => {
      // 打字、面板裡、Ctrl+F 這類組合鍵都不攔
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (target.closest('input, textarea, select, [role=dialog], [role=alertdialog]')) return;
      // 用鍵盤移到按鈕上時，空白鍵是按那顆按鈕
      if (e.key === ' ' && target.closest(':focus-visible')) return;

      // 上箭头 = 音量+
      if (e.key === 'ArrowUp') {
        if (artPlayerRef.current && artPlayerRef.current.volume < 1) {
          artPlayerRef.current.volume =
            Math.round((artPlayerRef.current.volume + 0.1) * 10) / 10;
          artPlayerRef.current.notice.show = `音量: ${Math.round(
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
          artPlayerRef.current.notice.show = `音量: ${Math.round(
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

      // f 键 = 切换全屏
      if (e.key === 'f' || e.key === 'F') {
        if (artPlayerRef.current) {
          artPlayerRef.current.fullscreen = !artPlayerRef.current.fullscreen;
          e.preventDefault();
        }
      }
    };

    document.addEventListener('keydown', handleKeyboardShortcuts);
    return () => {
      document.removeEventListener('keydown', handleKeyboardShortcuts);
    };
  }, []);

  const { features } = useSite();
  const now = useNow();
  const shows = useMemo(() => toShows(epgData?.programs ?? []), [epgData]);
  const current = showAt(shows, now);

  // 整點重新問這一台的節目單，過了午夜才會換成新的一天
  const hour = Math.floor(now / HOUR);
  useEffect(() => {
    if (currentChannel && currentSource) {
      fetchEpgData(currentChannel, currentSource);
    }
  }, [hour]);

  if (loading) {
    return (
      <LiveFrame value='live' className='ui-v-play ui-pb-tv'>
        <LiveLoading stage={loadingStage} message='正在讀取直播來源'>
          <div className='ui-play'>
            <div className='ui-play-v'>
              <div className='ui-pl' />
            </div>
            <div className='ui-play-p'>
              <ChannelSkel />
            </div>
          </div>
        </LiveLoading>
      </LiveFrame>
    );
  }

  if (error) {
    return (
      <LiveFrame value='live'>
        <LiveError
          stage={loadingStage}
          title={error}
          acts={
            <Btn
              kind='p'
              icon={RefreshCw}
              onClick={() => window.location.reload()}
            >
              重新整理
            </Btn>
          }
        >
          檢查網路後重新整理。一直這樣，請告訴站長。
        </LiveError>
      </LiveFrame>
    );
  }

  if (!currentSource) {
    return (
      <LiveFrame value='live'>
        <Empty
          icon={Tv}
          title='還沒有電視直播來源'
          acts={
            features.admin ? (
              <Btn kind='p' href='/admin?s=live'>
                到後台加來源
              </Btn>
            ) : (
              features.webLive && <Btn href='/web-live'>看網路直播</Btn>
            )
          }
        >
          {features.admin
            ? '在後台加好來源，頻道就會出現在這裡。'
            : '請站長在後台加好來源，頻道就會出現在這裡。'}
        </Empty>
      </LiveFrame>
    );
  }

  const currentItem = allItems.find((item) =>
    item.channels.some((channel) => channel.id === currentChannel?.id)
  );
  const lines = currentItem?.channels ?? [];
  const usable = (channel: LiveChannel) =>
    channel.id !== currentChannel?.id &&
    lineTestResults[getLineTestKey(channel)]?.status !== 'fail';
  const otherLines = lines.filter(usable);
  const nextLine = getBestTestedLine(otherLines) ?? otherLines[0];
  const listed =
    currentItem && shownItems.includes(currentItem) ? shownItems : allItems;
  const at = currentItem ? listed.indexOf(currentItem) : -1;
  // 從下一台開始繞一圈，跳過已經知道連不上的
  const otherItems = [...listed.slice(at + 1), ...listed.slice(0, Math.max(at, 0))];
  // 找頻道只剩這一台時，改從整份清單找
  const nextItem = [...otherItems, ...allItems].find(
    (item) => item !== currentItem && item.channels.some(usable)
  );

  const openTab = (tab: LiveTab) => {
    setActiveTab(tab);
    setIsChannelListCollapsed(false);
  };

  // 播放器的位置：整個來源沒有頻道、或這一台沒有畫面，就改放說明
  const badSource = badSources.includes(currentSource.key);
  const manySources = liveSources.length > 1;
  const retry = (
    <Btn
      onClick={() =>
        currentChannel
          ? handleChannelChange(currentChannel)
          : handleSourceChange(currentSource)
      }
    >
      再試一次
    </Btn>
  );
  const pickSource = manySources && (
    <Btn kind='p' onClick={() => openTab('sources')}>
      換來源
    </Btn>
  );
  let off: ReactNode;
  if (isSwitchingSource) off = null;
  else if (!currentChannel) {
    off = (
      <Off
        icon={badSource ? Unplug : Tv}
        title={
          badSource
            ? `「${currentSource.name}」現在讀不到頻道`
            : `「${currentSource.name}」沒有頻道`
        }
        acts={
          <>
            {pickSource}
            {retry}
          </>
        }
      >
        {manySources
          ? '先換別的來源看，或等一下再試。'
          : '等一下再試。一直這樣，請站長檢查直播來源。'}
      </Off>
    );
  } else if (trouble?.wide && !nextLine) {
    off = (
      <Off
        title={`「${currentSource.name}」現在連不上`}
        acts={
          <>
            {pickSource}
            {retry}
          </>
        }
      >
        {allItems.length > 1 && '別台也試過了，一樣沒有畫面。'}
        {manySources ? '換一個來源通常就好了。' : '等一下再試。'}
      </Off>
    );
  } else if (trouble) {
    off = (
      <Off
        title={
          trouble.why === 'off'
            ? `${currentChannel.name}現在連不上`
            : `${currentChannel.name}在這裡播不了`
        }
        acts={
          <>
            {nextLine ? (
              <>
                <Btn kind='p' onClick={() => handleChannelChange(nextLine)}>
                  換到{lineName(lines.indexOf(nextLine))}
                </Btn>
                <Btn onClick={() => openTab('channels')}>選別台</Btn>
              </>
            ) : (
              nextItem && (
                <Btn
                  kind='p'
                  onClick={() => handlePlayLines(nextItem.channels)}
                >
                  換下一台
                </Btn>
              )
            )}
            {trouble.why === 'format' && !liveSync.isInRoom && (
              <Btn onClick={() => setPanel('open')}>用外部播放器開</Btn>
            )}
            {retry}
          </>
        }
      >
        {trouble.why === 'format' && '這條線路的格式，瀏覽器播不了。'}
        {nextLine
          ? '換一條線路通常就好了，也可以先看別台。'
          : '先看別台，等一下再回來試。'}
      </Off>
    );
  }

  const row = {
    sourceKey: currentSource.key,
    now,
    currentId: currentChannel?.id,
    testOf: getItemTest,
    onPick: (item: ChannelItem) => handlePlayLines(item.channels),
    disabled: isSwitchingSource,
  };

  return (
    <LiveFrame value='live' className='ui-v-play ui-pb-tv'>
      <div className={clsx('ui-play', isChannelListCollapsed && 'ui-pb-fold')}>
        <div className='ui-play-v'>
          {/* 說明蓋上來時只藏不拆，播放器才不會重建 */}
          <div className='ui-pl' hidden={Boolean(off)}>
            <div ref={artRef} className='ui-pb-art' />
            {(isVideoLoading || isSwitchingSource) && <PlayerWait />}
          </div>
          {off}
        </div>
        <div className='ui-play-i ui-pb-i'>
          <div className='ui-pb-t'>
            <h2>{currentChannel?.name ?? currentSource.name}</h2>
            {currentChannel && (
              <p>
                {current ? (
                  <>
                    <b>{current.title}</b>
                    <small className='ui-num'>
                      <span className='ui-pb-d'>
                        {clock(current.start)}–{clock(current.end)}
                        {'　'}
                      </span>
                      還有 {minutes(current.end - now)} 分鐘
                    </small>
                  </>
                ) : (
                  <small>
                    {[currentSource.name, currentChannel.group].join('　')}
                  </small>
                )}
              </p>
            )}
          </div>
          {currentChannel && (
            <div className='ui-row ui-pb-bt'>
              {isChannelListCollapsed && (
                <span className='ui-only-d'>
                  <Btn
                    icon={PanelRightOpen}
                    onClick={() => setIsChannelListCollapsed(false)}
                  >
                    打開頻道清單
                  </Btn>
                </span>
              )}
              <Btn icon={Heart} on={favorited} onClick={handleToggleFavorite}>
                {favorited ? '已收藏' : '收藏'}
              </Btn>
              <Btn icon={Ellipsis} onClick={() => setPanel('more')}>
                更多
              </Btn>
            </div>
          )}
        </div>
        <div className='ui-play-p'>
          <Tabs
            label='直播面板'
            value={activeTab}
            onChange={(tab) => setActiveTab(tab as LiveTab)}
            items={[
              { value: 'channels', label: '頻道' },
              { value: 'guide', label: '節目表' },
              { value: 'sources', label: '換來源' },
            ]}
          />
          <div className='ui-play-b'>
            {activeTab === 'channels' && (
              <ChannelPanel
                // 收起時量不到高度，打開後重新捲到正在看的那台
                key={`${currentSource.key}${isChannelListCollapsed}`}
                {...row}
                items={shownItems}
                groups={Object.keys(groupedChannels)}
                group={selectedGroup}
                onGroup={handleGroupChange}
                keyword={searchKeyword}
                onKeyword={handleSearch}
                loading={
                  isSwitchingSource ||
                  (selectedGroup === FAV_GROUP && !favorites)
                }
                none={!currentChannels.length}
              />
            )}
            {activeTab === 'guide' &&
              (currentChannel ? (
                <EpgScrollableRow
                  key={currentChannel.id}
                  shows={shows}
                  now={now}
                  loading={isEpgLoading}
                  failed={epgFailed}
                  onRetry={() => fetchEpgData(currentChannel, currentSource)}
                />
              ) : (
                <p className='ui-pb-none'>選一台頻道，這裡就會有節目表。</p>
              ))}
            {activeTab === 'sources' && (
              <SourcePanel
                name={currentChannel?.name ?? ''}
                lines={lines}
                currentId={currentChannel?.id}
                testOf={(line) => lineTestResults[getLineTestKey(line)]}
                best={getBestTestedLine(lines)?.id}
                testing={isTestingLineGroup(lines)}
                onLine={handleChannelChange}
                onTest={() => handleTestAndPlayLines(lines)}
                sources={liveSources}
                source={currentSource.key}
                badSources={badSources}
                disabled={isSwitchingSource}
                onSource={handleSourceChange}
              />
            )}
          </div>
        </div>
        {currentChannel && (
          <div className='ui-only-d ui-pb-below'>
            {activeTab === 'guide'
              ? otherItems.length > 0 && (
                  <Sec title='別台現在播什麼'>
                    <div className='ui-list ui-pb-two'>
                      {otherItems.slice(0, 6).map((item) => (
                        <ChannelRow
                          key={`${currentSource.key}${item.key}`}
                          item={item}
                          {...row}
                        />
                      ))}
                    </div>
                  </Sec>
                )
              : shows.some((show) => show.end > now) && (
                  <Sec
                    title='這一台接下來'
                    extra={
                      <button
                        type='button'
                        className='ui-see'
                        onClick={() => openTab('guide')}
                      >
                        看今天全部
                        <ChevronRight className='ui-ic' aria-hidden />
                      </button>
                    }
                  >
                    <EpgStrip shows={shows} now={now} />
                  </Sec>
                )}
          </div>
        )}
      </div>
      <LiveMore
        panel={panel}
        onPanel={setPanel}
        name={currentChannel?.name ?? ''}
        // 觀影室裡由房主控制，不給各自跳出去開
        url={liveSync.isInRoom ? undefined : videoUrl}
        video={() => artPlayerRef.current?.video}
        enhance={
          webGPUSupported
            ? {
                on: anime4kEnabled,
                mode: anime4kMode,
                scale: anime4kScale,
                onToggle: toggleAnime4K,
                onMode: changeAnime4KMode,
                onScale: changeAnime4KScale,
              }
            : undefined
        }
        flip={{
          value: flip,
          onChange: (value) => {
            if (artPlayerRef.current) artPlayerRef.current.flip = value;
          },
        }}
        folded={isChannelListCollapsed}
        foldName='頻道清單'
        onFold={() => {
          setIsChannelListCollapsed(!isChannelListCollapsed);
          setPanel('');
        }}
      />
    </LiveFrame>
  );
}

export default function LivePage() {
  return <LivePageClient />;
}
