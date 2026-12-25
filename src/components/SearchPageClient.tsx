/* eslint-disable react-hooks/exhaustive-deps, @typescript-eslint/no-explicit-any,@typescript-eslint/no-non-null-assertion */
'use client';

import clsx from 'clsx';
import {
  CloudOff,
  HardDrive,
  Heart,
  ListVideo,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import React, {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/film.css';

import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import {
  addSearchHistory,
  getSearchHistory,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { playHref, recordProgress, recordTarget } from '@/lib/play-link';
import { titleMatchesSearchOrAlias } from '@/lib/search-title-match';
import {
  appendSpecialSourceParam,
  isSpecialSourceContext,
  SPECIAL_SOURCE_PATH,
} from '@/lib/special-source.client';
import { SearchResult } from '@/lib/types';
import { usePlayRecords } from '@/hooks/useMine';

import AcgSearch from '@/components/AcgSearch';
import DetailPanel from '@/components/DetailPanel';
import PageLayout, { Zone } from '@/components/PageLayout';
import PansouSearch from '@/components/PansouSearch';
import {
  isPrivateSource,
  matchesFilter,
  NO_FILTER,
  partlyMatches,
} from '@/components/search/filter';
import {
  OtherSearch,
  RecentSearches,
  SpecialSearches,
  WeekHot,
} from '@/components/search/Idle';
import {
  AskStep,
  FoundBar,
  Hit,
  HitSkel,
  NotFound,
  Step,
  ToTop,
  Who,
} from '@/components/search/Results';
import SearchResultFilter, {
  type ResultView,
  FilterBar,
  PickedFilters,
} from '@/components/SearchResultFilter';
import SearchSuggestions from '@/components/SearchSuggestions';
import {
  Btn,
  Empty,
  Fold,
  Li,
  List,
  Note,
  Rail,
  Resume,
  SearchBox,
  Sec,
  Skel,
  Sw,
  Tabs,
} from '@/components/ui';
import VideoCard, { VideoCardHandle } from '@/components/VideoCard';
import VirtualScrollableGrid from '@/components/VirtualScrollableGrid';

type SearchTab = 'video' | 'pansou' | 'acg';
type VideoSearchMode = 'title' | 'person';

type SearchCachePayload = {
  status: 'complete' | 'partial';
  results: SearchResult[];
  query: string;
  updatedAt: number;
  searchMode?: VideoSearchMode;
  // 三地片名搜索的别名集合（可选，旧缓存无此字段）
  aliases?: string[];
  // 找了幾個來源、哪幾個沒回應
  total?: number;
  failed?: string[];
};

/** 清單的一列點開後，給詳情面板用的資料 */
type HitDetail = Pick<
  React.ComponentProps<typeof DetailPanel>,
  | 'title'
  | 'poster'
  | 'doubanId'
  | 'type'
  | 'year'
  | 'cmsData'
  | 'source'
  | 'sourceId'
> & { url: string };

/** 這一頁離開時記在瀏覽紀錄裡的東西，返回時還原 */
interface KeptPage {
  y: number;
  filter: typeof NO_FILTER;
  loose: boolean;
}

export function SearchPageClient({ searchBase = '/search' }: { searchBase?: string }) {
  // 特殊源入口（/under）只提供影视搜索，不挂网盘/磁力 tab
  const isSpecialEntry = searchBase === SPECIAL_SOURCE_PATH;
  // 搜索历史
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  // 返回顶部按钮显示状态
  const [showBackToTop, setShowBackToTop] = useState(false);
  // 用户权限
  const [netdiskSearchEnabled, setNetdiskSearchEnabled] = useState(false);
  const [magnetSearchEnabled, setMagnetSearchEnabled] = useState(false);
  // 源站寻片开关（/under 需要它的特殊源版本入口）
  const [sourceSearchEnabled, setSourceSearchEnabled] = useState(false);
  const [privateLibrarySearchEnabled, setPrivateLibrarySearchEnabled] =
    useState(false);
  // 權限和這台裝置的設定都讀好了，可以開始找
  const [ready, setReady] = useState(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const submittedSearchQuery = searchParams.get('q')?.trim() || '';
  const searchMode: VideoSearchMode =
    searchParams.get('mode') === 'person' ? 'person' : 'title';
  const typeParam = searchParams.get('type');
  // 站上沒開的分頁、只能找影片的 /under，都當成找影片
  let activeTab: SearchTab = 'video';
  if (!isSpecialEntry && typeParam === 'pansou' && netdiskSearchEnabled) {
    activeTab = 'pansou';
  } else if (!isSpecialEntry && typeParam === 'acg' && magnetSearchEnabled) {
    activeTab = 'acg';
  }
  const currentQueryRef = useRef<string>('');
  const searchActionIdRef = useRef(0);
  const pendingSearchActionRef = useRef<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const focusInput = () =>
    searchBoxRef.current?.querySelector('input')?.focus();
  // 按了搜尋、網址還沒換好
  const [submitting, setSubmitting] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  // 三地片名搜索：后端解析出的别名集合（精确搜索过滤时一并匹配）
  const [searchAliases, setSearchAliases] = useState<string[]>([]);
  const searchAliasesRef = useRef<string[]>([]);
  const applySearchAliases = (aliases: string[]) => {
    searchAliasesRef.current = aliases;
    setSearchAliases(aliases);
  };
  const [showSuggestions, setShowSuggestions] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const [totalSources, setTotalSources] = useState(0);
  const [completedSources, setCompletedSources] = useState(0);
  const pendingResultsRef = useRef<SearchResult[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const [failedSources, setFailedSources] = useState<string[]>([]);
  // 搜尋的服務連不上，和「沒找到」是兩回事
  const [searchFailed, setSearchFailed] = useState(false);
  // 繁簡轉換沒有載入，用原本打的字找
  const [convertFailed, setConvertFailed] = useState(false);
  // 聚合卡片 refs 与聚合统计缓存
  const groupRefs = useRef<Map<string, React.RefObject<VideoCardHandle>>>(
    new Map()
  );
  const groupStatsRef = useRef<
    Map<
      string,
      { douban_id?: number; episodes?: number; source_names: string[] }
    >
  >(new Map());
  // 每加一次就不用快取、重新找一次
  const [refreshId, setRefreshId] = useState(0);
  const refreshedRef = useRef(0);
  const refresh = () => setRefreshId((id) => id + 1);
  // 用的是先前找好的結果時，那次是什麼時候找的
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  // 精确搜索开关
  const [exactSearch, setExactSearch] = useState(true);
  const [privateLibraryOnly, setPrivateLibraryOnly] = useState(false);
  const showResults = Boolean(submittedSearchQuery) || submitting;
  // 已經找完的是哪一次；和現在要找的不是同一次，就是還在找
  const searchKey = [
    submittedSearchQuery,
    searchMode,
    privateLibraryOnly,
    refreshId,
  ].join('|');
  const [settledKey, setSettledKey] = useState('');
  const isLoading =
    submitting ||
    (activeTab === 'video' &&
      Boolean(submittedSearchQuery) &&
      settledKey !== searchKey);

  // 生成缓存键
  const getCacheKey = (query: string) => {
    const suffixParts = [
      isSpecialSourceContext() ? 'special' : '',
      privateLibraryOnly ? 'private' : '',
    ].filter(Boolean);
    const suffix = suffixParts.length > 0 ? `_${suffixParts.join('_')}` : '';
    return `search_cache_${query.trim()}${suffix}`;
  };

  // 从 sessionStorage 获取完整缓存的搜索结果（partial 只给播放页快速启动使用）
  const getCachedResults = (query: string): SearchCachePayload | null => {
    if (typeof window === 'undefined') return null;
    try {
      const cacheKey = getCacheKey(query);
      const cached = sessionStorage.getItem(cacheKey);
      if (!cached) return null;

      const parsed = JSON.parse(cached) as SearchCachePayload;
      if (
        parsed?.status === 'complete' &&
        parsed.searchMode === searchMode &&
        parsed.results?.length > 0
      ) {
        return parsed;
      }
    } catch (error) {
      console.error('Failed to get cached results:', error);
    }
    return null;
  };

  // 保存搜索结果到 sessionStorage
  const setCachedResults = (
    query: string,
    results: SearchResult[],
    status: SearchCachePayload['status'] = 'complete',
    sources?: Pick<SearchCachePayload, 'total' | 'failed'>
  ) => {
    if (typeof window === 'undefined') return;
    try {
      const cacheKey = getCacheKey(query);
      const payload: SearchCachePayload = {
        status,
        results,
        query: query.trim(),
        updatedAt: Date.now(),
        searchMode,
        aliases: searchAliasesRef.current,
        ...sources,
      };
      sessionStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch (error) {
      console.error('Failed to cache results:', error);
    }
  };

  const savePartialCacheForPlayback = () => {
    const query = currentQueryRef.current.trim();
    if (!query || !eventSourceRef.current || !isLoading) return;

    const snapshot = searchResults.concat(pendingResultsRef.current);
    if (snapshot.length > 20) {
      setCachedResults(query, snapshot, 'partial');
    }
  };

  // 清除指定查询的缓存
  const clearCachedResults = (query: string) => {
    if (typeof window === 'undefined') return;
    try {
      const cacheKey = getCacheKey(query);
      sessionStorage.removeItem(cacheKey);
    } catch (error) {
      console.error('Failed to clear cached results:', error);
    }
  };

  const buildSearchUrl = (
    query: string,
    type: SearchTab = activeTab,
    mode: VideoSearchMode = searchMode
  ) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    params.set('type', type);
    if (type === 'video') params.set('mode', mode);
    return `${searchBase}?${params.toString()}`;
  };

  const getAliasParam = () => {
    // 只搜私人影库时 alias 只会打公开豆瓣/TMDB，不会用于 Emby/OpenList
    if (privateLibraryOnly) return '';
    const shouldResolveAliases =
      searchMode === 'person' ||
      localStorage.getItem('crossRegionTitleSearch') !== 'false';

    return shouldResolveAliases
      ? `&alias=1&aliasMode=${searchMode === 'person' ? 'person' : 'title'}`
      : '';
  };

  const convertSearchText = async (text: string) => {
    if (
      typeof window === 'undefined' ||
      localStorage.getItem('searchTraditionalToSimplified') !== 'true'
    ) {
      return text;
    }

    try {
      const converter = await loadTraditionalToSimplifiedConverter();
      if (converter) {
        setConvertFailed(false);
        return converter(text);
      }
    } catch (error) {
      console.error('繁体转简体转换失败:', error);
    }

    setConvertFailed(true);
    return text;
  };

  const getGroupRef = (key: string) => {
    let ref = groupRefs.current.get(key);
    if (!ref) {
      ref = React.createRef<VideoCardHandle>();
      groupRefs.current.set(key, ref);
    }
    return ref;
  };

  /**
   * 搜索结果里的集数。
   *
   * 懒详情源（tvbox 桥接等）搜索阶段 episodes 一定是空的，只能退回备注里
   * 解析出来的 vod_total，否则聚合卡上永远显示 0 集。
   */
  const getEpisodeCount = (item: SearchResult) => {
    const length = item.episodes?.length || 0;
    return length > 0 ? length : item.vod_total || 0;
  };

  const computeGroupStats = (group: SearchResult[]) => {
    const episodes = (() => {
      const countMap = new Map<number, number>();
      group.forEach((g) => {
        const len = getEpisodeCount(g);
        if (len > 0) countMap.set(len, (countMap.get(len) || 0) + 1);
      });
      let max = 0;
      let res = 0;
      countMap.forEach((v, k) => {
        if (v > max) {
          max = v;
          res = k;
        }
      });
      return res;
    })();
    const source_names = Array.from(
      new Set(group.map((g) => g.source_name).filter(Boolean))
    ) as string[];

    const douban_id = (() => {
      const countMap = new Map<number, number>();
      group.forEach((g) => {
        if (g.douban_id && g.douban_id > 0) {
          countMap.set(g.douban_id, (countMap.get(g.douban_id) || 0) + 1);
        }
      });
      let max = 0;
      let res: number | undefined;
      countMap.forEach((v, k) => {
        if (v > max) {
          max = v;
          res = k;
        }
      });
      return res;
    })();

    return { episodes, source_names, douban_id };
  };
  const [filter, setFilter] = useState(NO_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  // 沒有完全符合的時候，把片名只對到一部分的也列出來
  const [loose, setLoose] = useState(false);
  // 同一部片合成一張；清單還是海報
  const [merge, setMerge] = useState(true);
  const [asList, setAsList] = useState(true);
  const [selectedListDetail, setSelectedListDetail] =
    useState<HitDetail | null>(null);

  // 在“无排序”场景用于每个源批次的预排序：完全匹配标题优先，其次年份倒序，未知年份最后
  const sortBatchForNoOrder = (items: SearchResult[]) => {
    const q = currentQueryRef.current.trim();
    return items.slice().sort((a, b) => {
      const aExact = (a.title || '').trim() === q;
      const bExact = (b.title || '').trim() === q;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;

      const aNum = Number.parseInt(a.year as any, 10);
      const bNum = Number.parseInt(b.year as any, 10);
      const aValid = !Number.isNaN(aNum);
      const bValid = !Number.isNaN(bNum);
      if (aValid && !bValid) return -1;
      if (!aValid && bValid) return 1;
      if (aValid && bValid) return bNum - aNum; // 年份倒序
      return 0;
    });
  };

  // 简化的年份排序：unknown/空值始终在最后
  const compareYear = (
    aYear: string,
    bYear: string,
    order: 'none' | 'asc' | 'desc'
  ) => {
    // 如果是无排序状态，返回0（保持原顺序）
    if (order === 'none') return 0;

    // 处理空值和unknown
    const aIsEmpty = !aYear || aYear === 'unknown';
    const bIsEmpty = !bYear || bYear === 'unknown';

    if (aIsEmpty && bIsEmpty) return 0;
    if (aIsEmpty) return 1; // a 在后
    if (bIsEmpty) return -1; // b 在后

    // 都是有效年份，按数字比较
    const aNum = parseInt(aYear, 10);
    const bNum = parseInt(bYear, 10);

    return order === 'asc' ? aNum - bNum : bNum - aNum;
  };

  // 规范化标题用于聚合（去除特殊符号、括号、空格和全角空格）
  const normalizeTitle = (title: string) => {
    return (
      title
        .replace(/[\s\u3000]/g, '') // 去除空格和全角空格
        .replace(/[()（）[\]【】{}「」『』<>《》]/g, '') // 去除各种括号
        .replace(/[^\w\u4e00-\u9fa5]/g, '') || // 去除特殊符号，保留字母、数字、下划线和中文
      title // 整個是假名或諺文的片名會被清光，用原文才不會全部併成一張
    );
  };

  // 辅助函数：获取视频类型
  const getType = (item: SearchResult): 'movie' | 'tv' => {
    // 1. Emby 和 OpenList 源：使用 type_name（基于 TMDB，最可靠）
    if (
      item.source === 'emby' ||
      item.source?.startsWith('emby_') ||
      item.source === 'openlist'
    ) {
      return item.type_name === '电影' ? 'movie' : 'tv';
    }

    // 2. API 采集源：综合判断
    const typeName = item.type_name?.toLowerCase() || '';

    // 2.1 明确包含"电影"或"movie"或"片"的，判断为电影
    if (
      typeName.includes('电影') ||
      typeName.includes('movie') ||
      (typeName.endsWith('片') && !typeName.includes('动漫'))
    ) {
      return 'movie';
    }

    // 2.2 包含"剧"、"动漫"、"综艺"等关键词的，判断为剧集
    if (
      typeName.includes('剧') ||
      typeName.includes('动漫') ||
      typeName.includes('综艺') ||
      typeName.includes('anime')
    ) {
      return 'tv';
    }

    // 2.3 检查 episodes_titles：如果包含"第X集"，判断为剧集
    if (item.episodes_titles && item.episodes_titles.length > 0) {
      const firstTitle = item.episodes_titles[0] || '';
      if (/第\d+集|第\d+话|EP?\d+/i.test(firstTitle)) {
        return 'tv';
      }
    }

    // 2.4 兜底：使用集数（最不可靠；懒详情源用备注里解析出的集数）
    return getEpisodeCount(item) === 1 ? 'movie' : 'tv';
  };

  // 辅助函数：检查标题是否包含搜索词（用于精确搜索）
  const titleContainsQuery = (title: string, query: string): boolean => {
    return titleMatchesSearchOrAlias(title, query, searchAliases, exactSearch);
  };

  // 聚合：按标题和年份分组
  const groupResults = (items: SearchResult[]) => {
    //===== 阶段1：按 normalizedTitle-type 初步分组 =====
    const preliminaryMap = new Map<string, SearchResult[]>();

    items.forEach((item) => {
      const normalizedTitle = normalizeTitle(item.title);
      const type = getType(item);
      const preliminaryKey = `${normalizedTitle}-${type}`;

      const arr = preliminaryMap.get(preliminaryKey) || [];
      arr.push(item);
      preliminaryMap.set(preliminaryKey, arr);
    });

    //===== 阶段2：智能年份推断和最终分组 =====
    const finalMap = new Map<string, SearchResult[]>();
    const keyOrder: string[] = [];

    preliminaryMap.forEach((group, preliminaryKey) => {
      // 分离有年份和无年份的结果
      const withYear = new Map<string, SearchResult[]>();
      const withoutYear: SearchResult[] = [];

      group.forEach((item) => {
        const year = item.year;

        // 判断是否为有效年份：必须是4位数字，且不能是空字符串或'unknown'
        if (
          year &&
          year.trim() !== '' &&
          year !== 'unknown' &&
          /^\d{4}$/.test(year)
        ) {
          // 有有效年份
          const arr = withYear.get(year) || [];
          arr.push(item);
          withYear.set(year, arr);
        } else {
          // 无年份（包括空字符串、'unknown'、null、undefined等）
          withoutYear.push(item);
        }
      });

      // 如果有有效年份组
      if (withYear.size > 0) {
        // 将无年份的结果复制到每个有年份的组中
        withYear.forEach((yearGroup, year) => {
          const finalKey = `${preliminaryKey}-${year}`;
          // 合并：有年份的 + 无年份的（复制）
          const mergedGroup = [...yearGroup, ...withoutYear];
          finalMap.set(finalKey, mergedGroup);
          keyOrder.push(finalKey);
        });
      } else if (withoutYear.length > 0) {
        // 如果完全没有年份信息，单独成组
        const finalKey = `${preliminaryKey}-unknown`;
        finalMap.set(finalKey, withoutYear);
        keyOrder.push(finalKey);
      }
    });

    // 按出现顺序返回聚合结果
    return keyOrder.map(
      (key) => [key, finalMap.get(key)!] as [string, SearchResult[]]
    );
  };

  // 合成一張時一組是同一部片；不合成時一筆自己一組
  const groups = useMemo(() => {
    const items = searchResults.filter(({ title }) =>
      exactSearch && loose
        ? partlyMatches(title, [submittedSearchQuery, ...searchAliases])
        : titleContainsQuery(title, submittedSearchQuery)
    );
    return merge
      ? groupResults(items)
      : items.map((item): [string, SearchResult[]] => [
          `${item.source}-${item.id}`,
          [item],
        ]);
  }, [
    searchResults,
    submittedSearchQuery,
    exactSearch,
    loose,
    merge,
    searchAliases,
  ]);
  const groupItems = useMemo(() => groups.map(([, group]) => group), [groups]);
  // 一部都沒有時，看看有幾部片名只對到一部分
  const partialCount = useMemo(() => {
    if (groups.length) return 0;
    const items = searchResults.filter(({ title }) =>
      partlyMatches(title, [submittedSearchQuery, ...searchAliases])
    );
    return merge ? groupResults(items).length : items.length;
  }, [groups, searchResults, merge]);

  // 当聚合结果变化时，如果某个聚合已存在，则调用其卡片 ref 的 set 方法增量更新
  useEffect(() => {
    groups.forEach(([mapKey, group]) => {
      const stats = computeGroupStats(group);
      const prev = groupStatsRef.current.get(mapKey);
      if (!prev) {
        // 第一次出现，记录初始值，不调用 ref（由初始 props 渲染）
        groupStatsRef.current.set(mapKey, stats);
        return;
      }
      // 对比变化并调用对应的 set 方法
      const ref = groupRefs.current.get(mapKey);
      if (ref && ref.current) {
        if (prev.episodes !== stats.episodes) {
          ref.current.setEpisodes(stats.episodes);
        }
        const prevNames = (prev.source_names || []).join('|');
        const nextNames = (stats.source_names || []).join('|');
        if (prevNames !== nextNames) {
          ref.current.setSourceNames(stats.source_names);
        }
        if (prev.douban_id !== stats.douban_id) {
          ref.current.setDoubanId(stats.douban_id);
        }
        groupStatsRef.current.set(mapKey, stats);
      }
    });
  }, [groups]);

  // 应用筛选与排序
  const shownGroups = useMemo(() => {
    const { yearOrder } = filter;
    const filtered = groups.filter(([, group]) => matchesFilter(group, filter));

    // 如果是无排序状态，保持按关键字+年份+类型出现的原始顺序
    if (yearOrder === 'none') {
      return filtered;
    }

    // 简化排序：1. 年份排序，2. 年份相同时精确匹配在前，3. 标题排序
    return filtered.sort((a, b) => {
      // 首先按年份排序
      const aYear = a[1][0].year;
      const bYear = b[1][0].year;
      const yearComp = compareYear(aYear, bYear, yearOrder);
      if (yearComp !== 0) return yearComp;

      // 年份相同时，精确匹配在前
      const aExactMatch = a[1][0].title === submittedSearchQuery;
      const bExactMatch = b[1][0].title === submittedSearchQuery;
      if (aExactMatch && !bExactMatch) return -1;
      if (!aExactMatch && bExactMatch) return 1;

      // 最后按标题排序，正序时字母序，倒序时反字母序
      const aTitle = a[1][0].title;
      const bTitle = b[1][0].title;
      return yearOrder === 'asc'
        ? aTitle.localeCompare(bTitle)
        : bTitle.localeCompare(aTitle);
    });
  }, [groups, filter, submittedSearchQuery]);

  const view: ResultView = {
    ...filter,
    merge,
    list: asList,
    privateOnly: privateLibraryOnly,
  };
  const applyView = ({
    merge: nextMerge,
    list,
    privateOnly,
    ...next
  }: ResultView) => {
    setFilter(next);
    setMerge(nextMerge);
    setAsList(list);
    setPrivateLibraryOnly(privateOnly);
    // 有改才記，沒動過的人以後跟著預設值走
    if (list !== asList) {
      localStorage.setItem('searchResultDisplayMode', list ? 'list' : 'card');
    }
    if (privateOnly !== privateLibraryOnly) {
      localStorage.setItem('searchPrivateLibraryOnly', String(privateOnly));
    }
  };

  useEffect(() => {
    // 获取用户权限
    const runtimeConfig = (window as any).RUNTIME_CONFIG || {};
    setNetdiskSearchEnabled(!!runtimeConfig.NETDISK_SEARCH_ENABLED);
    setMagnetSearchEnabled(!!runtimeConfig.MAGNET_SEARCH_ENABLED);
    // 与首页口径一致：未显式关闭即为启用
    setSourceSearchEnabled(runtimeConfig.ENABLE_SOURCE_SEARCH !== false);
    const hasPrivateLibrary = !!runtimeConfig.PRIVATE_LIBRARY_ENABLED;
    setPrivateLibrarySearchEnabled(hasPrivateLibrary);
    // 初始加载搜索历史
    getSearchHistory().then(setSearchHistory);

    // 读取精确搜索设置
    const savedExactSearch = localStorage.getItem('exactSearch');
    if (savedExactSearch !== null) {
      setExactSearch(savedExactSearch === 'true');
    }
    setMerge(localStorage.getItem('defaultAggregateSearch') !== 'false');
    setAsList(localStorage.getItem('searchResultDisplayMode') !== 'card');

    // 沒有私人影庫權限時不讀，免得留在這台的舊設定繼續過濾；
    // /under 特殊源入口只搜影视源，一律关掉「只搜私人影库」
    if (hasPrivateLibrary && !isSpecialEntry) {
      setPrivateLibraryOnly(
        localStorage.getItem('searchPrivateLibraryOnly') === 'true'
      );
    }
    setReady(true);

    // 监听搜索历史更新事件
    const unsubscribe = subscribeToDataUpdates(
      'searchHistoryUpdated',
      (newHistory: string[]) => {
        setSearchHistory(newHistory);
      }
    );

    // 监听 body 元素的滚动事件
    const handleScroll = () =>
      setShowBackToTop(document.body.scrollTop > 300);

    document.body.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      unsubscribe();
      document.body.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // 返回這一頁時要捲回的位置
  const scrollBackRef = useRef(0);
  useEffect(() => {
    if (!searchParams.get('q')) focusInput();

    // 返回這一頁：接回離開時選的條件和捲到的位置；新的搜尋就從頭開始
    const kept: KeptPage | undefined = window.history.state?.searchPage;
    setFilter(kept?.filter ?? NO_FILTER);
    setLoose(kept?.loose ?? false);
    scrollBackRef.current = kept?.y ?? 0;
  }, [searchParams]);

  // 結果出來、頁面夠高了才捲得回去
  useEffect(() => {
    if (isLoading || !scrollBackRef.current) return undefined;
    let frame = 0;
    let tries = 0;
    const scrollBack = () => {
      const { body } = document;
      const top = scrollBackRef.current;
      tries += 1;
      if (body.scrollHeight - body.clientHeight < top && tries < 60) {
        frame = window.requestAnimationFrame(scrollBack);
        return;
      }
      scrollBackRef.current = 0;
      body.scrollTop = top;
    };
    scrollBack();
    return () => window.cancelAnimationFrame(frame);
  }, [isLoading, activeTab, searchParams]);

  // 按了東西就先記下捲到哪、選了什麼條件，換頁後才回得來
  useEffect(() => {
    const keep = () => {
      const { state } = window.history;
      // 面板開著時，最上面那一筆是面板的，不是這一頁
      if (state?.uiLayer) return;
      window.history.replaceState(
        {
          ...state,
          searchPage: { y: document.body.scrollTop, filter, loose },
        },
        ''
      );
    };
    document.addEventListener('click', keep, true);
    return () => document.removeEventListener('click', keep, true);
  }, [filter, loose]);

  // 關掉還開著的串流連線，還沒放進畫面的結果交還給呼叫的人
  const stopStream = () => {
    const rest = pendingResultsRef.current;
    pendingResultsRef.current = [];
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    return rest;
  };

  useEffect(() => {
    if (!ready) return undefined;

    let cancelled = false;
    const runSearch = async () => {
      // 当搜索参数变化时更新搜索状态
      let query = searchParams.get('q') || '';

      if (query) {
        const originalQuery = query;
        query = await convertSearchText(query);
        if (cancelled) return;

        // 如果转换后的文本与原文本不同，更新 URL
        if (originalQuery !== query) {
          // 使用 replace 而不是 push，避免在历史记录中留下繁体版本
          router.replace(buildSearchUrl(query.trim()));
          return; // 等待 URL 更新后重新触发此 effect
        }
      }

      const trimmed = query.trim();
      // 本來就沒有搜尋字時，不要清掉正在打的字
      if (trimmed || currentQueryRef.current) setSearchQuery(query);
      currentQueryRef.current = trimmed;
      setShowSuggestions(false);

      const refreshing = refreshedRef.current !== refreshId;
      refreshedRef.current = refreshId;

      // 新的搜尋：關掉舊連線、清掉舊結果；有先前找好的就直接用
      stopStream();
      const searching = activeTab === 'video' && Boolean(trimmed);
      if (searching && refreshing) clearCachedResults(trimmed);
      const cached = searching ? getCachedResults(trimmed) : null;
      setSearchResults(cached?.results ?? []);
      applySearchAliases(cached?.aliases ?? []);
      setTotalSources(cached?.total ?? 0);
      setCompletedSources(cached?.total ?? 0);
      setFailedSources(cached?.failed ?? []);
      setCachedAt(cached?.updatedAt ?? null);
      setSearchFailed(false);
      setSettledKey(cached ? searchKey : '');

      // 保存到搜索历史 (事件监听会自动更新界面)
      if (trimmed) addSearchHistory(query);
      if (!searching || cached) return;

      // 每次搜索时重新读取设置，确保使用最新的配置
      const savedFluidSearch = localStorage.getItem('fluidSearch');
      const fluidSearch =
        savedFluidSearch !== null
          ? JSON.parse(savedFluidSearch)
          : (window as any).RUNTIME_CONFIG?.FLUID_SEARCH !== false;

      // 片名模式只做三地片名别名；人物模式才展开演员/导演作品，避免默认搜索过度发散。
      const aliasParam = getAliasParam();

      if (fluidSearch) {
        // 流式搜索：打开新的流式连接
        const failed: string[] = [];
        let total = 0;
        const searchUrl = `/api/search/ws?q=${encodeURIComponent(trimmed)}${aliasParam}${
          privateLibraryOnly ? '&privateOnly=1' : ''
        }`;
        const es = new EventSource(appendSpecialSourceParam(searchUrl));
        eventSourceRef.current = es;

        es.onmessage = (event) => {
          if (!event.data) return;
          try {
            const payload = JSON.parse(event.data);
            if (currentQueryRef.current !== trimmed) return;
            switch (payload.type) {
              case 'start':
                total = payload.totalSources || 0;
                setTotalSources(total);
                break;
              case 'aliases':
                // 三地片名搜索：记录别名，供精确搜索过滤匹配
                applySearchAliases(
                  Array.isArray(payload.aliases) ? payload.aliases : []
                );
                break;
              case 'source_result': {
                // partial 批次表示该源还有后续作品批次在搜，不计入完成数
                if (!payload.partial) {
                  setCompletedSources((prev) => prev + 1);
                }
                if (
                  Array.isArray(payload.results) &&
                  payload.results.length > 0
                ) {
                  // 缓冲新增结果，节流刷入，避免频繁重渲染导致闪烁
                  pendingResultsRef.current.push(
                    ...sortBatchForNoOrder(payload.results)
                  );
                  if (!flushTimerRef.current) {
                    flushTimerRef.current = window.setTimeout(() => {
                      const toAppend = pendingResultsRef.current;
                      pendingResultsRef.current = [];
                      startTransition(() => {
                        setSearchResults((prev) => prev.concat(toAppend));
                      });
                      flushTimerRef.current = null;
                    }, 80);
                  }
                }
                break;
              }
              case 'source_error':
                failed.push(payload.sourceName || payload.source);
                setCompletedSources((prev) => prev + 1);
                break;
              case 'complete': {
                // 完成前确保将缓冲写入
                const rest = stopStream();
                setCompletedSources(payload.completedSources || total);
                setFailedSources(failed);
                setSearchFailed(failed.length > 0 && failed.length >= total);
                // 和結果同一批更新，中間才不會閃過「沒找到」
                startTransition(() => {
                  setSearchResults((prev) => {
                    const results = prev.concat(rest);
                    // 缓存完整的搜索结果
                    setCachedResults(trimmed, results, 'complete', {
                      total,
                      failed,
                    });
                    return results;
                  });
                  setSettledKey(searchKey);
                });
                break;
              }
            }
          } catch {
            // 看不懂的訊息跳過，後面的照收
          }
        };

        es.onerror = () => {
          const rest = stopStream();
          setSearchFailed(true);
          startTransition(() => {
            setSearchResults((prev) => prev.concat(rest));
            setSettledKey(searchKey);
          });
        };
      } else {
        // 传统搜索：使用普通接口
        const searchUrl = `/api/search?q=${encodeURIComponent(trimmed)}${aliasParam}${
          privateLibraryOnly ? '&privateOnly=1' : ''
        }`;
        fetch(appendSpecialSourceParam(searchUrl))
          .then((response) => response.json())
          .then((data) => {
            if (cancelled) return;
            if (!Array.isArray(data.results)) throw new Error(data.error);

            // 三地片名搜索：记录别名，供精确搜索过滤匹配
            applySearchAliases(Array.isArray(data.aliases) ? data.aliases : []);
            const results = sortBatchForNoOrder(data.results);
            setSearchResults(results);
            // 缓存搜索结果
            setCachedResults(trimmed, results);
            setSettledKey(searchKey);
          })
          .catch(() => {
            if (cancelled) return;
            setSearchFailed(true);
            setSettledKey(searchKey);
          });
      }
    };

    void runSearch();
    return () => {
      cancelled = true;
    };
  }, [searchParams, refreshId, ready, privateLibraryOnly]);

  // 组件卸载时，关闭可能存在的连接
  useEffect(() => {
    return () => {
      stopStream();
      searchActionIdRef.current += 1;
      pendingSearchActionRef.current = null;
    };
  }, []);

  // 改了字或換頁，還在轉換的那次搜尋就不算了
  const invalidateSearchAction = () => {
    const hadPendingAction = pendingSearchActionRef.current !== null;
    searchActionIdRef.current += 1;
    pendingSearchActionRef.current = null;
    if (hadPendingAction) setSubmitting(false);
  };

  useEffect(() => {
    invalidateSearchAction();
    setSubmitting(false);
  }, [searchParams]);

  const handleInputChange = (value: string) => {
    invalidateSearchAction();
    setSearchQuery(value);
    setShowSuggestions(Boolean(value.trim()));
  };

  const runSearchAction = async (rawQuery: string) => {
    const query = rawQuery.trim().replace(/\s+/g, ' ');
    if (!query) return;

    const actionId = ++searchActionIdRef.current;
    pendingSearchActionRef.current = actionId;
    setShowSuggestions(false);
    setSubmitting(true);
    // 收起手機的鍵盤，才看得到結果
    searchBoxRef.current?.querySelector('input')?.blur();

    const processedQuery = await convertSearchText(query);
    if (actionId !== searchActionIdRef.current) return;
    pendingSearchActionRef.current = null;

    setSearchQuery(processedQuery);
    // 同一個字再找一次：網址不會變，直接重新找，也不多記一筆瀏覽紀錄
    if (processedQuery === submittedSearchQuery) {
      setSubmitting(false);
      refresh();
      return;
    }
    router.push(buildSearchUrl(processedQuery));
  };

  const goTab = (tab: SearchTab, mode: VideoSearchMode) => {
    const query = (searchQuery.trim() || submittedSearchQuery).replace(
      /\s+/g,
      ' '
    );
    invalidateSearchAction();
    setShowSuggestions(false);
    if (!query) {
      router.replace(buildSearchUrl('', tab, mode));
      focusInput();
      return;
    }
    const url = buildSearchUrl(query, tab, mode);
    if (url !== buildSearchUrl(submittedSearchQuery)) router.push(url);
  };

  // 上下鍵在搜尋框和建議之間移動，Esc 收起建議
  const moveInSuggestions = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!showSuggestions) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      focusInput();
      setShowSuggestions(false);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const stops = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('input, [role=option]')
    );
    const next =
      stops[stops.indexOf(document.activeElement as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  const records = usePlayRecords();
  const recordsByTitle = useMemo(() => {
    const byTitle = new Map<string, NonNullable<typeof records>>();
    records?.forEach((record) => {
      const key = normalizeTitle(record.title);
      byTitle.set(key, [...(byTitle.get(key) ?? []), record]);
    });
    return byTitle;
  }, [records]);
  // 看過的片從上次那一集接著看；兩邊都有年份時年份也要對
  const resumeOf = ({ title, year }: SearchResult) => {
    const record = recordsByTitle
      .get(normalizeTitle(title))
      ?.find(
        (one) => !parseInt(one.year) || !parseInt(year) || one.year === year
      );
    if (!record) return undefined;
    const { episode } = recordProgress(record);
    return {
      text: episode ? `從${episode}接著看` : '接著看',
      href: playHref(recordTarget(record.key, record)),
    };
  };
  const firstSeen = asList
    ? shownGroups.find(([, group]) => resumeOf(group[0]))?.[0]
    : undefined;

  const cards = shownGroups.map(([key, group]) => {
    const item = group[0];
    const { episodes, source_names, douban_id } = computeGroupStats(group);
    const type = getType(item);
    const isAnime = group.some((one) =>
      isAnimeCategoryText(one.type_name || one.class)
    );
    const year = item.year === 'unknown' ? undefined : item.year;
    // 有些來源沒有簡介時會寫「暂无简介，敬请期待」
    const desc = group.find(
      (one) => one.desc && one.desc !== one.title && !/^暂无/.test(one.desc)
    )?.desc;
    // 有豆瓣編號的，詳情用豆瓣的；沒有才用來源自己寫的
    const cmsData = douban_id
      ? undefined
      : {
          desc,
          episodes: merge ? Array(episodes).fill('') : item.episodes,
          episodes_titles: merge ? undefined : item.episodes_titles,
        };
    const query =
      submittedSearchQuery !== item.title ? submittedSearchQuery : '';

    if (!asList) {
      return merge ? (
        <VideoCard
          key={key}
          ref={getGroupRef(key)}
          from='search'
          isAggregate
          title={item.title}
          poster={item.poster}
          year={year}
          episodes={episodes}
          source_names={source_names}
          douban_id={douban_id}
          cmsData={cmsData}
          query={query}
          type={type}
          isAnime={isAnime}
          typeName={item.type_name || item.class}
          onBeforeNavigate={savePartialCacheForPlayback}
        />
      ) : (
        <VideoCard
          key={key}
          from='search'
          id={item.id}
          source={item.source}
          source_name={item.source_name}
          title={item.title}
          poster={item.poster}
          year={year}
          episodes={episodes}
          douban_id={douban_id}
          cmsData={cmsData}
          posterCaption={[year, item.source_name].filter(Boolean).join('　')}
          query={query}
          type={type}
          isAnime={isAnime}
          typeName={item.type_name || item.class}
          onBeforeNavigate={savePartialCacheForPlayback}
        />
      );
    }

    let kind = type === 'movie' ? '電影' : '劇集';
    if (isAnime) kind = '動漫';
    const target = merge ? {} : { source: item.source, id: item.id };
    return (
      <Hit
        key={key}
        hit={{
          title: item.title,
          poster: item.poster,
          kind,
          year,
          episodes,
          source:
            source_names.length > 1
              ? `${source_names.length} 個來源`
              : source_names[0],
          hasPrivate: group.some((one) => isPrivateSource(one.source)),
          remarks: group.find((one) => one.vod_remarks)?.vod_remarks,
          desc,
        }}
        resume={key === firstSeen ? resumeOf(item) : undefined}
        onOpen={() =>
          setSelectedListDetail({
            title: item.title,
            poster: item.poster,
            doubanId: douban_id,
            type,
            year,
            cmsData,
            source: target.source,
            sourceId: target.id,
            url: playHref({
              title: item.title,
              ...target,
              year,
              type,
              query,
              prefer: merge,
            }),
          })
        }
      />
    );
  });

  let results = null;
  if (asList) {
    results = (
      <div className='ui-fa-hits'>
        {cards}
        {isLoading && <HitSkel count={cards.length ? 2 : 6} />}
      </div>
    );
  } else if (cards.length >= 100) {
    results = (
      <VirtualScrollableGrid gridClassName='ui-grid'>
        {cards}
      </VirtualScrollableGrid>
    );
  } else if (cards.length) {
    results = <div className='ui-grid'>{cards}</div>;
  } else if (isLoading) {
    results = <Skel count={12} />;
  }

  const unit = merge ? '部' : '筆';
  const facts: string[] = [];
  if (cards.length !== groups.length) {
    facts.push(`篩選前有 ${groups.length} ${unit}`);
  }
  if (isLoading) {
    facts.push(
      totalSources
        ? `已找 ${completedSources}／${totalSources} 個來源，還在找`
        : '還在找'
    );
  } else if (searchFailed) {
    facts.push(
      totalSources
        ? `只找了 ${completedSources}／${totalSources} 個來源`
        : '只找到一半'
    );
  } else if (cachedAt) {
    const minutes = Math.floor((Date.now() - cachedAt) / 60000);
    facts.push(minutes ? `${minutes} 分鐘前找的` : '剛剛找的');
  } else if (loose) {
    facts.push('片名或別名裡，有幾個字和你打的一樣');
  } else {
    facts.push(
      totalSources > 1 ? `${totalSources} 個來源都找過了` : '都找過了'
    );
    if (failedSources.length) {
      facts.push(`${failedSources.length} 個沒有回應`);
    }
  }
  let foundTitle = `找到 ${cards.length} ${unit}`;
  if (isLoading && !cards.length) foundTitle = `正在找「${searchQuery.trim()}」`;
  else if (loose) foundTitle = `只對到一部分的 ${cards.length} ${unit}`;

  const isPerson = searchMode === 'person';
  // 別名對到的片，片名裡看不到打的字，要說明一下
  const byAlias =
    !isPerson &&
    !loose &&
    searchAliases.length > 0 &&
    groupItems.some(
      ([{ title }]) =>
        !title.toLowerCase().includes(submittedSearchQuery.toLowerCase())
    );
  const notFound =
    activeTab === 'video' &&
    showResults &&
    !isLoading &&
    !searchFailed &&
    !groups.length;
  const retry = (
    <Btn icon={RotateCw} onClick={refresh}>
      再試一次
    </Btn>
  );

  const videoResults = (
    <>
      {isPerson && submittedSearchQuery && !notFound && (
        <Who
          name={submittedSearchQuery}
          sub={
            isLoading && !groups.length
              ? '正在找演過或導過的片'
              : `演過或導過的片，這裡找得到 ${groups.length} ${unit}`
          }
        />
      )}
      {convertFailed && (
        <p className='ui-dim ui-fa-p' role='status'>
          繁簡轉換現在用不了，先用你打的字找。
        </p>
      )}
      {(isLoading || groups.length > 0) && (
        <>
          <FoundBar title={foundTitle} sub={facts.join('，')}>
            {!isLoading && (
              <Btn sm icon={RefreshCw} onClick={refresh}>
                重新找
              </Btn>
            )}
            <Btn
              sm
              icon={SlidersHorizontal}
              aria-haspopup='dialog'
              onClick={() => setFilterOpen(true)}
            >
              篩選
            </Btn>
          </FoundBar>
          {searchFailed && (
            <Note kind='warn' title='找到一半連不上了' acts={retry}>
              下面是連不上以前找到的，可能少了幾{unit}。
            </Note>
          )}
          {groups.length > 1 && (
            <FilterBar view={view} groups={groupItems} onApply={applyView} />
          )}
          <PickedFilters
            view={view}
            groups={groupItems}
            onApply={applyView}
            onMore={() => setFilterOpen(true)}
          />
        </>
      )}
      {byAlias && (
        <p className='ui-dim ui-fa-p'>
          也找了原文片名和其他譯名，所以有些片名沒有「{submittedSearchQuery}」。
        </p>
      )}
      {searchFailed && !groups.length && (
        <Empty icon={CloudOff} title='現在找不了' acts={retry}>
          {failedSources.length > 0
            ? '來源都沒有回應，等一下再試試看。'
            : '搜尋的服務連不上。先看看網路有沒有通，再試一次。'}
        </Empty>
      )}
      {notFound ? (
        <NotFound
          query={submittedSearchQuery}
          person={isPerson}
          sources={totalSources}
          partial={isPerson ? 0 : partialCount}
          privateOnly={privateLibraryOnly}
          onFind={(text) => router.push(buildSearchUrl(text))}
          onPerson={() => goTab('video', 'title')}
          onPartial={() => setLoose(true)}
          onAll={() => applyView({ ...view, privateOnly: false })}
        >
          {isSpecialEntry && sourceSearchEnabled && (
            <Step
              icon={ListVideo}
              title='按來源逛片'
              sub='選一個來源慢慢看'
              href='/source-search?special=1'
            >
              去逛逛
            </Step>
          )}
          {netdiskSearchEnabled && !isSpecialEntry && (
            <Step
              icon={HardDrive}
              title={isPerson ? '到網盤找這個名字' : '到網盤找'}
              sub='別人分享的，有些能直接播'
              href={buildSearchUrl(submittedSearchQuery, 'pansou')}
            >
              找網盤
            </Step>
          )}
          {!isSpecialEntry && !isPerson && (
            <AskStep
              query={submittedSearchQuery}
              title='請站長補片'
              sub='有了會通知你'
            />
          )}
        </NotFound>
      ) : (
        results
      )}
      {groups.length > 0 && !cards.length && !isLoading && (
        <Empty
          icon={SlidersHorizontal}
          title={`沒有符合這些條件的${unit === '部' ? '片' : '結果'}`}
          acts={
            <Btn onClick={() => applyView({ ...view, ...NO_FILTER })}>
              全部清除
            </Btn>
          }
        />
      )}
      {loose && !isSpecialEntry && !isLoading && (
        <div className='ui-list ui-fa-steps'>
          <AskStep
            query={submittedSearchQuery}
            title='都不是你要的？'
            sub='請站長補片，有了會通知你'
          />
        </div>
      )}
      {!isLoading && !searchFailed && failedSources.length > 0 && (
        <Note
          title={`${failedSources.length} 個來源沒有回應`}
          acts={
            <Btn sm icon={RotateCw} onClick={refresh}>
              再試一次
            </Btn>
          }
        >
          {failedSources.join('、')}。這幾個來源的片現在看不到。
        </Note>
      )}
      <ToTop show={showBackToTop} />
      {filterOpen && (
        <SearchResultFilter
          view={view}
          groups={groupItems}
          canPrivate={privateLibrarySearchEnabled && !isSpecialEntry}
          onApply={applyView}
          onClose={() => setFilterOpen(false)}
        />
      )}
    </>
  );

  const searchBox = (
    <div
      ref={searchBoxRef}
      onFocus={(event) => {
        if (event.target instanceof HTMLInputElement && searchQuery.trim()) {
          setShowSuggestions(true);
        }
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) {
          setShowSuggestions(false);
        }
      }}
      onKeyDown={moveInSuggestions}
    >
      <SearchBox
        value={searchQuery}
        onChange={handleInputChange}
        onSubmit={(text) => void runSearchAction(text)}
        placeholder={isSpecialEntry ? '輸入片名' : '片名、演員或導演'}
      >
        <SearchSuggestions
          query={searchQuery}
          isVisible={showSuggestions}
          onSelect={(text) => void runSearchAction(text)}
          onClose={() => setShowSuggestions(false)}
        />
      </SearchBox>
    </div>
  );

  const detail = selectedListDetail && (
    <DetailPanel
      isOpen
      onClose={() => setSelectedListDetail(null)}
      {...selectedListDetail}
      onPlay={() => {
        savePartialCacheForPlayback();
        router.push(selectedListDetail.url);
      }}
      playLabel='播放'
    />
  );

  if (isSpecialEntry) {
    return (
      <PageLayout
        title='特殊來源'
        back='/sp'
        find={null}
        className='ui-fa-s'
        zone={<Zone title='特殊來源' />}
      >
        <div className={clsx(!showResults && 'ui-yb-in ui-yb-un')}>
          <div className='ui-stack'>
            {searchBox}
            <Tabs
              seg
              label='找什麼'
              items={[
                { value: 'title', label: '找片名' },
                { value: 'person', label: '找演員、導演' },
              ]}
              value={searchMode}
              onChange={(mode) => goTab('video', mode)}
            />
          </div>
          {!showResults && (
            <>
              <div className='ui-yb-ur'>
                <List>
                  {sourceSearchEnabled && (
                    <Li
                      icon={ListVideo}
                      name='按來源逛片'
                      sub='不知道片名時，選一個來源慢慢看'
                      href='/source-search?special=1'
                    />
                  )}
                  <Li
                    icon={Heart}
                    name='收藏'
                    sub='這裡收藏的片，別處看不到'
                    href='/mine?tab=fav&special=1'
                  />
                </List>
                {records && records.length > 0 && (
                  <Sec title='接著看'>
                    <Rail>
                      {records.slice(0, 6).map((record) => {
                        const { episode, left, progress } =
                          recordProgress(record);
                        return (
                          <Resume
                            key={record.key}
                            href={playHref(recordTarget(record.key, record))}
                            name={record.title}
                            src={record.cover}
                            progress={progress}
                            meta={[episode, left].filter(Boolean).join('　')}
                          />
                        );
                      })}
                    </Rail>
                  </Sec>
                )}
              </div>
              <div>
                <SpecialSearches items={searchHistory} href={buildSearchUrl} />
                <Fold title='進階' sub='合併同一部片、海報或清單'>
                  <Sw
                    name='同一部片合成一張'
                    sub='不同來源的同一部片只出現一次'
                    checked={merge}
                    onChange={(next) => applyView({ ...view, merge: next })}
                  />
                  <div className='ui-yb-rw'>
                    <b>結果排成</b>
                    <Tabs
                      seg
                      label='結果排成'
                      items={[
                        { value: 'card', label: '海報' },
                        { value: 'list', label: '清單' },
                      ]}
                      value={asList ? 'list' : 'card'}
                      onChange={(next) =>
                        applyView({ ...view, list: next === 'list' })
                      }
                    />
                  </div>
                </Fold>
              </div>
            </>
          )}
        </div>
        {showResults && <div className='ui-yb-gap'>{videoResults}</div>}
        {detail}
      </PageLayout>
    );
  }

  let body = (
    <>
      <RecentSearches items={searchHistory} href={buildSearchUrl} />
      <WeekHot />
    </>
  );
  if (showResults && activeTab === 'video') {
    body = videoResults;
  } else if (showResults) {
    const Files = activeTab === 'pansou' ? PansouSearch : AcgSearch;
    body = (
      <div className='ui-fa-88'>
        <Files
          key={submittedSearchQuery}
          keyword={submittedSearchQuery}
          triggerSearch={refreshId % 2 === 1}
          onVideo={() => goTab('video', 'title')}
        />
      </div>
    );
  }

  return (
    <PageLayout
      title='搜尋'
      back='/'
      find={null}
      className='ui-fa-s'
      zone={
        <>
          <div className='ui-fa-sb'>
            {searchBox}
            {(!showResults || notFound) && <OtherSearch query={searchQuery} />}
          </div>
          <Zone
            title='搜尋'
            tabs={
              <Tabs
                className='ui-ztabs'
                label='找什麼'
                items={[
                  { value: 'video', label: '影片' },
                  { value: 'person', label: '人物' },
                  ...(netdiskSearchEnabled
                    ? [{ value: 'pansou' as const, label: '網盤' }]
                    : []),
                  ...(magnetSearchEnabled
                    ? [{ value: 'acg' as const, label: '動漫下載' }]
                    : []),
                ]}
                value={activeTab === 'video' && isPerson ? 'person' : activeTab}
                onChange={(tab) =>
                  tab === 'person'
                    ? goTab('video', 'person')
                    : goTab(tab, 'title')
                }
              />
            }
          />
        </>
      }
    >
      {body}
      {detail}
    </PageLayout>
  );
}

