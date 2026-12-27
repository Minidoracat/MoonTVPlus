/* eslint-disable no-console, @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-function */
'use client';

/**
 * 仅在浏览器端使用的数据库工具，目前基于 localStorage 实现。
 * 之所以单独拆分文件，是为了避免在客户端 bundle 中引入 `fs`, `path` 等 Node.js 内置模块，
 * 从而解决诸如 "Module not found: Can't resolve 'fs'" 的问题。
 *
 * 功能：
 * 1. 获取全部播放记录（getAllPlayRecords）。
 * 2. 保存播放记录（savePlayRecord）。
 * 3. 数据库存储模式下的混合缓存策略，提升用户体验。
 *
 * 如后续需要在客户端读取收藏等其它数据，可按同样方式在此文件中补充实现。
 */

import { clearAuthCookie,getAuthInfoFromBrowserCookie } from './auth';
import { loadTraditionalToSimplifiedConverter } from './danmaku/traditional-to-simplified';
import { normalizeEpisodeFilterConfig } from './episode-filter';
import {
  MangaAdultView,
  MangaChapterSummary,
  MangaReadRecord,
  MangaSearchItem,
  MangaShelfItem,
} from './manga.types';
import { currentAdultView } from './safe-mode.client';
import {
  filterRecordsBySpecialSourceContext,
  isSpecialSourceContext,
} from './special-source.client';
import { isLoginPathname, resolveLoginPath } from './tv-mode';
import { DanmakuFilterConfig, EpisodeFilterConfig, SkipConfig } from './types';

// 全局错误触发函数
function triggerGlobalError(message: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('globalError', {
        detail: { message },
      })
    );
  }
}

// ---- 类型 ----
export interface PlayRecord {
  title: string;
  source_name: string;
  year: string;
  cover: string;
  index: number; // 第几集
  total_episodes: number; // 总集数
  play_time: number; // 播放进度（秒）
  total_time: number; // 总进度（秒）
  save_time: number; // 记录保存时间（时间戳）
  search_title?: string; // 搜索时使用的标题
  origin?: 'vod' | 'live'; // 来源类型
  new_episodes?: number; // 新增的剧集数量（用于显示更新提示）
  /** 是否动漫（写入时根据 CMS type_name/class 判断） */
  is_anime?: boolean;
  /** 是否短剧（短剧竖屏页写入；普通播放页按 CMS type_name/class 判断） */
  is_duanju?: boolean;
  /** 來源的分類是成人內容。沒開放或開著安全模式的人看不到這一筆 */
  is_adult?: boolean;
  /** 线路（仅 tvbox 这类多线路源写入）：下次播放同一视频从这条线路续播 */
  line?: string;
}

// ---- 收藏类型 ----
export interface Favorite {
  title: string;
  source_name: string;
  year: string;
  cover: string;
  total_episodes: number;
  save_time: number;
  search_title?: string;
  origin?: 'vod' | 'live';
  is_completed?: boolean; // 是否已完结
  is_invalid?: boolean; // 源站标题完全变更后失效，重新收藏时恢复
  vod_remarks?: string; // 视频备注信息
  /** 同 PlayRecord.is_adult */
  is_adult?: boolean;
}

// ---- 音乐播放记录类型 ----
export interface MusicPlayRecord {
  platform: 'netease' | 'qq' | 'kuwo'; // 音乐平台
  id: string; // 歌曲ID
  name: string; // 歌曲名
  artist: string; // 艺术家
  album?: string; // 专辑
  pic?: string; // 封面图
  play_time: number; // 播放进度（秒）
  duration: number; // 总时长（秒）
  save_time: number; // 记录保存时间（时间戳）
}

// ---- 缓存数据结构 ----
interface CacheData<T> {
  data: T;
  timestamp: number;
  version: string;
}

/** view 是寫入時看不看得到成人內容；與目前不同就當沒有快取，藏起來的不能先閃出來 */
type ViewedCache<T> = CacheData<T> & { view?: MangaAdultView };

interface UserCacheStore {
  playRecords?: ViewedCache<Record<string, PlayRecord>>;
  favorites?: ViewedCache<Record<string, Favorite>>;
  mangaShelf?: ViewedCache<Record<string, MangaShelfItem>>;
  mangaReadRecords?: ViewedCache<Record<string, MangaReadRecord>>;
  searchHistory?: CacheData<string[]>;
  skipConfigs?: CacheData<Record<string, SkipConfig>>;
  danmakuFilterConfig?: CacheData<DanmakuFilterConfig>;
  musicPlayRecords?: CacheData<Record<string, MusicPlayRecord>>; // 音乐播放记录
}

// ---- 常量 ----
const PLAY_RECORDS_KEY = 'moontv_play_records';
export const SAVE_LIVE_PLAY_RECORDS_KEY = 'saveLivePlayRecords';
export const LIVE_AUTO_SPEED_TEST_KEY = 'liveAutoSpeedTest';

/** 是否允许保存直播播放记录（默认关闭）。 */
export function isLivePlayRecordSavingEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    localStorage.getItem(SAVE_LIVE_PLAY_RECORDS_KEY) === 'true'
  );
}

/** 是否开启电视直播自动测速（默认关闭）。 */
export function isLiveAutoSpeedTestEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    localStorage.getItem(LIVE_AUTO_SPEED_TEST_KEY) === 'true'
  );
}

const FAVORITES_KEY = 'moontv_favorites';
const MANGA_SHELF_KEY = 'moontv_manga_shelf';
const MANGA_HISTORY_KEY = 'moontv_manga_history';
const DEFAULT_MAX_MANGA_HISTORY_RECORDS = 100;
const DEFAULT_MAX_MANGA_HISTORY_THRESHOLD =
  DEFAULT_MAX_MANGA_HISTORY_RECORDS + 10;
const SEARCH_HISTORY_KEY = 'moontv_search_history';
// 特殊源（/under）搜索历史只存本机，用独立 key 与普通历史隔离
const SEARCH_HISTORY_SPECIAL_KEY = 'moontv_search_history_special';
const MUSIC_PLAY_RECORDS_KEY = 'moontv_music_play_records';

// 缓存相关常量
const CACHE_PREFIX = 'moontv_cache_';
const CACHE_VERSION = '1.0.0';
const CACHE_EXPIRE_TIME = 60 * 60 * 1000; // 一小时缓存过期

// ---- 环境变量 ----
const STORAGE_TYPE = (() => {
  const raw =
    (typeof window !== 'undefined' &&
      (window as any).RUNTIME_CONFIG?.STORAGE_TYPE) ||
    (process.env.STORAGE_TYPE as
      | 'localstorage'
      | 'redis'
      | 'upstash'
      | undefined) ||
    'localstorage';
  return raw;
})();

// ---------------- 搜索历史相关常量 ----------------
// 搜索历史最大保存条数
const SEARCH_HISTORY_LIMIT = 20;

// ---- 缓存管理器 ----
class HybridCacheManager {
  private static instance: HybridCacheManager;

  // 正在进行的请求 Promise 缓存（彻底防止并发重复请求）
  private pendingRequests: Map<string, Promise<any>> = new Map();

  static getInstance(): HybridCacheManager {
    if (!HybridCacheManager.instance) {
      HybridCacheManager.instance = new HybridCacheManager();
    }
    return HybridCacheManager.instance;
  }

  /**
   * 获取或创建请求 Promise（防止并发重复请求）
   */
  getOrCreateRequest<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    // 如果已有正在进行的请求，直接返回
    if (this.pendingRequests.has(key)) {
      console.log(`[${key}] 复用进行中的请求`);
      return this.pendingRequests.get(key)!;
    }

    console.log(`[${key}] 创建新请求`);
    // 创建新请求
    const promise = fetcher().finally(() => {
      // 请求完成后清除缓存
      this.pendingRequests.delete(key);
    });

    this.pendingRequests.set(key, promise);
    return promise;
  }

  /**
   * 获取当前用户名
   */
  private getCurrentUsername(): string | null {
    const authInfo = getAuthInfoFromBrowserCookie();
    return authInfo?.username || null;
  }

  /**
   * 生成用户专属的缓存key
   */
  private getUserCacheKey(username: string): string {
    return `${CACHE_PREFIX}${username}`;
  }

  /**
   * 获取用户缓存数据
   */
  private getUserCache(username: string): UserCacheStore {
    if (typeof window === 'undefined') return {};

    try {
      const cacheKey = this.getUserCacheKey(username);
      const cached = localStorage.getItem(cacheKey);
      return cached ? JSON.parse(cached) : {};
    } catch (error) {
      console.warn('获取用户缓存失败:', error);
      return {};
    }
  }

  /**
   * 保存用户缓存数据
   */
  private saveUserCache(username: string, cache: UserCacheStore): void {
    if (typeof window === 'undefined') return;

    try {
      // 检查缓存大小，超过15MB时清理旧数据
      const cacheSize = JSON.stringify(cache).length;
      if (cacheSize > 15 * 1024 * 1024) {
        console.warn('缓存过大，清理旧数据');
        this.cleanOldCache(cache);
      }

      const cacheKey = this.getUserCacheKey(username);
      localStorage.setItem(cacheKey, JSON.stringify(cache));
    } catch (error) {
      console.warn('保存用户缓存失败:', error);
      // 存储空间不足时清理缓存后重试
      if (
        error instanceof DOMException &&
        error.name === 'QuotaExceededError'
      ) {
        this.clearAllCache();
        try {
          const cacheKey = this.getUserCacheKey(username);
          localStorage.setItem(cacheKey, JSON.stringify(cache));
        } catch (retryError) {
          console.error('重试保存缓存仍然失败:', retryError);
        }
      }
    }
  }

  /**
   * 清理过期缓存数据
   */
  private cleanOldCache(cache: UserCacheStore): void {
    const now = Date.now();
    const maxAge = 60 * 24 * 60 * 60 * 1000; // 两个月

    // 清理过期的播放记录缓存
    if (cache.playRecords && now - cache.playRecords.timestamp > maxAge) {
      delete cache.playRecords;
    }

    // 清理过期的收藏缓存
    if (cache.favorites && now - cache.favorites.timestamp > maxAge) {
      delete cache.favorites;
    }

    if (cache.mangaShelf && now - cache.mangaShelf.timestamp > maxAge) {
      delete cache.mangaShelf;
    }

    if (
      cache.mangaReadRecords &&
      now - cache.mangaReadRecords.timestamp > maxAge
    ) {
      delete cache.mangaReadRecords;
    }
  }

  /**
   * 清理所有缓存
   */
  private clearAllCache(): void {
    const keys = Object.keys(localStorage);
    keys.forEach((key) => {
      if (key.startsWith('moontv_cache_')) {
        localStorage.removeItem(key);
      }
    });
  }

  /**
   * 检查缓存是否有效
   */
  private isCacheValid<T>(cache: CacheData<T>): boolean {
    const now = Date.now();
    return (
      cache.version === CACHE_VERSION &&
      now - cache.timestamp < CACHE_EXPIRE_TIME
    );
  }

  /**
   * 创建缓存数据
   */
  private createCacheData<T>(data: T): CacheData<T> {
    return {
      data,
      timestamp: Date.now(),
      version: CACHE_VERSION,
    };
  }

  private createViewedCache<T>(data: T): ViewedCache<T> {
    return { ...this.createCacheData(data), view: currentAdultView() };
  }

  /** 沒過期，而且寫入之後沒換過安全模式（或在別台裝置切換） */
  private isViewedCacheValid<T>(cached: ViewedCache<T>): boolean {
    return this.isCacheValid(cached) && cached.view === currentAdultView();
  }

  /**
   * 获取缓存的播放记录
   */
  getCachedPlayRecords(): Record<string, PlayRecord> | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.playRecords;

    if (cached && this.isViewedCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  /**
   * 缓存播放记录
   */
  cachePlayRecords(data: Record<string, PlayRecord>): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.playRecords = this.createViewedCache(data);
    this.saveUserCache(username, userCache);
  }

  /**
   * 获取缓存的收藏
   */
  getCachedFavorites(): Record<string, Favorite> | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.favorites;

    if (cached && this.isViewedCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  /**
   * 缓存收藏
   */
  cacheFavorites(data: Record<string, Favorite>): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.favorites = this.createViewedCache(data);
    this.saveUserCache(username, userCache);
  }

  getCachedMangaShelf(): Record<string, MangaShelfItem> | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.mangaShelf;

    if (cached && this.isViewedCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  cacheMangaShelf(data: Record<string, MangaShelfItem>): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.mangaShelf = this.createViewedCache(data);
    this.saveUserCache(username, userCache);
  }

  /** 身分切換取消 mutation 時，清除指定使用者的 shelf cache；不可 dispatch 到目前帳號 UI。 */
  clearMangaShelfForUsername(username: string): void {
    const userCache = this.getUserCache(username);
    delete userCache.mangaShelf;
    this.saveUserCache(username, userCache);
  }

  getCachedMangaReadRecords(): Record<string, MangaReadRecord> | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.mangaReadRecords;

    if (cached && this.isViewedCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  cacheMangaReadRecords(data: Record<string, MangaReadRecord>): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.mangaReadRecords = this.createViewedCache(data);
    this.saveUserCache(username, userCache);
  }

  /**
   * 获取缓存的搜索历史
   */
  getCachedSearchHistory(): string[] | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.searchHistory;

    if (cached && this.isCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  /**
   * 缓存搜索历史
   */
  cacheSearchHistory(data: string[]): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.searchHistory = this.createCacheData(data);
    this.saveUserCache(username, userCache);
  }

  /**
   * 获取缓存的跳过片头片尾配置
   */
  getCachedSkipConfigs(): Record<string, SkipConfig> | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.skipConfigs;

    if (cached && this.isCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  /**
   * 缓存跳过片头片尾配置
   */
  cacheSkipConfigs(data: Record<string, SkipConfig>): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.skipConfigs = this.createCacheData(data);
    this.saveUserCache(username, userCache);
  }

  /**
   * 弹幕过滤配置缓存方法
   */
  getCachedDanmakuFilterConfig(): DanmakuFilterConfig | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.danmakuFilterConfig;

    if (cached && this.isCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  cacheDanmakuFilterConfig(data: DanmakuFilterConfig): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.danmakuFilterConfig = this.createCacheData(data);
    this.saveUserCache(username, userCache);
  }

  /**
   * 音乐播放记录缓存方法
   */
  getCachedMusicPlayRecords(): Record<string, MusicPlayRecord> | null {
    const username = this.getCurrentUsername();
    if (!username) return null;

    const userCache = this.getUserCache(username);
    const cached = userCache.musicPlayRecords;

    if (cached && this.isCacheValid(cached)) {
      return cached.data;
    }

    return null;
  }

  cacheMusicPlayRecords(data: Record<string, MusicPlayRecord>): void {
    const username = this.getCurrentUsername();
    if (!username) return;

    const userCache = this.getUserCache(username);
    userCache.musicPlayRecords = this.createCacheData(data);
    this.saveUserCache(username, userCache);
  }

  /**
   * 清除指定用户的所有缓存
   */
  clearUserCache(username?: string): void {
    const targetUsername = username || this.getCurrentUsername();
    if (!targetUsername) return;

    try {
      const cacheKey = this.getUserCacheKey(targetUsername);
      localStorage.removeItem(cacheKey);
    } catch (error) {
      console.warn('清除用户缓存失败:', error);
    }
  }

  /**
   * 清除所有过期缓存
   */
  clearExpiredCaches(): void {
    if (typeof window === 'undefined') return;

    try {
      const keysToRemove: string[] = [];

      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(CACHE_PREFIX)) {
          try {
            const cache = JSON.parse(localStorage.getItem(key) || '{}');
            // 检查是否有任何缓存数据过期
            let hasValidData = false;
            for (const [, cacheData] of Object.entries(cache)) {
              if (cacheData && this.isCacheValid(cacheData as CacheData<any>)) {
                hasValidData = true;
                break;
              }
            }
            if (!hasValidData) {
              keysToRemove.push(key);
            }
          } catch {
            // 解析失败的缓存也删除
            keysToRemove.push(key);
          }
        }
      }

      keysToRemove.forEach((key) => localStorage.removeItem(key));
    } catch (error) {
      console.warn('清除过期缓存失败:', error);
    }
  }
}

// 获取缓存管理器实例
const cacheManager = HybridCacheManager.getInstance();

// ---- 错误处理辅助函数 ----
/**
 * 数据库操作失败时的通用错误处理
 * 立即从数据库刷新对应类型的缓存以保持数据一致性
 */
async function handleDatabaseOperationFailure(
  dataType:
    | 'playRecords'
    | 'favorites'
    | 'searchHistory'
    | 'mangaShelf'
    | 'mangaHistory',
  error: any
): Promise<void> {
  console.error(`数据库操作失败 (${dataType}):`, error);
  // fetch 在網路層失敗一律是 TypeError（Safari 的訊息是 Load failed），不是資料庫出錯
  triggerGlobalError(
    error instanceof TypeError ? '网络连接中断，同步失败' : '数据库操作失败'
  );

  try {
    // 使用 Promise 缓存防止并发重复请求
    await cacheManager.getOrCreateRequest(`recovery-${dataType}`, async () => {
      let freshData: any;
      let eventName: string;

      switch (dataType) {
        case 'playRecords':
          freshData = await fetchFromApi<Record<string, PlayRecord>>(
            `/api/playrecords`
          );
          cacheManager.cachePlayRecords(freshData);
          eventName = 'playRecordsUpdated';
          break;
        case 'favorites':
          freshData = await fetchFromApi<Record<string, Favorite>>(
            `/api/favorites`
          );
          cacheManager.cacheFavorites(freshData);
          eventName = 'favoritesUpdated';
          break;
        case 'searchHistory':
          freshData = await fetchFromApi<string[]>(`/api/searchhistory`);
          cacheManager.cacheSearchHistory(freshData);
          eventName = 'searchHistoryUpdated';
          break;
        case 'mangaShelf':
          freshData = await fetchFromApi<Record<string, MangaShelfItem>>(
            `/api/manga/shelf`
          );
          cacheManager.cacheMangaShelf(freshData);
          eventName = 'mangaShelfUpdated';
          break;
        case 'mangaHistory':
          freshData = await fetchFromApi<Record<string, MangaReadRecord>>(
            `/api/manga/history`
          );
          cacheManager.cacheMangaReadRecords(freshData);
          eventName = 'mangaHistoryUpdated';
          break;
      }

      // 触发更新事件通知组件
      window.dispatchEvent(
        new CustomEvent(eventName, {
          detail: freshData,
        })
      );
    });
  } catch (refreshErr) {
    console.error(`刷新${dataType}缓存失败:`, refreshErr);
    const name = {
      playRecords: '观看纪录',
      favorites: '收藏',
      searchHistory: '搜索纪录',
      mangaShelf: '漫画书架',
      mangaHistory: '漫画纪录',
    }[dataType];
    triggerGlobalError(`${name}没有存成功，看看网络是不是断了`);
  }
}

// 页面加载时清理过期缓存
if (typeof window !== 'undefined') {
  setTimeout(() => cacheManager.clearExpiredCaches(), 1000);
}

// ---- 工具函数 ----
/**
 * 通用的 fetch 函数，处理 401 状态码自动跳转登录
 */
export async function fetchWithAuth(
  url: string,
  options?: RequestInit
): Promise<Response> {
  let res = await fetch(url, options);

  // 如果是 401 且是 token 过期，尝试刷新并重试
  if (res.status === 401) {
    const text = await res.clone().text();

    // 只有当响应体包含 "Unauthorized" 或 "Refresh token expired" 或 "Access token expired" 时才处理
    if (
      text.includes('Unauthorized') ||
      text.includes('Refresh token expired') ||
      text.includes('Access token expired')
    ) {
      // 如果在登录页面，跳过刷新逻辑
      if (
        typeof window !== 'undefined' &&
        isLoginPathname(window.location.pathname)
      ) {
        console.log('[fetchWithAuth] On login page, skipping refresh logic');
        return res;
      }

      // 检查是否是登录相关的接口，如果是则不刷新
      if (
        url.includes('/api/login') ||
        url.includes('/api/register') ||
        url.includes('/api/auth/oidc') ||
        url.includes('/api/auth/refresh')
      ) {
        throw new Error('用户未授权');
      }

      // 尝试刷新 token
      const refreshRes = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });

      if (refreshRes.ok) {
        // 刷新成功，重试原请求
        res = await fetch(url, options);
      }
    } else {
      // 不是认证错误的401，直接返回
      console.log(
        '[fetchWithAuth] Received 401 but not an auth error, skipping refresh'
      );
      return res;
    }

    // 如果刷新后仍然是 401，或者是其他 401 错误，跳转登录
    if (res.status === 401) {
      const text2 = await res.clone().text();
      // 再次检查响应体
      if (
        text2.includes('Unauthorized') ||
        text2.includes('Refresh token expired') ||
        text2.includes('Access token expired')
      ) {
        // 检查当前页面是否已经是登录页，避免重复跳转
        if (
          typeof window !== 'undefined' &&
          !isLoginPathname(window.location.pathname)
        ) {
          // 调用 logout 接口
          try {
            await fetch('/api/logout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            });
          } catch (error) {
            console.error('注销请求失败:', error);
            // 登出失败时清除前端cookie
            clearAuthCookie();
          }
          const currentUrl = window.location.pathname + window.location.search;
          const loginUrl = new URL(
            resolveLoginPath(window.location.pathname),
            window.location.origin
          );
          loginUrl.searchParams.set('redirect', currentUrl);
          window.location.href = loginUrl.toString();
        }
        throw new Error('用户未授权，已跳转到登录页面');
      }
    }
  }

  if (!res.ok) {
    throw new Error(`请求 ${url} 失败: ${res.status}`);
  }

  return res;
}

async function fetchFromApi<T>(path: string): Promise<T> {
  const res = await fetchWithAuth(path);
  return (await res.json()) as T;
}

export async function fetchMangaChapterSummaries(
  items: Array<{ sourceId: string; mangaId: string }>,
  signal?: AbortSignal
): Promise<Record<string, MangaChapterSummary>> {
  const res = await fetchWithAuth('/api/manga/chapter-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
    signal,
  });
  const data = (await res.json()) as {
    summaries?: Record<string, MangaChapterSummary>;
  };
  return data.summaries || {};
}

/**
 * 同名作品在其他來源的版本（伺服器已知的作品，不會重新搜尋來源）。
 * similar＝沒有同名的，列出的只是書名相近，可能是別部書。
 */
export async function fetchMangaVersions(
  title: string,
  excludeKey: string
): Promise<{ versions: MangaSearchItem[]; similar: boolean }> {
  const params = new URLSearchParams({ title, exclude: excludeKey });
  return fetchFromApi(`/api/manga/versions?${params.toString()}`);
}

/** fetchWithAuth 遇到非登入問題的 401 會照常回傳（查使用者失敗也是），書架不能當成已存好 */
async function fetchMangaShelfApi(
  url: string,
  options?: RequestInit
): Promise<Response> {
  const res = await fetchWithAuth(url, options);
  if (!res.ok) throw new Error(`请求 ${url} 失败: ${res.status}`);
  return res;
}

/**
 * 直接問伺服器這本在不在書架上：斷線時沒存成功的書會留在本機快取，不能當真。
 * 還在路上的收藏／移出先等它做完，問到的才是最後的樣子。
 */
export async function fetchMangaShelfItem(
  sourceId: string,
  mangaId: string
): Promise<MangaShelfItem | null> {
  const key = generateStorageKey(sourceId, mangaId);
  await mangaShelfMutationQueues.get(
    `${getMangaShelfMutationIdentity()}::${key}`
  );
  const res = await fetchMangaShelfApi(
    `/api/manga/shelf?key=${encodeURIComponent(key)}`
  );
  return (await res.json()) as MangaShelfItem | null;
}

/**
 * 書架上已失效的書。stale：key → 最後一次讀到章節的時間（毫秒，從沒讀到過是 0）；
 * searched：其中 7 天內去各來源找過的 key。
 */
export async function fetchStaleMangaShelf(): Promise<{
  stale: Record<string, number>;
  searched: string[];
}> {
  // 書架只存在瀏覽器時，伺服器的更新排程不會檢查它，無從判斷
  if (STORAGE_TYPE === 'localstorage') return { stale: {}, searched: [] };
  return (await fetchMangaShelfApi('/api/manga/shelf/stale')).json();
}

/**
 * 生成存储key
 */
export function generateStorageKey(source: string, id: string): string {
  return `${source}+${id}`;
}

// ---- API ----
/**
 * 读取全部播放记录。
 * 非本地存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 * 在服务端渲染阶段 (window === undefined) 时返回空对象，避免报错。
 */
async function getAllPlayRecordsRaw(): Promise<Record<string, PlayRecord>> {
  // 服务器端渲染阶段直接返回空，交由客户端 useEffect 再行请求
  if (typeof window === 'undefined') {
    return {};
  }

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedPlayRecords();

    if (cachedData) {
      // 返回缓存数据，同时后台异步更新
      fetchFromApi<Record<string, PlayRecord>>(`/api/playrecords`)
        .then((freshData) => {
          // 只有数据真正不同时才更新缓存
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cachePlayRecords(freshData);
            // 触发数据更新事件，供组件监听
            window.dispatchEvent(
              new CustomEvent('playRecordsUpdated', {
                detail: freshData,
              })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步播放记录失败:', err);
          triggerGlobalError('后台同步播放记录失败');
        });

      return cachedData;
    } else {
      // 缓存为空，直接从 API 获取并缓存
      try {
        const freshData = await fetchFromApi<Record<string, PlayRecord>>(
          `/api/playrecords`
        );
        cacheManager.cachePlayRecords(freshData);
        return freshData;
      } catch (err) {
        console.error('获取播放记录失败:', err);
        triggerGlobalError('获取播放记录失败');
        return {};
      }
    }
  }

  // localstorage 模式
  try {
    const raw = localStorage.getItem(PLAY_RECORDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PlayRecord>;
  } catch (err) {
    console.error('读取播放记录失败:', err);
    triggerGlobalError('读取播放记录失败');
    return {};
  }
}

/**
 * 读取当前入口可见的播放记录：普通路径不含特殊源，/under 只含特殊源。
 * 写路径（保存/删除/迁移）走 getAllPlayRecordsRaw，避免读-改-写抹掉另一侧的数据。
 */
export async function getAllPlayRecords(): Promise<Record<string, PlayRecord>> {
  return filterRecordsBySpecialSourceContext(await getAllPlayRecordsRaw());
}

/** 問伺服器要最新的，不先給快取：電視或別的裝置可能剛看到更後面。問不到才用快取 */
export async function getLatestPlayRecords(): Promise<
  Record<string, PlayRecord>
> {
  if (STORAGE_TYPE !== 'localstorage') {
    try {
      const latest = await Promise.race([
        fetchFromApi<Record<string, PlayRecord>>('/api/playrecords'),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('timeout')), 5_000);
        }),
      ]);
      cacheManager.cachePlayRecords(latest);
      return filterRecordsBySpecialSourceContext(latest);
    } catch (err) {
      console.warn('读取最新播放记录失败，改用缓存:', err);
    }
  }
  return getAllPlayRecords();
}

/** 同 getAllPlayRecords，按当前入口过滤后返回缓存快照 */
export function getCachedPlayRecordsSnapshot(): Record<string, PlayRecord> {
  return filterRecordsBySpecialSourceContext(
    getCachedPlayRecordsSnapshotRaw()
  );
}

function getCachedPlayRecordsSnapshotRaw(): Record<string, PlayRecord> {
  if (typeof window === 'undefined') {
    return {};
  }

  if (STORAGE_TYPE !== 'localstorage') {
    const cachedRecords = cacheManager.getCachedPlayRecords();
    if (cachedRecords) {
      return cachedRecords;
    }

    try {
      const username = getAuthInfoFromBrowserCookie()?.username;
      if (!username) return {};

      const raw = localStorage.getItem(`${CACHE_PREFIX}${username}`);
      if (!raw) return {};

      const { playRecords } = JSON.parse(raw) as UserCacheStore;
      return playRecords?.view === currentAdultView() ? playRecords.data : {};
    } catch (err) {
      console.error('读取用户播放记录快照失败:', err);
      return {};
    }
  }

  try {
    const raw = localStorage.getItem(PLAY_RECORDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PlayRecord>;
  } catch (err) {
    console.error('读取本地播放记录快照失败:', err);
    return {};
  }
}

export function getCachedMangaReadRecordsSnapshot(): Record<
  string,
  MangaReadRecord
> {
  if (typeof window === 'undefined') {
    return {};
  }

  if (STORAGE_TYPE !== 'localstorage') {
    const cachedRecords = cacheManager.getCachedMangaReadRecords();
    if (cachedRecords) {
      return cachedRecords;
    }

    try {
      const username = getAuthInfoFromBrowserCookie()?.username;
      if (!username) return {};

      const raw = localStorage.getItem(`${CACHE_PREFIX}${username}`);
      if (!raw) return {};

      const { mangaReadRecords } = JSON.parse(raw) as UserCacheStore;
      return mangaReadRecords?.view === currentAdultView()
        ? mangaReadRecords.data
        : {};
    } catch (err) {
      console.error('读取用户漫画历史快照失败:', err);
      return {};
    }
  }

  try {
    const raw = localStorage.getItem(MANGA_HISTORY_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MangaReadRecord>;
  } catch (err) {
    console.error('读取本地漫画历史快照失败:', err);
    return {};
  }
}

/**
 * 來源沒寫是短劇或成人的，播放頁認不出來就不會說。伺服器是整筆換掉，不沿用上一筆的標記，
 * 短劇下次就回不到直式播放頁，成人影片開著安全模式也看得到
 */
export const keepMarks = <T extends Partial<PlayRecord>>(
  record: T,
  previous?: PlayRecord
): T => ({
  ...record,
  is_duanju: record.is_duanju ?? previous?.is_duanju,
  is_adult: record.is_adult ?? previous?.is_adult,
});

/**
 * 每一筆觀看紀錄最後要存成什麼：紀錄本身、搬到哪一筆了、null 是刪掉了。
 * 連線不好、過幾秒才補寫時照這裡，不會寫回舊的。
 */
const wantedRecords = new Map<string, PlayRecord | string | null>();

/** 連續換來源時，順著找到最後搬去的那一筆 */
const lastMoved = (key: string): string => {
  const wanted = wantedRecords.get(key);
  return typeof wanted === 'string' ? lastMoved(wanted) : key;
};

/**
 * 保存播放记录。
 * 数据库存储模式下使用乐观更新：先更新缓存（立即生效），再异步同步到数据库。
 * restore 是把剛移除的放回來：先確定伺服器存好了才放回清單，沒存成功就丟出錯誤。
 */
export async function savePlayRecord(
  source: string,
  id: string,
  record: PlayRecord,
  { restore = false }: { restore?: boolean } = {}
): Promise<void> {
  const key = generateStorageKey(source, id);
  const previous = getCachedPlayRecordsSnapshotRaw()[key];
  if (source.startsWith('tvbox:') && !record.line && previous?.line) {
    record = { ...record, line: previous.line };
  }
  record = keepMarks(record, previous);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    wantedRecords.set(key, record);
    const sync = () =>
      fetchWithAuth('/api/playrecords', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ key, record }),
      });
    if (restore) await sync();

    // 立即更新缓存
    const cachedRecords = cacheManager.getCachedPlayRecords() || {};
    cachedRecords[key] = record;
    cacheManager.cachePlayRecords(cachedRecords);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: cachedRecords,
      })
    );
    if (restore) return;

    // 异步同步到数据库
    try {
      await sync();
    } catch (err) {
      // 播放记录以用户体验为优先：保留已经写入的本地缓存，避免切集后记忆进度被回滚。
      console.warn('同步播放记录到数据库失败，保留本地缓存:', err);

      // 后台再尝试补一次，不打断当前播放流程。
      window.setTimeout(() => {
        // 這幾秒又存了新的、或整筆搬走刪掉了，就不能再寫回舊的
        if (wantedRecords.get(key) !== record) return;
        sync().catch((retryErr) => {
          console.warn('播放记录后台重试失败:', retryErr);
        });
      }, 3000);
    }
    return;
  }

  // localstorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端保存播放记录到 localStorage');
    return;
  }

  try {
    const allRecords = await getAllPlayRecordsRaw();
    if (source.startsWith('tvbox:') && !record.line && allRecords[key]?.line) {
      record = { ...record, line: allRecords[key].line };
    }
    allRecords[key] = record;
    localStorage.setItem(PLAY_RECORDS_KEY, JSON.stringify(allRecords));
    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: allRecords,
      })
    );
  } catch (err) {
    console.error('保存播放记录失败:', err);
    triggerGlobalError('保存播放记录失败');
    throw err;
  }
}

/**
 * 删除播放记录。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function deletePlayRecord(
  source: string,
  id: string
): Promise<void> {
  const key = generateStorageKey(source, id);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    wantedRecords.set(key, null);
    // 立即更新缓存
    const cachedRecords = cacheManager.getCachedPlayRecords() || {};
    delete cachedRecords[key];
    cacheManager.cachePlayRecords(cachedRecords);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: cachedRecords,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(`/api/playrecords?key=${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      await handleDatabaseOperationFailure('playRecords', err);
      triggerGlobalError('删除播放记录失败');
      throw err;
    }
    return;
  }

  // localstorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端删除播放记录到 localStorage');
    return;
  }

  try {
    const allRecords = await getAllPlayRecordsRaw();
    delete allRecords[key];
    localStorage.setItem(PLAY_RECORDS_KEY, JSON.stringify(allRecords));
    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: allRecords,
      })
    );
  } catch (err) {
    console.error('删除播放记录失败:', err);
    triggerGlobalError('删除播放记录失败');
    throw err;
  }
}

/**
 * 批量删除播放记录。
 * 数据库存储模式下只发起一次 API 请求，并进行一次缓存/事件更新。
 */
export async function deletePlayRecords(keys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys)).filter(Boolean);
  if (uniqueKeys.length === 0) return;

  // 数据库存储模式：一次性乐观更新 + 一次 API 请求
  if (STORAGE_TYPE !== 'localstorage') {
    const cachedRecords = cacheManager.getCachedPlayRecords() || {};
    uniqueKeys.forEach((key) => {
      wantedRecords.set(key, null);
      delete cachedRecords[key];
    });
    cacheManager.cachePlayRecords(cachedRecords);

    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: cachedRecords,
      })
    );

    try {
      await fetchWithAuth('/api/playrecords', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys: uniqueKeys }),
      });
    } catch (err) {
      await handleDatabaseOperationFailure('playRecords', err);
      triggerGlobalError('删除播放记录失败');
      throw err;
    }
    return;
  }

  // localstorage 模式：一次性更新本地数据和事件
  if (typeof window === 'undefined') {
    console.warn('无法在服务端删除播放记录到 localStorage');
    return;
  }

  try {
    const allRecords = await getAllPlayRecordsRaw();
    uniqueKeys.forEach((key) => {
      delete allRecords[key];
    });
    localStorage.setItem(PLAY_RECORDS_KEY, JSON.stringify(allRecords));
    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: allRecords,
      })
    );
  } catch (err) {
    console.error('批量删除播放记录失败:', err);
    triggerGlobalError('删除播放记录失败');
    throw err;
  }
}

/** 搬移要一筆寫完再寫下一筆：馬上又換回來時，前一筆最後的刪除會刪掉剛搬回來的紀錄 */
let moving: Promise<void> = Promise.resolve();

/**
 * 迁移播放记录到新的 source/id。
 * 用于换源时保留单一记忆点语义：当前进度迁移到新源后，再清理旧源记录。
 */
export async function migratePlayRecord(
  fromSource: string,
  fromId: string,
  toSource: string,
  toId: string,
  record: PlayRecord
): Promise<void> {
  const fromKey = generateStorageKey(fromSource, fromId);
  const toKey = generateStorageKey(toSource, toId);

  if (fromKey === toKey) {
    await savePlayRecord(toSource, toId, record);
    return;
  }
  record = keepMarks(record, getCachedPlayRecordsSnapshotRaw()[fromKey]);

  if (STORAGE_TYPE !== 'localstorage') {
    wantedRecords.set(fromKey, toKey).set(toKey, record);
    const cachedRecords = {
      ...(cacheManager.getCachedPlayRecords() || {}),
    };

    delete cachedRecords[fromKey];
    cachedRecords[toKey] = record;
    cacheManager.cachePlayRecords(cachedRecords);

    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: cachedRecords,
      })
    );

    const persistMove = async () => {
      // 排隊或補做的時候可能又往下看了、又換了來源：寫最後的那一份，刪掉了就不寫
      const newestKey = lastMoved(toKey);
      const newest = wantedRecords.get(newestKey);
      if (newest) {
        await fetchWithAuth('/api/playrecords', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ key: newestKey, record: newest }),
        });
      }
      // 新的確定存好了才刪舊的；已經換回來、又存過的不能刪
      if (typeof wantedRecords.get(fromKey) === 'string') {
        await fetchWithAuth(
          `/api/playrecords?key=${encodeURIComponent(fromKey)}`,
          {
            method: 'DELETE',
          }
        );
      }
    };

    moving = moving.then(persistMove).catch(async (err) => {
      console.warn('迁移播放记录到数据库失败，稍后重试:', err);
      await new Promise((resolve) => window.setTimeout(resolve, 3000));
      await persistMove().catch((retryErr) => {
        console.warn('迁移播放记录后台重试失败:', retryErr);
      });
    });
    return;
  }

  if (typeof window === 'undefined') {
    console.warn('无法在服务端迁移播放记录到 localStorage');
    return;
  }

  try {
    const allRecords = await getAllPlayRecordsRaw();
    delete allRecords[fromKey];
    allRecords[toKey] = record;
    localStorage.setItem(PLAY_RECORDS_KEY, JSON.stringify(allRecords));
    window.dispatchEvent(
      new CustomEvent('playRecordsUpdated', {
        detail: allRecords,
      })
    );
  } catch (err) {
    console.error('迁移播放记录失败:', err);
    triggerGlobalError('迁移播放记录失败');
    throw err;
  }
}

/* ---------------- 搜索历史相关 API ---------------- */

/**
 * 特殊源（/under）上下文的搜索历史：只存本机 localStorage，不同步服务端、不进导出/迁移。
 * 搜索关键词本身不带源信息，无法在读出口用 filterRecordsBySpecialSourceContext 过滤，
 * 因此改在写入时按入口分流：/under 只写本机特殊源桶，普通入口维持原有行为，双向互不可见。
 * 与「特殊源入口是本机 cookie、只影响这台设备」的口径一致。
 */
function getSpecialSearchHistoryLocal(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_SPECIAL_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as string[];
    return Array.isArray(arr) ? Array.from(new Set(arr)) : [];
  } catch (err) {
    console.error('读取特殊源搜索历史失败:', err);
    return [];
  }
}

/** 写入本机特殊源搜索历史，并广播更新事件（供搜索页监听刷新） */
function setSpecialSearchHistoryLocal(history: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SEARCH_HISTORY_SPECIAL_KEY, JSON.stringify(history));
  } catch (err) {
    console.error('保存特殊源搜索历史失败:', err);
  }
  // 存的時候已經離開這個入口，就不能讓一般搜尋頁看到
  if (!isSpecialSourceContext()) return;
  window.dispatchEvent(
    new CustomEvent('searchHistoryUpdated', { detail: history })
  );
}

/**
 * 获取搜索历史。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
export async function getSearchHistory(): Promise<string[]> {
  // 服务器端渲染阶段直接返回空
  if (typeof window === 'undefined') {
    return [];
  }

  // 特殊源（/under）上下文：只读本机特殊源历史，与普通入口双向隔离
  if (isSpecialSourceContext()) {
    return getSpecialSearchHistoryLocal();
  }

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedSearchHistory();

    if (cachedData) {
      // 返回缓存数据，同时后台异步更新
      fetchFromApi<string[]>(`/api/searchhistory`)
        .then((freshData) => {
          // 去重处理
          const uniqueData = Array.from(new Set(freshData));
          // 只有数据真正不同时才更新缓存
          if (JSON.stringify(cachedData) !== JSON.stringify(uniqueData)) {
            cacheManager.cacheSearchHistory(uniqueData);
            // 触发数据更新事件
            window.dispatchEvent(
              new CustomEvent('searchHistoryUpdated', {
                detail: uniqueData,
              })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步搜索历史失败:', err);
          triggerGlobalError('后台同步搜索历史失败');
        });

      return cachedData;
    } else {
      // 缓存为空，直接从 API 获取并缓存
      try {
        const freshData = await fetchFromApi<string[]>(`/api/searchhistory`);
        // 去重处理
        const uniqueData = Array.from(new Set(freshData));
        cacheManager.cacheSearchHistory(uniqueData);
        return uniqueData;
      } catch (err) {
        console.error('获取搜索历史失败:', err);
        triggerGlobalError('获取搜索历史失败');
        return [];
      }
    }
  }

  // localStorage 模式
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as string[];
    // 仅返回字符串数组，并去重
    const validArray = Array.isArray(arr) ? arr : [];
    return Array.from(new Set(validArray));
  } catch (err) {
    console.error('读取搜索历史失败:', err);
    triggerGlobalError('读取搜索历史失败');
    return [];
  }
}

/** 繁體、簡體寫法算同一個詞，不然「最近找過」會出現兩個一樣的 */
async function sameWordAs(keyword: string) {
  const simplify =
    (await loadTraditionalToSimplifiedConverter()) ?? ((text: string) => text);
  const plain = simplify(keyword);
  return (word: string) => simplify(word) === plain;
}

/**
 * 将关键字添加到搜索历史。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function addSearchHistory(keyword: string): Promise<void> {
  const trimmed = keyword.trim();
  if (!trimmed) return;

  // 特殊源（/under）上下文：只写本机特殊源历史，不落服务端
  if (isSpecialSourceContext()) {
    const isSame = await sameWordAs(trimmed);
    const history = getSpecialSearchHistoryLocal();
    const newHistory = [trimmed, ...history.filter((k) => !isSame(k))];
    if (newHistory.length > SEARCH_HISTORY_LIMIT) {
      newHistory.length = SEARCH_HISTORY_LIMIT;
    }
    setSpecialSearchHistoryLocal(newHistory);
    return;
  }

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedHistory = cacheManager.getCachedSearchHistory() || [];
    const newHistory = [trimmed, ...cachedHistory.filter((k) => k !== trimmed)];
    // 限制长度
    if (newHistory.length > SEARCH_HISTORY_LIMIT) {
      newHistory.length = SEARCH_HISTORY_LIMIT;
    }
    cacheManager.cacheSearchHistory(newHistory);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('searchHistoryUpdated', {
        detail: newHistory,
      })
    );

    // 异步同步到数据库
    try {
      const response = await fetchWithAuth('/api/searchhistory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ keyword: trimmed }),
      });
      const saved: string[] = await response.json();
      const shown = cacheManager.getCachedSearchHistory() || [];
      // 伺服器會拿掉另一種寫法，畫面跟著拿掉；等的時候又搜了別的，就等那一次的結果
      if (shown[0] !== trimmed) return;
      const kept = shown.filter((word) => saved.includes(word));
      cacheManager.cacheSearchHistory(kept);
      if (isSpecialSourceContext()) return;
      window.dispatchEvent(
        new CustomEvent('searchHistoryUpdated', { detail: kept })
      );
    } catch (err) {
      await handleDatabaseOperationFailure('searchHistory', err);
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') return;

  try {
    const isSame = await sameWordAs(trimmed);
    // 等字典的時候換到 /under 了：兩邊的紀錄不能混在一起，這個詞就不記
    if (isSpecialSourceContext()) return;
    const history = await getSearchHistory();
    const newHistory = [trimmed, ...history.filter((k) => !isSame(k))];
    // 限制长度
    if (newHistory.length > SEARCH_HISTORY_LIMIT) {
      newHistory.length = SEARCH_HISTORY_LIMIT;
    }
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(newHistory));
    window.dispatchEvent(
      new CustomEvent('searchHistoryUpdated', {
        detail: newHistory,
      })
    );
  } catch (err) {
    console.error('保存搜索历史失败:', err);
    triggerGlobalError('保存搜索历史失败');
  }
}

/**
 * 清空搜索历史。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function clearSearchHistory(): Promise<void> {
  // 特殊源（/under）上下文：只清本机特殊源历史
  if (isSpecialSourceContext()) {
    setSpecialSearchHistoryLocal([]);
    return;
  }

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    cacheManager.cacheSearchHistory([]);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('searchHistoryUpdated', {
        detail: [],
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(`/api/searchhistory`, {
        method: 'DELETE',
      });
    } catch (err) {
      await handleDatabaseOperationFailure('searchHistory', err);
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SEARCH_HISTORY_KEY);
  window.dispatchEvent(
    new CustomEvent('searchHistoryUpdated', {
      detail: [],
    })
  );
}

/**
 * 删除单条搜索历史。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function deleteSearchHistory(keyword: string): Promise<void> {
  const trimmed = keyword.trim();
  if (!trimmed) return;

  // 特殊源（/under）上下文：只删本机特殊源历史
  if (isSpecialSourceContext()) {
    const history = getSpecialSearchHistoryLocal();
    setSpecialSearchHistoryLocal(history.filter((k) => k !== trimmed));
    return;
  }

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedHistory = cacheManager.getCachedSearchHistory() || [];
    const newHistory = cachedHistory.filter((k) => k !== trimmed);
    cacheManager.cacheSearchHistory(newHistory);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('searchHistoryUpdated', {
        detail: newHistory,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(
        `/api/searchhistory?keyword=${encodeURIComponent(trimmed)}`,
        {
          method: 'DELETE',
        }
      );
    } catch (err) {
      await handleDatabaseOperationFailure('searchHistory', err);
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') return;

  try {
    const history = await getSearchHistory();
    const newHistory = history.filter((k) => k !== trimmed);
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(newHistory));
    window.dispatchEvent(
      new CustomEvent('searchHistoryUpdated', {
        detail: newHistory,
      })
    );
  } catch (err) {
    console.error('删除搜索历史失败:', err);
    triggerGlobalError('删除搜索历史失败');
  }
}

// ---------------- 收藏相关 API ----------------

// 模块级别的防重复请求机制
let pendingFavoritesBackgroundRequest: Promise<void> | null = null;
let pendingFavoritesFetchRequest: Promise<Record<string, Favorite>> | null =
  null;
let lastFavoritesBackgroundFetchTime = 0;
const MIN_BACKGROUND_FETCH_INTERVAL = 3000; // 3秒内不重复后台请求

/**
 * 获取全部收藏（未按入口过滤，仅供内部读-改-写使用）。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
async function getAllFavoritesRaw(): Promise<Record<string, Favorite>> {
  // 服务器端渲染阶段直接返回空
  if (typeof window === 'undefined') {
    return {};
  }

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedFavorites();

    if (cachedData) {
      // 有缓存：返回缓存，后台异步刷新（带防抖和防重复）
      const now = Date.now();
      if (
        now - lastFavoritesBackgroundFetchTime >
          MIN_BACKGROUND_FETCH_INTERVAL &&
        !pendingFavoritesBackgroundRequest
      ) {
        lastFavoritesBackgroundFetchTime = now;

        pendingFavoritesBackgroundRequest = (async () => {
          try {
            const freshData = await fetchFromApi<Record<string, Favorite>>(
              `/api/favorites`
            );
            // 只有数据真正不同时才更新缓存
            if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
              cacheManager.cacheFavorites(freshData);
              // 触发数据更新事件
              window.dispatchEvent(
                new CustomEvent('favoritesUpdated', {
                  detail: freshData,
                })
              );
            }
          } catch (err) {
            console.warn('后台同步收藏失败:', err);
            triggerGlobalError('后台同步收藏失败');
          } finally {
            pendingFavoritesBackgroundRequest = null;
          }
        })();
      }

      return cachedData;
    } else {
      // 无缓存：直接获取（防重复请求）
      if (pendingFavoritesFetchRequest) {
        return pendingFavoritesFetchRequest;
      }

      pendingFavoritesFetchRequest = (async () => {
        try {
          const freshData = await fetchFromApi<Record<string, Favorite>>(
            `/api/favorites`
          );
          cacheManager.cacheFavorites(freshData);
          return freshData;
        } catch (err) {
          console.error('获取收藏失败:', err);
          triggerGlobalError('获取收藏失败');
          return {};
        } finally {
          pendingFavoritesFetchRequest = null;
        }
      })();

      return pendingFavoritesFetchRequest;
    }
  }

  // localStorage 模式
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, Favorite>;
  } catch (err) {
    console.error('读取收藏失败:', err);
    triggerGlobalError('读取收藏失败');
    return {};
  }
}

/**
 * 获取当前入口可见的收藏：普通路径不含特殊源，/under 只含特殊源。
 */
export async function getAllFavorites(): Promise<Record<string, Favorite>> {
  return filterRecordsBySpecialSourceContext(await getAllFavoritesRaw());
}

/**
 * 保存收藏。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 * restore 是把剛取消的放回來：「來源沒了」的標記照舊，伺服器存好了才放回清單。
 */
export async function saveFavorite(
  source: string,
  id: string,
  favorite: Favorite,
  { restore = false }: { restore?: boolean } = {}
): Promise<void> {
  const key = generateStorageKey(source, id);
  // 用户主动收藏相同来源和 ID 时，清除此前的失效状态。
  if (!restore) favorite = { ...favorite, is_invalid: false };

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    const sync = () =>
      fetchWithAuth('/api/favorites', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ key, favorite, restore }),
      });
    if (restore) await sync();

    // 立即更新缓存
    const cachedFavorites = cacheManager.getCachedFavorites() || {};
    cachedFavorites[key] = favorite;
    cacheManager.cacheFavorites(cachedFavorites);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('favoritesUpdated', {
        detail: cachedFavorites,
      })
    );
    if (restore) return;

    // 异步同步到数据库
    try {
      await sync();
    } catch (err) {
      await handleDatabaseOperationFailure('favorites', err);
      triggerGlobalError('保存收藏失败');
      throw err;
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端保存收藏到 localStorage');
    return;
  }

  try {
    const allFavorites = await getAllFavoritesRaw();
    allFavorites[key] = favorite;
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(allFavorites));
    window.dispatchEvent(
      new CustomEvent('favoritesUpdated', {
        detail: allFavorites,
      })
    );
  } catch (err) {
    console.error('保存收藏失败:', err);
    triggerGlobalError('保存收藏失败');
    throw err;
  }
}

/**
 * 删除收藏。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function deleteFavorite(
  source: string,
  id: string
): Promise<void> {
  const key = generateStorageKey(source, id);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedFavorites = cacheManager.getCachedFavorites() || {};
    delete cachedFavorites[key];
    cacheManager.cacheFavorites(cachedFavorites);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('favoritesUpdated', {
        detail: cachedFavorites,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(`/api/favorites?key=${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      await handleDatabaseOperationFailure('favorites', err);
      triggerGlobalError('删除收藏失败');
      throw err;
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端删除收藏到 localStorage');
    return;
  }

  try {
    const allFavorites = await getAllFavoritesRaw();
    delete allFavorites[key];
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(allFavorites));
    window.dispatchEvent(
      new CustomEvent('favoritesUpdated', {
        detail: allFavorites,
      })
    );
  } catch (err) {
    console.error('删除收藏失败:', err);
    triggerGlobalError('删除收藏失败');
    throw err;
  }
}

/**
 * 判断是否已收藏。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
export async function isFavorited(
  source: string,
  id: string
): Promise<boolean> {
  const key = generateStorageKey(source, id);

  // 数据库存储模式：直接从缓存读取，不触发后台刷新
  // 后台刷新由 getAllFavorites() 统一管理，避免重复请求
  if (STORAGE_TYPE !== 'localstorage') {
    const cachedFavorites = cacheManager.getCachedFavorites();

    if (cachedFavorites) {
      // 直接返回缓存结果，不触发后台刷新
      return !!cachedFavorites[key];
    } else {
      // 缓存为空时，调用 getAllFavorites() 来获取并缓存数据
      // 这样可以复用 getAllFavorites() 中的防重复请求机制
      const allFavorites = await getAllFavoritesRaw();
      return !!allFavorites[key];
    }
  }

  // localStorage 模式
  const allFavorites = await getAllFavoritesRaw();
  return !!allFavorites[key];
}

/**
 * 清空当前入口可见的播放记录：
 * 普通入口只清普通源，/under 只清特殊源，另一侧的数据保留（与读路径隔离口径一致）。
 */
export async function clearAllPlayRecords(): Promise<void> {
  if (STORAGE_TYPE === 'localstorage' && typeof window === 'undefined') return;

  const raw = await getAllPlayRecordsRaw();
  const visibleKeys = Object.keys(filterRecordsBySpecialSourceContext(raw));
  // 复用批删：DB 模式一次请求、localStorage 模式一次落盘；无可见记录时自动 no-op
  await deletePlayRecords(visibleKeys);
}

/**
 * 批量删除收藏（按 source+id 组成的 key）。
 * 与 deletePlayRecords 对称：DB 模式一次性乐观更新 + 一次 API 请求。
 */
export async function deleteFavorites(keys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys)).filter(Boolean);
  if (uniqueKeys.length === 0) return;

  // 数据库存储模式：一次性乐观更新 + 一次 API 请求
  if (STORAGE_TYPE !== 'localstorage') {
    const cachedFavorites = cacheManager.getCachedFavorites() || {};
    uniqueKeys.forEach((key) => {
      delete cachedFavorites[key];
    });
    cacheManager.cacheFavorites(cachedFavorites);

    window.dispatchEvent(
      new CustomEvent('favoritesUpdated', {
        detail: cachedFavorites,
      })
    );

    try {
      await fetchWithAuth('/api/favorites', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys: uniqueKeys }),
      });
    } catch (err) {
      await handleDatabaseOperationFailure('favorites', err);
      triggerGlobalError('删除收藏失败');
      throw err;
    }
    return;
  }

  // localStorage 模式：一次性更新本地数据和事件
  if (typeof window === 'undefined') {
    console.warn('无法在服务端删除收藏到 localStorage');
    return;
  }

  try {
    const allFavorites = await getAllFavoritesRaw();
    uniqueKeys.forEach((key) => {
      delete allFavorites[key];
    });
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(allFavorites));
    window.dispatchEvent(
      new CustomEvent('favoritesUpdated', {
        detail: allFavorites,
      })
    );
  } catch (err) {
    console.error('批量删除收藏失败:', err);
    triggerGlobalError('删除收藏失败');
    throw err;
  }
}

/**
 * 清空当前入口可见的收藏：
 * 普通入口只清普通源，/under 只清特殊源，另一侧的数据保留。
 */
export async function clearAllFavorites(): Promise<void> {
  if (STORAGE_TYPE === 'localstorage' && typeof window === 'undefined') return;

  const raw = await getAllFavoritesRaw();
  const visibleKeys = Object.keys(filterRecordsBySpecialSourceContext(raw));
  await deleteFavorites(visibleKeys);
}

// ---------------- 漫画书架 / 历史 API ----------------

export async function getAllMangaShelf(
  options: { throwOnError?: boolean } = {}
): Promise<Record<string, MangaShelfItem>> {
  if (typeof window === 'undefined') return {};

  if (STORAGE_TYPE !== 'localstorage') {
    const cachedData = cacheManager.getCachedMangaShelf();
    if (cachedData) {
      fetchFromApi<Record<string, MangaShelfItem>>('/api/manga/shelf')
        .then((freshData) => {
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cacheMangaShelf(freshData);
            window.dispatchEvent(
              new CustomEvent('mangaShelfUpdated', { detail: freshData })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步漫画书架失败:', err);
        });
      return cachedData;
    }

    try {
      const freshData = await fetchFromApi<Record<string, MangaShelfItem>>(
        '/api/manga/shelf'
      );
      cacheManager.cacheMangaShelf(freshData);
      return freshData;
    } catch (err) {
      console.error('获取漫画书架失败:', err);
      triggerGlobalError('漫画书架读不到，看看网络是不是断了');
      if (options.throwOnError) throw err;
      return {};
    }
  }

  try {
    const raw = localStorage.getItem(MANGA_SHELF_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MangaShelfItem>;
  } catch (err) {
    console.error('读取漫画书架失败:', err);
    triggerGlobalError('漫画书架读不到，看看网络是不是断了');
    if (options.throwOnError) throw err;
    return {};
  }
}

export class MangaShelfMutationCancelledError extends Error {
  constructor() {
    super('使用者已切換，已取消排隊中的書架操作');
    this.name = 'MangaShelfMutationCancelledError';
  }
}

const mangaShelfMutationQueues = new Map<string, Promise<void>>();
const mangaShelfMutationIntents = new Map<string, number>();

function getMangaShelfMutationIdentity(): string {
  return getAuthInfoFromBrowserCookie()?.username || 'anonymous';
}

function enqueueMangaShelfMutation(
  key: string,
  applyOptimistic: () => void,
  mutation: () => Promise<void>
): Promise<void> {
  const identity = getMangaShelfMutationIdentity();
  const queueKey = `${identity}::${key}`;
  const generation = (mangaShelfMutationIntents.get(queueKey) || 0) + 1;
  mangaShelfMutationIntents.set(queueKey, generation);
  try {
    // UI 立即反映最新意圖；真正網路 mutation 仍依 FIFO 執行。
    applyOptimistic();
  } catch (error) {
    if (mangaShelfMutationIntents.get(queueKey) === generation) {
      mangaShelfMutationIntents.delete(queueKey);
    }
    return Promise.reject(error);
  }

  const previous = mangaShelfMutationQueues.get(queueKey) ?? Promise.resolve();
  const queued = previous.then(async () => {
    if (getMangaShelfMutationIdentity() !== identity) {
      if (identity !== 'anonymous') {
        cacheManager.clearMangaShelfForUsername(identity);
      }
      throw new MangaShelfMutationCancelledError();
    }
    // 前一筆失敗的 recovery 可能回填舊值；最新意圖在執行前再套用一次。
    if (mangaShelfMutationIntents.get(queueKey) === generation) {
      applyOptimistic();
    }
    await mutation();
  });
  const tail = queued.catch(() => undefined);
  mangaShelfMutationQueues.set(queueKey, tail);
  void tail.then(() => {
    if (mangaShelfMutationQueues.get(queueKey) === tail) {
      mangaShelfMutationQueues.delete(queueKey);
      mangaShelfMutationIntents.delete(queueKey);
    }
  });
  return queued;
}

export function saveMangaShelf(
  sourceId: string,
  mangaId: string,
  item: MangaShelfItem
): Promise<void> {
  const key = generateStorageKey(sourceId, mangaId);
  if (STORAGE_TYPE !== 'localstorage') {
    const applyOptimistic = () => {
      const cached = cacheManager.getCachedMangaShelf();
      // cache 過期時由呼叫端維持本地 optimistic state，避免單筆 cache 覆蓋完整書架。
      if (!cached) return;
      cached[key] = item;
      cacheManager.cacheMangaShelf(cached);
      window.dispatchEvent(
        new CustomEvent('mangaShelfUpdated', { detail: cached })
      );
    };
    return enqueueMangaShelfMutation(key, applyOptimistic, async () => {
      try {
        await fetchMangaShelfApi('/api/manga/shelf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, item }),
        });
      } catch (err) {
        await handleDatabaseOperationFailure('mangaShelf', err);
        throw err;
      }
    });
  }

  return enqueueMangaShelfMutation(
    key,
    () => undefined,
    async () => {
      const allItems = await getAllMangaShelf();
      allItems[key] = item;
      localStorage.setItem(MANGA_SHELF_KEY, JSON.stringify(allItems));
      window.dispatchEvent(
        new CustomEvent('mangaShelfUpdated', { detail: allItems })
      );
    }
  );
}

export function deleteMangaShelf(
  sourceId: string,
  mangaId: string
): Promise<void> {
  const key = generateStorageKey(sourceId, mangaId);
  if (STORAGE_TYPE !== 'localstorage') {
    const applyOptimistic = () => {
      const cached = cacheManager.getCachedMangaShelf();
      if (!cached) return;
      delete cached[key];
      cacheManager.cacheMangaShelf(cached);
      window.dispatchEvent(
        new CustomEvent('mangaShelfUpdated', { detail: cached })
      );
    };
    return enqueueMangaShelfMutation(key, applyOptimistic, async () => {
      try {
        await fetchMangaShelfApi(
          `/api/manga/shelf?key=${encodeURIComponent(key)}`,
          { method: 'DELETE' }
        );
      } catch (err) {
        await handleDatabaseOperationFailure('mangaShelf', err);
        throw err;
      }
    });
  }

  return enqueueMangaShelfMutation(
    key,
    () => undefined,
    async () => {
      const allItems = await getAllMangaShelf();
      delete allItems[key];
      localStorage.setItem(MANGA_SHELF_KEY, JSON.stringify(allItems));
      window.dispatchEvent(
        new CustomEvent('mangaShelfUpdated', { detail: allItems })
      );
    }
  );
}

export async function clearAllMangaShelf(): Promise<void> {
  if (STORAGE_TYPE !== 'localstorage') {
    cacheManager.cacheMangaShelf({});
    window.dispatchEvent(new CustomEvent('mangaShelfUpdated', { detail: {} }));
    try {
      await fetchWithAuth('/api/manga/shelf', { method: 'DELETE' });
    } catch (err) {
      await handleDatabaseOperationFailure('mangaShelf', err);
      throw err;
    }
    return;
  }

  localStorage.removeItem(MANGA_SHELF_KEY);
  window.dispatchEvent(new CustomEvent('mangaShelfUpdated', { detail: {} }));
}

function trimMangaReadRecords(
  records: Record<string, MangaReadRecord>
): Record<string, MangaReadRecord> {
  const entries = Object.entries(records);
  if (entries.length <= DEFAULT_MAX_MANGA_HISTORY_THRESHOLD) return records;

  return Object.fromEntries(
    entries
      .sort(([, a], [, b]) => b.saveTime - a.saveTime)
      .slice(0, DEFAULT_MAX_MANGA_HISTORY_RECORDS)
  );
}

export async function getAllMangaReadRecords(
  options: { throwOnError?: boolean } = {}
): Promise<Record<string, MangaReadRecord>> {
  if (typeof window === 'undefined') return {};

  if (STORAGE_TYPE !== 'localstorage') {
    const cachedData = cacheManager.getCachedMangaReadRecords();
    if (cachedData) {
      fetchFromApi<Record<string, MangaReadRecord>>('/api/manga/history')
        .then((freshData) => {
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cacheMangaReadRecords(freshData);
            window.dispatchEvent(
              new CustomEvent('mangaHistoryUpdated', { detail: freshData })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步漫画历史失败:', err);
        });
      return cachedData;
    }

    try {
      const freshData = await fetchFromApi<Record<string, MangaReadRecord>>(
        '/api/manga/history'
      );
      cacheManager.cacheMangaReadRecords(freshData);
      return freshData;
    } catch (err) {
      console.error('获取漫画历史失败:', err);
      triggerGlobalError('漫画纪录读不到，看看网络是不是断了');
      if (options.throwOnError) throw err;
      return {};
    }
  }

  try {
    const raw = localStorage.getItem(MANGA_HISTORY_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MangaReadRecord>;
  } catch (err) {
    console.error('读取漫画历史失败:', err);
    triggerGlobalError('漫画纪录读不到，看看网络是不是断了');
    if (options.throwOnError) throw err;
    return {};
  }
}

export async function saveMangaReadRecord(
  sourceId: string,
  mangaId: string,
  record: MangaReadRecord
): Promise<void> {
  const key = generateStorageKey(sourceId, mangaId);

  if (STORAGE_TYPE !== 'localstorage') {
    const cached = cacheManager.getCachedMangaReadRecords();
    // cache 過期時不動它：只放這一筆會被當成完整的紀錄，其他的看起來像不見了
    if (cached) {
      cached[key] = record;
      const trimmedRecords = trimMangaReadRecords(cached);
      cacheManager.cacheMangaReadRecords(trimmedRecords);
      window.dispatchEvent(
        new CustomEvent('mangaHistoryUpdated', { detail: trimmedRecords })
      );
    }

    try {
      await fetchWithAuth('/api/manga/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, record }),
        // 切到背景／離開閱讀頁時的最後一筆進度：iOS 會馬上凍結頁面，沒有 keepalive 請求常被丟掉
        keepalive: true,
      });
    } catch (err) {
      await handleDatabaseOperationFailure('mangaHistory', err);
      throw err;
    }
    return;
  }

  const allRecords = await getAllMangaReadRecords();
  allRecords[key] = record;
  const trimmedRecords = trimMangaReadRecords(allRecords);
  localStorage.setItem(MANGA_HISTORY_KEY, JSON.stringify(trimmedRecords));
  window.dispatchEvent(
    new CustomEvent('mangaHistoryUpdated', { detail: trimmedRecords })
  );
}

export async function deleteMangaReadRecord(
  sourceId: string,
  mangaId: string
): Promise<void> {
  const key = generateStorageKey(sourceId, mangaId);

  if (STORAGE_TYPE !== 'localstorage') {
    const cached = cacheManager.getCachedMangaReadRecords();
    if (cached) {
      delete cached[key];
      cacheManager.cacheMangaReadRecords(cached);
      window.dispatchEvent(
        new CustomEvent('mangaHistoryUpdated', { detail: cached })
      );
    }

    try {
      await fetchWithAuth(`/api/manga/history?key=${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      await handleDatabaseOperationFailure('mangaHistory', err);
      throw err;
    }
    return;
  }

  const allRecords = await getAllMangaReadRecords();
  delete allRecords[key];
  localStorage.setItem(MANGA_HISTORY_KEY, JSON.stringify(allRecords));
  window.dispatchEvent(
    new CustomEvent('mangaHistoryUpdated', { detail: allRecords })
  );
}

export async function clearAllMangaReadRecords(): Promise<void> {
  if (STORAGE_TYPE !== 'localstorage') {
    cacheManager.cacheMangaReadRecords({});
    window.dispatchEvent(
      new CustomEvent('mangaHistoryUpdated', { detail: {} })
    );
    try {
      await fetchWithAuth('/api/manga/history', { method: 'DELETE' });
    } catch (err) {
      await handleDatabaseOperationFailure('mangaHistory', err);
      throw err;
    }
    return;
  }

  localStorage.removeItem(MANGA_HISTORY_KEY);
  window.dispatchEvent(new CustomEvent('mangaHistoryUpdated', { detail: {} }));
}

// ---------------- 混合缓存辅助函数 ----------------

/**
 * 清除当前用户的所有缓存数据
 * 用于用户登出时清理缓存
 */
export function clearUserCache(): void {
  if (STORAGE_TYPE !== 'localstorage') {
    cacheManager.clearUserCache();
  }
}

/**
 * 手动刷新所有缓存数据
 * 强制从服务器重新获取数据并更新缓存
 */
export async function refreshAllCache(): Promise<void> {
  if (STORAGE_TYPE === 'localstorage') return;

  try {
    // 使用 Promise 缓存防止并发重复刷新
    await cacheManager.getOrCreateRequest('refresh-all-cache', async () => {
      // 并行刷新所有数据
      const [
        playRecords,
        favorites,
        mangaShelf,
        mangaHistory,
        searchHistory,
        skipConfigs,
      ] = await Promise.allSettled([
        fetchFromApi<Record<string, PlayRecord>>(`/api/playrecords`),
        fetchFromApi<Record<string, Favorite>>(`/api/favorites`),
        fetchFromApi<Record<string, MangaShelfItem>>(`/api/manga/shelf`),
        fetchFromApi<Record<string, MangaReadRecord>>(`/api/manga/history`),
        fetchFromApi<string[]>(`/api/searchhistory`),
        fetchFromApi<Record<string, SkipConfig>>(`/api/skipconfigs`),
      ]);

      if (playRecords.status === 'fulfilled') {
        cacheManager.cachePlayRecords(playRecords.value);
        window.dispatchEvent(
          new CustomEvent('playRecordsUpdated', {
            detail: playRecords.value,
          })
        );
      }

      if (favorites.status === 'fulfilled') {
        cacheManager.cacheFavorites(favorites.value);
        window.dispatchEvent(
          new CustomEvent('favoritesUpdated', {
            detail: favorites.value,
          })
        );
      }

      if (mangaShelf.status === 'fulfilled') {
        cacheManager.cacheMangaShelf(mangaShelf.value);
        window.dispatchEvent(
          new CustomEvent('mangaShelfUpdated', {
            detail: mangaShelf.value,
          })
        );
      }

      if (mangaHistory.status === 'fulfilled') {
        cacheManager.cacheMangaReadRecords(mangaHistory.value);
        window.dispatchEvent(
          new CustomEvent('mangaHistoryUpdated', {
            detail: mangaHistory.value,
          })
        );
      }

      if (searchHistory.status === 'fulfilled') {
        cacheManager.cacheSearchHistory(searchHistory.value);
        window.dispatchEvent(
          new CustomEvent('searchHistoryUpdated', {
            detail: searchHistory.value,
          })
        );
      }

      if (skipConfigs.status === 'fulfilled') {
        cacheManager.cacheSkipConfigs(skipConfigs.value);
        window.dispatchEvent(
          new CustomEvent('skipConfigsUpdated', {
            detail: skipConfigs.value,
          })
        );
      }
    });
  } catch (err) {
    console.error('刷新缓存失败:', err);
    triggerGlobalError('刷新缓存失败');
  }
}

/**
 * 获取缓存状态信息
 * 用于调试和监控缓存健康状态
 */
export function getCacheStatus(): {
  hasPlayRecords: boolean;
  hasFavorites: boolean;
  hasSearchHistory: boolean;
  hasSkipConfigs: boolean;
  hasMangaShelf: boolean;
  hasMangaHistory: boolean;
  username: string | null;
} {
  if (STORAGE_TYPE === 'localstorage') {
    return {
      hasPlayRecords: false,
      hasFavorites: false,
      hasSearchHistory: false,
      hasSkipConfigs: false,
      hasMangaShelf: false,
      hasMangaHistory: false,
      username: null,
    };
  }

  const authInfo = getAuthInfoFromBrowserCookie();
  return {
    hasPlayRecords: !!cacheManager.getCachedPlayRecords(),
    hasFavorites: !!cacheManager.getCachedFavorites(),
    hasSearchHistory: !!cacheManager.getCachedSearchHistory(),
    hasSkipConfigs: !!cacheManager.getCachedSkipConfigs(),
    hasMangaShelf: !!cacheManager.getCachedMangaShelf(),
    hasMangaHistory: !!cacheManager.getCachedMangaReadRecords(),
    username: authInfo?.username || null,
  };
}

// ---------------- React Hook 辅助类型 ----------------

export type CacheUpdateEvent =
  | 'playRecordsUpdated'
  | 'favoritesUpdated'
  | 'searchHistoryUpdated'
  | 'skipConfigsUpdated'
  | 'mangaShelfUpdated'
  | 'mangaHistoryUpdated'
  | 'bookHistoryUpdated';

/**
 * 用于 React 组件监听数据更新的事件监听器
 * 使用方法：
 *
 * useEffect(() => {
 *   const unsubscribe = subscribeToDataUpdates('playRecordsUpdated', (data) => {
 *     setPlayRecords(data);
 *   });
 *   return unsubscribe;
 * }, []);
 */
export function subscribeToDataUpdates<T>(
  eventType: CacheUpdateEvent,
  callback: (data: T) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handleUpdate = (event: CustomEvent) => {
    // 收藏 / 播放记录的推送同样按入口过滤，与 getAll* 出口保持一致
    if (
      eventType === 'playRecordsUpdated' ||
      eventType === 'favoritesUpdated'
    ) {
      callback(filterRecordsBySpecialSourceContext(event.detail) as T);
      return;
    }
    // 搜索历史按入口隔离：/under 上下文只认本机特殊源历史，
    // 忽略服务端普通历史的后台推送（避免切到 /under 时普通词闪现）
    if (eventType === 'searchHistoryUpdated' && isSpecialSourceContext()) {
      callback(getSpecialSearchHistoryLocal() as T);
      return;
    }
    callback(event.detail);
  };

  window.addEventListener(eventType, handleUpdate as EventListener);

  return () => {
    window.removeEventListener(eventType, handleUpdate as EventListener);
  };
}

/**
 * 预加载所有用户数据到缓存
 * 适合在应用启动时调用，提升后续访问速度
 */
export async function preloadUserData(): Promise<void> {
  if (STORAGE_TYPE === 'localstorage') return;

  // 检查是否已有有效缓存，避免重复请求
  const status = getCacheStatus();
  if (
    status.hasPlayRecords &&
    status.hasFavorites &&
    status.hasSearchHistory &&
    status.hasSkipConfigs
  ) {
    return;
  }

  // 后台静默预加载，不阻塞界面
  refreshAllCache().catch((err) => {
    console.warn('预加载用户数据失败:', err);
    triggerGlobalError('预加载用户数据失败');
  });
}

// ---------------- 跳过片头片尾配置相关 API ----------------

/**
 * 获取跳过片头片尾配置。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
export async function getSkipConfig(
  source: string,
  id: string
): Promise<SkipConfig | null> {
  // 服务器端渲染阶段直接返回空
  if (typeof window === 'undefined') {
    return null;
  }

  const key = generateStorageKey(source, id);

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedSkipConfigs();

    if (cachedData) {
      // 返回缓存数据，同时后台异步更新
      fetchFromApi<Record<string, SkipConfig>>(`/api/skipconfigs`)
        .then((freshData) => {
          // 只有数据真正不同时才更新缓存
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cacheSkipConfigs(freshData);
            // 触发数据更新事件
            window.dispatchEvent(
              new CustomEvent('skipConfigsUpdated', {
                detail: freshData,
              })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步跳过片头片尾配置失败:', err);
        });

      return cachedData[key] || null;
    } else {
      // 缓存为空，直接从 API 获取并缓存
      try {
        const freshData = await fetchFromApi<Record<string, SkipConfig>>(
          `/api/skipconfigs`
        );
        cacheManager.cacheSkipConfigs(freshData);
        return freshData[key] || null;
      } catch (err) {
        console.error('获取跳过片头片尾配置失败:', err);
        triggerGlobalError('获取跳过片头片尾配置失败');
        return null;
      }
    }
  }

  // localStorage 模式
  try {
    const raw = localStorage.getItem('moontv_skip_configs');
    if (!raw) return null;
    const configs = JSON.parse(raw) as Record<string, SkipConfig>;
    return configs[key] || null;
  } catch (err) {
    console.error('读取跳过片头片尾配置失败:', err);
    triggerGlobalError('读取跳过片头片尾配置失败');
    return null;
  }
}

/**
 * 保存跳过片头片尾配置。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function saveSkipConfig(
  source: string,
  id: string,
  config: SkipConfig
): Promise<void> {
  const key = generateStorageKey(source, id);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedConfigs = cacheManager.getCachedSkipConfigs() || {};
    cachedConfigs[key] = config;
    cacheManager.cacheSkipConfigs(cachedConfigs);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('skipConfigsUpdated', {
        detail: cachedConfigs,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth('/api/skipconfigs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ key, config }),
      });
    } catch (err) {
      console.error('保存跳过片头片尾配置失败:', err);
      triggerGlobalError('保存跳过片头片尾配置失败');
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端保存跳过片头片尾配置到 localStorage');
    return;
  }

  try {
    const raw = localStorage.getItem('moontv_skip_configs');
    const configs = raw ? (JSON.parse(raw) as Record<string, SkipConfig>) : {};
    configs[key] = config;
    localStorage.setItem('moontv_skip_configs', JSON.stringify(configs));
    window.dispatchEvent(
      new CustomEvent('skipConfigsUpdated', {
        detail: configs,
      })
    );
  } catch (err) {
    console.error('保存跳过片头片尾配置失败:', err);
    triggerGlobalError('保存跳过片头片尾配置失败');
    throw err;
  }
}

/**
 * 获取所有跳过片头片尾配置。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
export async function getAllSkipConfigs(): Promise<Record<string, SkipConfig>> {
  // 服务器端渲染阶段直接返回空
  if (typeof window === 'undefined') {
    return {};
  }

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedSkipConfigs();

    if (cachedData) {
      // 返回缓存数据，同时后台异步更新
      fetchFromApi<Record<string, SkipConfig>>(`/api/skipconfigs`)
        .then((freshData) => {
          // 只有数据真正不同时才更新缓存
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cacheSkipConfigs(freshData);
            // 触发数据更新事件
            window.dispatchEvent(
              new CustomEvent('skipConfigsUpdated', {
                detail: freshData,
              })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步跳过片头片尾配置失败:', err);
          triggerGlobalError('后台同步跳过片头片尾配置失败');
        });

      return cachedData;
    } else {
      // 缓存为空，直接从 API 获取并缓存
      try {
        const freshData = await fetchFromApi<Record<string, SkipConfig>>(
          `/api/skipconfigs`
        );
        cacheManager.cacheSkipConfigs(freshData);
        return freshData;
      } catch (err) {
        console.error('获取跳过片头片尾配置失败:', err);
        triggerGlobalError('获取跳过片头片尾配置失败');
        return {};
      }
    }
  }

  // localStorage 模式
  try {
    const raw = localStorage.getItem('moontv_skip_configs');
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SkipConfig>;
  } catch (err) {
    console.error('读取跳过片头片尾配置失败:', err);
    triggerGlobalError('读取跳过片头片尾配置失败');
    return {};
  }
}

/**
 * 删除跳过片头片尾配置。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function deleteSkipConfig(
  source: string,
  id: string
): Promise<void> {
  const key = generateStorageKey(source, id);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedConfigs = cacheManager.getCachedSkipConfigs() || {};
    delete cachedConfigs[key];
    cacheManager.cacheSkipConfigs(cachedConfigs);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('skipConfigsUpdated', {
        detail: cachedConfigs,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(`/api/skipconfigs?key=${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.error('删除跳过片头片尾配置失败:', err);
      triggerGlobalError('删除跳过片头片尾配置失败');
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端删除跳过片头片尾配置到 localStorage');
    return;
  }

  try {
    const raw = localStorage.getItem('moontv_skip_configs');
    if (raw) {
      const configs = JSON.parse(raw) as Record<string, SkipConfig>;
      delete configs[key];
      localStorage.setItem('moontv_skip_configs', JSON.stringify(configs));
      window.dispatchEvent(
        new CustomEvent('skipConfigsUpdated', {
          detail: configs,
        })
      );
    }
  } catch (err) {
    console.error('删除跳过片头片尾配置失败:', err);
    triggerGlobalError('删除跳过片头片尾配置失败');
    throw err;
  }
}

// ---------------- 弹幕过滤配置相关 API ----------------

/**
 * 获取弹幕过滤配置。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
export async function getDanmakuFilterConfig(): Promise<DanmakuFilterConfig | null> {
  // 服务器端渲染阶段直接返回空
  if (typeof window === 'undefined') {
    return null;
  }

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedDanmakuFilterConfig();

    if (cachedData) {
      // 返回缓存数据，同时后台异步更新
      fetchFromApi<DanmakuFilterConfig>(`/api/danmaku-filter`)
        .then((freshData) => {
          // 只有数据真正不同时才更新缓存
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cacheDanmakuFilterConfig(freshData);
            // 触发数据更新事件
            window.dispatchEvent(
              new CustomEvent('danmakuFilterConfigUpdated', {
                detail: freshData,
              })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步弹幕过滤配置失败:', err);
        });

      return cachedData;
    } else {
      // 缓存为空，直接从 API 获取并缓存
      try {
        const freshData = await fetchFromApi<DanmakuFilterConfig>(
          `/api/danmaku-filter`
        );
        cacheManager.cacheDanmakuFilterConfig(freshData);
        return freshData;
      } catch (err) {
        console.error('获取弹幕过滤配置失败:', err);
        return null;
      }
    }
  }

  // localStorage 模式
  try {
    const raw = localStorage.getItem('moontv_danmaku_filter_config');
    if (!raw) return null;
    return JSON.parse(raw) as DanmakuFilterConfig;
  } catch (err) {
    console.error('读取弹幕过滤配置失败:', err);
    triggerGlobalError('读取弹幕过滤配置失败');
    return null;
  }
}

/**
 * 保存弹幕过滤配置。
 * 存進帳號後才換掉本機那份；存失敗會丟錯，下次讀到的還是原本的規則。
 */
export async function saveDanmakuFilterConfig(
  config: DanmakuFilterConfig
): Promise<void> {
  // 数据库存储模式（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    try {
      await fetchWithAuth('/api/danmaku-filter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(config),
      });
    } catch (err) {
      console.error('保存弹幕过滤配置失败:', err);
      triggerGlobalError('保存弹幕过滤配置失败');
      throw err;
    }
    cacheManager.cacheDanmakuFilterConfig(config);
    window.dispatchEvent(
      new CustomEvent('danmakuFilterConfigUpdated', {
        detail: config,
      })
    );
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端保存弹幕过滤配置到 localStorage');
    return;
  }

  try {
    localStorage.setItem(
      'moontv_danmaku_filter_config',
      JSON.stringify(config)
    );
    window.dispatchEvent(
      new CustomEvent('danmakuFilterConfigUpdated', {
        detail: config,
      })
    );
  } catch (err) {
    console.error('保存弹幕过滤配置失败:', err);
    triggerGlobalError('保存弹幕过滤配置失败');
    throw err;
  }
}

// ---------------- 音乐播放记录相关 API ----------------

/**
 * 获取全部音乐播放记录。
 * 数据库存储模式下使用混合缓存策略：优先返回缓存数据，后台异步同步最新数据。
 */
export async function getAllMusicPlayRecords(): Promise<
  Record<string, MusicPlayRecord>
> {
  // 服务器端渲染阶段直接返回空
  if (typeof window === 'undefined') {
    return {};
  }

  // 数据库存储模式：使用混合缓存策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 优先从缓存获取数据
    const cachedData = cacheManager.getCachedMusicPlayRecords();

    if (cachedData) {
      // 返回缓存数据，同时后台异步更新
      fetchFromApi<Record<string, MusicPlayRecord>>(`/api/music/playrecords`)
        .then((freshData) => {
          // 只有数据真正不同时才更新缓存
          if (JSON.stringify(cachedData) !== JSON.stringify(freshData)) {
            cacheManager.cacheMusicPlayRecords(freshData);
            // 触发数据更新事件
            window.dispatchEvent(
              new CustomEvent('musicPlayRecordsUpdated', {
                detail: freshData,
              })
            );
          }
        })
        .catch((err) => {
          console.warn('后台同步音乐播放记录失败:', err);
          triggerGlobalError('后台同步音乐播放记录失败');
        });

      return cachedData;
    } else {
      // 缓存为空，直接从 API 获取并缓存
      try {
        const freshData = await fetchFromApi<Record<string, MusicPlayRecord>>(
          `/api/music/playrecords`
        );
        cacheManager.cacheMusicPlayRecords(freshData);
        return freshData;
      } catch (err) {
        console.error('获取音乐播放记录失败:', err);
        triggerGlobalError('获取音乐播放记录失败');
        return {};
      }
    }
  }

  // localstorage 模式
  try {
    const raw = localStorage.getItem(MUSIC_PLAY_RECORDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MusicPlayRecord>;
  } catch (err) {
    console.error('读取音乐播放记录失败:', err);
    triggerGlobalError('读取音乐播放记录失败');
    return {};
  }
}

/**
 * 保存音乐播放记录。
 * 数据库存储模式下使用乐观更新：先更新缓存（立即生效），再异步同步到数据库。
 */
export async function saveMusicPlayRecord(
  platform: string,
  id: string,
  record: MusicPlayRecord
): Promise<void> {
  const key = generateStorageKey(platform, id);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedRecords = cacheManager.getCachedMusicPlayRecords() || {};
    cachedRecords[key] = record;
    cacheManager.cacheMusicPlayRecords(cachedRecords);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('musicPlayRecordsUpdated', {
        detail: cachedRecords,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth('/api/music/playrecords', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ key, record }),
      });
    } catch (err) {
      console.error('保存音乐播放记录失败:', err);
      triggerGlobalError('保存音乐播放记录失败');
      throw err;
    }
    return;
  }

  // localstorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端保存音乐播放记录到 localStorage');
    return;
  }

  try {
    const allRecords = await getAllMusicPlayRecords();
    allRecords[key] = record;
    localStorage.setItem(MUSIC_PLAY_RECORDS_KEY, JSON.stringify(allRecords));
    window.dispatchEvent(
      new CustomEvent('musicPlayRecordsUpdated', {
        detail: allRecords,
      })
    );
  } catch (err) {
    console.error('保存音乐播放记录失败:', err);
    triggerGlobalError('保存音乐播放记录失败');
    throw err;
  }
}

/**
 * 删除音乐播放记录。
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function deleteMusicPlayRecord(
  platform: string,
  id: string
): Promise<void> {
  const key = generateStorageKey(platform, id);

  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    const cachedRecords = cacheManager.getCachedMusicPlayRecords() || {};
    delete cachedRecords[key];
    cacheManager.cacheMusicPlayRecords(cachedRecords);

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('musicPlayRecordsUpdated', {
        detail: cachedRecords,
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(
        `/api/music/playrecords?key=${encodeURIComponent(key)}`,
        {
          method: 'DELETE',
        }
      );
    } catch (err) {
      console.error('删除音乐播放记录失败:', err);
      triggerGlobalError('删除音乐播放记录失败');
      throw err;
    }
    return;
  }

  // localstorage 模式
  if (typeof window === 'undefined') {
    console.warn('无法在服务端删除音乐播放记录到 localStorage');
    return;
  }

  try {
    const allRecords = await getAllMusicPlayRecords();
    delete allRecords[key];
    localStorage.setItem(MUSIC_PLAY_RECORDS_KEY, JSON.stringify(allRecords));
    window.dispatchEvent(
      new CustomEvent('musicPlayRecordsUpdated', {
        detail: allRecords,
      })
    );
  } catch (err) {
    console.error('删除音乐播放记录失败:', err);
    triggerGlobalError('删除音乐播放记录失败');
    throw err;
  }
}

/**
 * 清空全部音乐播放记录
 * 数据库存储模式下使用乐观更新：先更新缓存，再异步同步到数据库。
 */
export async function clearAllMusicPlayRecords(): Promise<void> {
  // 数据库存储模式：乐观更新策略（包括 redis 和 upstash）
  if (STORAGE_TYPE !== 'localstorage') {
    // 立即更新缓存
    cacheManager.cacheMusicPlayRecords({});

    // 触发立即更新事件
    window.dispatchEvent(
      new CustomEvent('musicPlayRecordsUpdated', {
        detail: {},
      })
    );

    // 异步同步到数据库
    try {
      await fetchWithAuth(`/api/music/playrecords`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('清空音乐播放记录失败:', err);
      triggerGlobalError('清空音乐播放记录失败');
      throw err;
    }
    return;
  }

  // localStorage 模式
  if (typeof window === 'undefined') return;
  localStorage.removeItem(MUSIC_PLAY_RECORDS_KEY);
  window.dispatchEvent(
    new CustomEvent('musicPlayRecordsUpdated', {
      detail: {},
    })
  );
}

// ---------------- 集数过滤配置相关 API ----------------

/**
 * 获取集数过滤配置（纯 localStorage 存储）
 */
export async function getEpisodeFilterConfig(): Promise<EpisodeFilterConfig | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const raw = localStorage.getItem('moontv_episode_filter_config');
    if (!raw) return null;
    // 規則要對得到繁體和簡體的標題，先把轉換表載好，拿到規則的人才能直接比對
    await loadTraditionalToSimplifiedConverter();
    return normalizeEpisodeFilterConfig(JSON.parse(raw) as EpisodeFilterConfig);
  } catch (err) {
    console.error('读取集数过滤配置失败:', err);
    return null;
  }
}

/**
 * 保存集数过滤配置（纯 localStorage 存储）
 */
export async function saveEpisodeFilterConfig(
  config: EpisodeFilterConfig
): Promise<void> {
  if (typeof window === 'undefined') {
    console.warn('无法在服务端保存集数过滤配置');
    return;
  }

  try {
    const normalizedConfig = normalizeEpisodeFilterConfig(config);
    localStorage.setItem(
      'moontv_episode_filter_config',
      JSON.stringify(normalizedConfig)
    );
    window.dispatchEvent(
      new CustomEvent('episodeFilterConfigUpdated', {
        detail: normalizedConfig,
      })
    );
  } catch (err) {
    console.error('保存集数过滤配置失败:', err);
    throw err;
  }
}
