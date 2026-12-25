import { useSyncExternalStore } from 'react';

import { applyAppearance } from '@/lib/appearance';
import { PALETTE_KEY, TEXT_SIZE_KEY } from '@/lib/appearance-boot';
import {
  pushSettings,
  SETTINGS_APPLIED_EVENT,
  settingsBackupMode,
} from '@/lib/local-settings-cloud.client';
import { LOCAL_SETTINGS_KEYS } from '@/lib/local-settings-sync';
import { clearBangumiImageFallbackCache } from '@/lib/utils';

import {
  isTraditionalChineseEnabled,
  TRADITIONAL_CHINESE_STORAGE_KEY,
} from '@/components/TraditionalChineseProvider';
import { toast } from '@/components/ui';

const CHANGED_EVENT = 'settingsChanged';

export interface HomeModule {
  id: string;
  name: string;
  enabled: boolean;
  order: number;
}

/** 首頁區塊一開始的順序；name 是存檔裡的舊名字，畫面用 label */
export const HOME_MODULES = [
  { id: 'hotMovies', name: '热门电影', label: '熱門電影' },
  { id: 'hotDuanju', name: '热播短剧', label: '熱播短劇' },
  { id: 'bangumiCalendar', name: '新番放送', label: '今天更新的動漫' },
  { id: 'hotTvShows', name: '热门剧集', label: '熱門劇集' },
  { id: 'hotVarietyShows', name: '热门综艺', label: '熱門綜藝' },
  { id: 'upcomingContent', name: '即将上映', label: '即將上映' },
];

/** 每個設定一開始的值。存的一律是字串，undefined 是「沒設過」 */
const buildDefaults = () => {
  const site = window.RUNTIME_CONFIG ?? {};
  return {
    // 搜尋
    defaultAggregateSearch: 'true',
    fluidSearch: String(site.FLUID_SEARCH !== false),
    searchTraditionalToSimplified: String(isTraditionalChineseEnabled()),
    crossRegionTitleSearch: 'true',
    exactSearch: 'true',
    // 播放
    enableOptimization: 'true',
    preferMode: 'balanced',
    preferStrategy: 'fast',
    speedTestTimeout: '6000',
    bufferStrategy: 'medium',
    nextEpisodePreCache: 'true',
    disableDuanjuVertical: 'false',
    disableEpisodeTitleFetch: 'false',
    disablePlaybackThumbnail: 'true',
    tmdb_backdrop_disabled: 'false',
    liveAutoSpeedTest: 'false',
    saveLivePlayRecords: 'false',
    // 彈幕
    disableAutoLoadDanmaku: String(site.DANMAKU_AUTO_LOAD_DEFAULT === false),
    danmakuMaxCount: '5000',
    nextEpisodeDanmakuPreload: 'true',
    danmaku_heatmap_disabled: 'false',
    danmakuTraditionalToSimplified: 'false',
    // 首頁
    homeContinueWatchingEnabled: 'true',
    homeBannerEnabled: 'true',
    homeBannerHeightScale: '1',
    homeModules: JSON.stringify(
      HOME_MODULES.map(({ id, name }, order) => ({
        id,
        name,
        enabled: true,
        order,
      }))
    ),
    enableTrailers: 'false',
    // 下載
    downloadMode: 'browser',
    filesystemSavePath: undefined as string | undefined,
    maxConcurrentDownloads: '6',
    downloadThreadsPerTask: '6',
    downloadSegmentTimeout: '30000',
    // 資料來源
    doubanDataSource: String(site.DOUBAN_PROXY_TYPE || 'cmliussss-cdn-tencent'),
    doubanProxyUrl: String(site.DOUBAN_PROXY || ''),
    doubanDataSourceBackup: 'direct',
    doubanProxyUrlBackup: '',
    doubanImageProxyType: String(
      site.DOUBAN_IMAGE_PROXY_TYPE || 'cmliussss-cdn-tencent'
    ),
    doubanImageProxyUrl: String(site.DOUBAN_IMAGE_PROXY || ''),
    doubanImageProxyTypeBackup: 'server',
    doubanImageProxyUrlBackup: '',
    animeDataSource: String(site.BANGUMI_DATA_SOURCE || 'direct'),
    animeDataSourceBackup: 'server-proxy',
    animeCustomBaseUrl: '',
    animeImageBaseUrl: '',
    tmdbImageBaseUrl: undefined as string | undefined,
  };
};

type Defaults = ReturnType<typeof buildDefaults>;
export type SettingKey = keyof Defaults;

let cached: Defaults | undefined;
// 站台設定開頁後不會變，算一次就好
const defaults = () => (cached ??= buildDefaults());

export const readSetting = (key: SettingKey) =>
  localStorage.getItem(key) ?? defaults()[key] ?? '';

const HOME_KEYS: SettingKey[] = [
  'homeModules',
  'homeBannerEnabled',
  'homeBannerHeightScale',
  'homeContinueWatchingEnabled',
];

let pushTimer: number | undefined;

/** 通知開著的畫面重讀；站長設成自動同步時，停手一秒後存進帳號 */
const announce = (keys: string[]) => {
  if (keys.some((key) => key.startsWith('anime'))) {
    clearBangumiImageFallbackCache();
  }
  if (HOME_KEYS.some((key) => keys.includes(key))) {
    window.dispatchEvent(new CustomEvent('homeModulesUpdated'));
  }
  if (keys.includes('liveAutoSpeedTest')) {
    const enabled = readSetting('liveAutoSpeedTest') === 'true';
    window.dispatchEvent(
      new CustomEvent('liveAutoSpeedTestChanged', { detail: { enabled } })
    );
  }
  window.dispatchEvent(new Event(CHANGED_EVENT));
  if (settingsBackupMode() !== 'auto') return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(async () => {
    if ((await pushSettings()) === 'fail') {
      toast('這台改好了，但沒有同步到帳號。下次改設定時會再試', { bad: true });
    }
  }, 1000);
};

export const writeSettings = (values: Partial<Record<SettingKey, string>>) => {
  Object.entries(values).forEach(([key, value]) =>
    localStorage.setItem(key, value)
  );
  announce(Object.keys(values));
};

const putBack = (keys: string[]) => {
  keys.forEach((key) => {
    const value = defaults()[key as SettingKey];
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  });
  announce(keys);
};

export const resetHome = () => putBack([...HOME_KEYS, 'enableTrailers']);

/** 除了介面語言，全部變回一開始的樣子（深淺色由呼叫的人用 next-themes 設） */
export const resetSettings = () => {
  localStorage.removeItem(PALETTE_KEY);
  localStorage.removeItem(TEXT_SIZE_KEY);
  applyAppearance();
  putBack(
    LOCAL_SETTINGS_KEYS.filter((key) => key !== TRADITIONAL_CHINESE_STORAGE_KEY)
  );
};

const subscribe = (listener: () => void) => {
  const events = [CHANGED_EVENT, SETTINGS_APPLIED_EVENT, 'storage'];
  events.forEach((name) => window.addEventListener(name, listener));
  return () =>
    events.forEach((name) => window.removeEventListener(name, listener));
};

/** 一個設定的值（字串）和改它的函式；伺服器畫面拿到空字串 */
export const useSetting = (key: SettingKey) => {
  const value = useSyncExternalStore(
    subscribe,
    () => readSetting(key),
    () => ''
  );
  return [value, (next: string) => writeSettings({ [key]: next })] as const;
};

/** 給 <Sw> 用。inverted：存的是「停用」，畫面寫的是「開」 */
export const useSwitch = (key: SettingKey, inverted = false) => {
  const [value, write] = useSetting(key);
  return {
    checked: (value === 'true') !== inverted,
    onChange: (on: boolean) => write(String(on !== inverted)),
  };
};

/** 存檔裡的區塊依順序排好；讀不懂就用一開始的 */
export const parseHomeModules = (stored: string): HomeModule[] => {
  let modules: HomeModule[] = [];
  try {
    modules = JSON.parse(stored);
  } catch {
    // 下面會換成一開始的
  }
  if (!Array.isArray(modules) || !modules.length) {
    modules = JSON.parse(defaults().homeModules);
  }
  return [...modules].sort((a, b) => a.order - b.order);
};

/** 往上（-1）或往下（1）移一格，順序重新編 */
export const moveHomeModule = (
  modules: HomeModule[],
  index: number,
  step: -1 | 1
): HomeModule[] => {
  const next = [...modules];
  next.splice(index + step, 0, ...next.splice(index, 1));
  return next.map((module, order) => ({ ...module, order }));
};
