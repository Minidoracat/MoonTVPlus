'use client';

import {
  ChevronRight,
  FolderSearch,
  Library,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/film.css';

import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import {
  CategoryNode,
  getChildCategories,
  getParentCategories,
  isHierarchicalCategories,
  pickDefaultSelection,
} from '@/lib/category-tree';
import {
  convertDanmakuText,
  loadTraditionalToSimplifiedConverter,
} from '@/lib/danmaku/traditional-to-simplified';
import { viewerKey } from '@/lib/safe-mode.client';
import {
  appendSpecialSourceParam,
  SPECIAL_SOURCE_PATH,
} from '@/lib/special-source.client';
import { isTVBoxBridgeSource } from '@/lib/tvbox-bridge.shared';
import { SearchResult } from '@/lib/types';

import PageLayout, { Zone } from '@/components/PageLayout';
import { readSetting } from '@/components/settings/settings';
import { useSite } from '@/components/SiteProvider';
import {
  Act,
  Btn,
  Chip,
  Empty,
  Field,
  Note,
  ScrollRow,
  SearchBox,
  Sec,
  Sheet,
  Skel,
  Tabs,
} from '@/components/ui';
import VideoCard from '@/components/VideoCard';

import {
  ListEnd,
  SourceButton,
  SourceDown,
  SourceList,
  SpeedButton,
  TestedAt,
  useIsomorphicLayoutEffect,
} from './browse';
import {
  type Site,
  bestOther,
  firstVideos,
  useSourceSpeeds,
} from './source-speed';

type ViewMode = 'browse' | 'search';
type SourceType = 'normal' | 'tvbox';
type Stage = 'sources' | 'categories' | 'videos';

// 看片前存的瀏覽位置，回來時還原
const SOURCE_SEARCH_STATE_KEY = 'source_search_state';

interface SourceSearchSnapshot {
  sourceType?: SourceType;
  specialOnly?: boolean;
  apiSites: Site[];
  selectedSource: string;
  categories: CategoryNode[];
  selectedParentCategory: string;
  selectedCategory: string;
  videos: SearchResult[];
  currentPage: number;
  hasMore: boolean;
  total?: number;
  viewMode: ViewMode;
  searchKeyword: string;
  searchInputValue: string;
  scrollTop: number;
}

/** 清單屬於哪一組條件；和目前的條件不同，就是還在等新的 */
const listKeyOf = (source: string, mode: ViewMode, query: string) =>
  [source, mode, query].join('\n');

// 讀出來就刪掉：只在看完片回來時還原一次。網址已經指到別的來源或別的搜尋就不用
const consumeSnapshot = (
  storageKey: string,
  specialOnly: boolean,
  source: string | null,
  keyword: string | null
): SourceSearchSnapshot | null => {
  try {
    const raw = sessionStorage.getItem(storageKey);
    sessionStorage.removeItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SourceSearchSnapshot;
    if (
      (parsed.specialOnly ?? false) !== specialOnly ||
      !parsed.selectedSource ||
      (source && parsed.selectedSource !== source) ||
      (parsed.viewMode === 'search' ? parsed.searchKeyword : null) !==
        keyword ||
      !Array.isArray(parsed.apiSites) ||
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.videos) ||
      parsed.videos.length === 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

function Videos({
  videos,
  onBeforeNavigate,
}: {
  videos: SearchResult[];
  onBeforeNavigate?: () => void;
}) {
  return (
    <div className='ui-grid'>
      {videos.map((item) => {
        const episodes = item.vod_total || item.episodes.length;
        return (
          <VideoCard
            key={`${item.source}+${item.id}`}
            from='source-search'
            id={item.id}
            title={item.title}
            poster={item.poster}
            episodes={episodes}
            source={item.source}
            source_name={item.source_name}
            douban_id={item.douban_id}
            year={item.year}
            type={episodes > 1 ? 'tv' : 'movie'}
            isAnime={isAnimeCategoryText(item.type_name, item.class)}
            typeName={item.type_name || item.class}
            cmsData={
              isTVBoxBridgeSource(item.source)
                ? undefined
                : {
                    desc: item.desc,
                    episodes: item.episodes,
                    episodes_titles: item.episodes_titles,
                  }
            }
            onBeforeNavigate={onBeforeNavigate}
          />
        );
      })}
    </div>
  );
}

/** 這個來源打不開時，先給別的來源的片看 */
function OtherSource({ site, onOpen }: { site: Site; onOpen: () => void }) {
  const [videos, setVideos] = useState<SearchResult[]>([]);
  useEffect(() => {
    let alive = true;
    setVideos([]);
    firstVideos(site.key).then(
      (list) => {
        if (alive) setVideos(list.slice(0, 12));
      },
      () => undefined // 只是順便給的，拿不到就不顯示
    );
    return () => {
      alive = false;
    };
  }, [site.key]);
  if (!videos.length) return null;
  return (
    <Sec
      title={`${site.name}有這些`}
      extra={
        <Act className='ui-see' onClick={onOpen}>
          看全部
          <ChevronRight className='ui-ic' aria-hidden />
        </Act>
      }
    >
      <Videos videos={videos} />
    </Sec>
  );
}

function SourceSearch() {
  // special=1 是從 /under 進來的特殊來源版：來源清單只有特殊來源
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSpecialVersion = searchParams.get('special') === '1';
  const urlSource = searchParams.get('source');
  // 沒有 q 是逛分類；有 q 是在這個來源裡找，空的就是剛打開、還沒輸入
  const urlKeyword = searchParams.get('q');
  const isAdmin = useSite().features.admin;
  const snapshotStorageKey = `${SOURCE_SEARCH_STATE_KEY}_${viewerKey()}${
    isSpecialVersion ? '_special' : ''
  }`;
  const [sourceType, setSourceType] = useState<SourceType>(
    isTVBoxBridgeSource(urlSource ?? '') ? 'tvbox' : 'normal'
  );
  const [failed, setFailed] = useState<Partial<Record<Stage, boolean>>>({});
  const [tries, setTries] = useState({ sources: 0, categories: 0, videos: 0 });
  const [apiSites, setApiSites] = useState<Site[]>([]);
  const [selectedSource, setSelectedSource] = useState(urlSource ?? '');
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [selectedParentCategory, setSelectedParentCategory] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [videos, setVideos] = useState<SearchResult[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  // 分類和清單各是替誰載的：和目前選的不同就是還在等，不能說「沒有」
  const [categoriesFor, setCategoriesFor] = useState('');
  const [listFor, setListFor] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>(
    urlKeyword === null ? 'browse' : 'search'
  );
  const [searchKeyword, setSearchKeyword] = useState(urlKeyword ?? '');
  const [searchInputValue, setSearchInputValue] = useState(urlKeyword ?? '');
  const [sourceFilter, setSourceFilter] = useState('');
  const [picking, setPicking] = useState(false);
  const speeds = useSourceSpeeds();
  const { mark } = speeds;
  // 還沒確認有沒有要還原的位置之前不發請求，免得蓋掉還原的資料
  const [restoreChecked, setRestoreChecked] = useState(false);
  const snapshotRef = useRef<SourceSearchSnapshot | null>(null);
  const pendingScrollTopRef = useRef<number | null>(null);
  // 還原時要跳過一次「讀分類」和「讀清單」
  const skipCategoryFetchRef = useRef(false);
  const skipVideoFetchRef = useRef(false);

  // 換來源時，新的分類讀到之前不能拿舊來源的分類去讀清單
  const browsing = categoriesFor === selectedSource ? selectedCategory : '';
  const query = viewMode === 'browse' ? browsing : searchKeyword;
  const listKey = listKeyOf(selectedSource, viewMode, query);

  const setStageFailed = useCallback(
    (stage: Stage, value: boolean) =>
      setFailed((previous) => ({ ...previous, [stage]: value })),
    []
  );
  const retry = (stage: Stage) =>
    setTries((previous) => ({ ...previous, [stage]: previous[stage] + 1 }));

  const hrefOf = (keyword?: string) => {
    const params = new URLSearchParams();
    if (isSpecialVersion) params.set('special', '1');
    if (selectedSource) params.set('source', selectedSource);
    if (keyword !== undefined) params.set('q', keyword);
    return `/source-search?${params}`;
  };

  // 還原看片前的位置
  useIsomorphicLayoutEffect(() => {
    const snapshot = consumeSnapshot(
      snapshotStorageKey,
      isSpecialVersion,
      urlSource,
      urlKeyword
    );
    if (snapshot) {
      skipCategoryFetchRef.current = true;
      skipVideoFetchRef.current = true;
      pendingScrollTopRef.current = snapshot.scrollTop;
      setSourceType(
        isTVBoxBridgeSource(snapshot.selectedSource) ? 'tvbox' : 'normal'
      );
      setApiSites(snapshot.apiSites);
      setSelectedSource(snapshot.selectedSource);
      setCategories(snapshot.categories);
      setCategoriesFor(snapshot.selectedSource);
      setSelectedParentCategory(snapshot.selectedParentCategory);
      setSelectedCategory(snapshot.selectedCategory);
      setVideos(snapshot.videos);
      setListFor(
        listKeyOf(
          snapshot.selectedSource,
          snapshot.viewMode,
          snapshot.viewMode === 'browse'
            ? snapshot.selectedCategory
            : snapshot.searchKeyword
        )
      );
      setCurrentPage(snapshot.currentPage);
      setHasMore(snapshot.hasMore);
      setTotal(snapshot.total ?? 0);
      setSearchInputValue(snapshot.searchInputValue);
    }
    setRestoreChecked(true);
  }, []);

  // 清單畫好之後再捲回去
  useIsomorphicLayoutEffect(() => {
    const target = pendingScrollTopRef.current;
    if (target == null || videos.length === 0) return;

    pendingScrollTopRef.current = null;
    document.body.scrollTop = target;
    const rafId = requestAnimationFrame(() => {
      document.body.scrollTop = target;
    });
    return () => cancelAnimationFrame(rafId);
  }, [videos]);

  // 隨時備著最新的狀態，去看片前存起來
  useEffect(() => {
    snapshotRef.current = {
      sourceType,
      specialOnly: isSpecialVersion,
      apiSites,
      selectedSource,
      categories,
      selectedParentCategory,
      selectedCategory,
      videos,
      // 這一頁還沒讀到就退一頁，回來時才會重讀、不會缺一頁
      currentPage:
        (isLoadingVideos || failed.videos) && currentPage > 1
          ? currentPage - 1
          : currentPage,
      hasMore,
      total,
      viewMode,
      searchKeyword,
      searchInputValue,
      scrollTop: 0,
    };
  });

  const saveSnapshot = useCallback(() => {
    const snapshot = snapshotRef.current;
    if (!snapshot || snapshot.videos.length === 0) return;
    try {
      sessionStorage.setItem(
        snapshotStorageKey,
        JSON.stringify({ ...snapshot, scrollTop: document.body.scrollTop })
      );
    } catch {
      // 存不進去（例如太大）只是回來時要從頭逛
    }
  }, [snapshotStorageKey]);

  const restartList = useCallback(() => {
    setCurrentPage(1);
    setVideos([]);
    setHasMore(true);
    setListFor('');
    setStageFailed('videos', false);
  }, [setStageFailed]);

  // 開始找、換一個片名、按返回回到分類，都是網址的 q 變了
  const shownKeyword = useRef(urlKeyword);
  useEffect(() => {
    if (shownKeyword.current === urlKeyword) return;
    shownKeyword.current = urlKeyword;
    setViewMode(urlKeyword === null ? 'browse' : 'search');
    setSearchKeyword(urlKeyword ?? '');
    setSearchInputValue(urlKeyword ?? '');
    restartList();
  }, [urlKeyword, restartList]);

  // 來源寫在網址上，重新整理和分享都會是同一個來源；
  // 網址自己換了來源（返回、從連結進來）就換畫面
  const shownSource = useRef(urlSource);
  useEffect(() => {
    const moved = shownSource.current !== urlSource;
    shownSource.current = urlSource;
    if (selectedSource === urlSource) return;
    if (moved && urlSource) {
      changeSourceType(isTVBoxBridgeSource(urlSource) ? 'tvbox' : 'normal');
      setSelectedSource(urlSource);
    } else if (selectedSource) {
      router.replace(hrefOf(urlKeyword ?? undefined), { scroll: false });
    }
    // 其他值跟著變時不用再對一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSource, urlSource]);

  // 換類型或離開頁面時取消舊的請求，免得舊清單蓋掉新的
  useEffect(() => {
    if (!restoreChecked) return;
    const controller = new AbortController();
    const fetchApiSites = async () => {
      setIsLoadingSources(true);
      setStageFailed('sources', false);
      try {
        const response = await fetch(
          appendSpecialSourceParam(
            `/api/source-search/sources?type=${sourceType}`
          ),
          { signal: controller.signal }
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (controller.signal.aborted) return;
        const sites: Site[] = Array.isArray(data.sources) ? data.sources : [];
        setApiSites(sites);
        setSelectedSource((previous) =>
          sites.some((site) => site.key === previous)
            ? previous
            : sites[0]?.key || ''
        );
      } catch {
        if (!controller.signal.aborted) setStageFailed('sources', true);
      } finally {
        if (!controller.signal.aborted) setIsLoadingSources(false);
      }
    };
    fetchApiSites();
    return () => controller.abort();
  }, [
    restoreChecked,
    sourceType,
    isSpecialVersion,
    tries.sources,
    setStageFailed,
  ]);

  useEffect(() => {
    if (!restoreChecked || !selectedSource) return;
    if (skipCategoryFetchRef.current) {
      skipCategoryFetchRef.current = false;
      return;
    }
    const controller = new AbortController();
    const fetchCategories = async () => {
      setStageFailed('categories', false);
      setCategoriesFor('');
      setCategories([]);
      setSelectedParentCategory('');
      setSelectedCategory('');
      setIsLoadingVideos(false);
      restartList();
      try {
        const response = await fetch(
          appendSpecialSourceParam(
            `/api/source-search/categories?source=${encodeURIComponent(
              selectedSource
            )}`
          ),
          { signal: controller.signal }
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (controller.signal.aborted) return;
        const list: CategoryNode[] = Array.isArray(data.categories)
          ? data.categories
          : [];
        const { parent, category } = pickDefaultSelection(list);
        setCategories(list);
        setCategoriesFor(selectedSource);
        setSelectedParentCategory(parent);
        setSelectedCategory(category);
        mark(selectedSource, true);
      } catch {
        if (controller.signal.aborted) return;
        setStageFailed('categories', true);
        mark(selectedSource, false);
      }
    };
    fetchCategories();
    return () => controller.abort();
  }, [
    restoreChecked,
    selectedSource,
    isSpecialVersion,
    tries.categories,
    mark,
    restartList,
    setStageFailed,
  ]);

  // 逛分類和在來源裡找共用同一套分頁
  useEffect(() => {
    if (!restoreChecked || !selectedSource || !query) return;
    if (skipVideoFetchRef.current) {
      skipVideoFetchRef.current = false;
      return;
    }
    const controller = new AbortController();
    const fetchVideos = async () => {
      setIsLoadingVideos(true);
      setStageFailed('videos', false);
      try {
        const params = new URLSearchParams({
          source: selectedSource,
          page: String(currentPage),
        });
        if (viewMode === 'browse') {
          params.set('categoryId', query);
        } else {
          // 來源的片名多半是簡體，用繁體找會找不到；要不要轉照設定
          const converter =
            readSetting('searchTraditionalToSimplified') === 'true'
              ? await loadTraditionalToSimplifiedConverter()
              : null;
          params.set('keyword', convertDanmakuText(query, converter));
        }
        const response = await fetch(
          appendSpecialSourceParam(
            `/api/source-search/${
              viewMode === 'browse' ? 'videos' : 'search'
            }?${params}`
          ),
          { signal: controller.signal }
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (controller.signal.aborted) return;
        const results = Array.isArray(data.results) ? data.results : [];
        setVideos((previous) =>
          currentPage === 1 ? results : [...previous, ...results]
        );
        setHasMore(data.page < data.pageCount);
        setTotal(data.total ?? 0);
      } catch {
        if (controller.signal.aborted) return;
        setStageFailed('videos', true);
        if (viewMode === 'browse' && currentPage === 1) {
          mark(selectedSource, false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setListFor(listKeyOf(selectedSource, viewMode, query));
          setIsLoadingVideos(false);
        }
      }
    };
    fetchVideos();
    return () => controller.abort();
  }, [
    restoreChecked,
    selectedSource,
    query,
    currentPage,
    viewMode,
    isSpecialVersion,
    tries.videos,
    mark,
    setStageFailed,
  ]);

  const changeSourceType = (value: SourceType) => {
    if (value === sourceType) return;
    skipCategoryFetchRef.current = false;
    skipVideoFetchRef.current = false;
    setSourceType(value);
    setApiSites([]);
    setSelectedSource('');
    setCategories([]);
    setSelectedParentCategory('');
    setSelectedCategory('');
    setSourceFilter('');
    setIsLoadingSources(true);
    setIsLoadingVideos(false);
    setFailed({});
    restartList();
  };

  const handleSourceChange = (value: string) => {
    setPicking(false);
    setSelectedSource(value);
    document.body.scrollTop = 0;
  };

  const handleCategoryChange = (value: string) => {
    if (value === selectedCategory) return;
    setSelectedCategory(value);
    restartList();
  };

  // 換大類時落到它的第一個小類
  const handleParentCategoryChange = (value: string) => {
    setSelectedParentCategory(value);
    handleCategoryChange(getChildCategories(categories, value)[0]?.id ?? value);
  };

  const loadMore = useCallback(
    () => setCurrentPage((previous) => previous + 1),
    []
  );

  // 有兩層的來源分成大類和小類；只有一層的就一排
  const isHierarchical = isHierarchicalCategories(categories);
  const parentCategories = isHierarchical
    ? getParentCategories(categories)
    : [];
  const subCategories = isHierarchical
    ? getChildCategories(categories, selectedParentCategory)
    : categories;

  const sourceFilterKeyword = sourceFilter.trim().toLowerCase();
  const filteredApiSites = sourceFilterKeyword
    ? apiSites.filter((site) =>
        site.name.toLowerCase().includes(sourceFilterKeyword)
      )
    : apiSites;
  const sourceName =
    apiSites.find((site) => site.key === selectedSource)?.name ?? '這個來源';
  const other = bestOther(apiSites, selectedSource, speeds.speeds);
  const isWaiting = listFor !== listKey || (isLoadingVideos && !videos.length);

  const listEnd = (
    <ListEnd
      count={videos.length}
      hasMore={hasMore}
      loading={isLoadingVideos}
      failed={Boolean(failed.videos)}
      onMore={loadMore}
      onRetry={() => retry('videos')}
    />
  );
  const waiting = (
    <>
      <p className='ui-fb-wait ui-dim' role='status'>
        正在打開{sourceName}，慢的話可以先換別的來源
      </p>
      <Skel count={12} />
    </>
  );
  const down = (stage: Stage) => (
    <>
      <SourceDown
        sites={apiSites}
        current={selectedSource}
        speeds={speeds}
        onSwitch={handleSourceChange}
        onRetry={() => retry(stage)}
      />
      {other && (
        <OtherSource
          site={other}
          onOpen={() => handleSourceChange(other.key)}
        />
      )}
    </>
  );

  // 連來源清單都沒有就沒得找，往下走去說明原因
  if (viewMode === 'search' && (selectedSource || isLoadingSources)) {
    const everywhere = `${
      isSpecialVersion ? SPECIAL_SOURCE_PATH : '/search'
    }?q=${encodeURIComponent(searchKeyword)}`;
    let results: ReactNode = null;
    if (searchKeyword && failed.videos && !videos.length) {
      results = (
        <Note
          kind='bad'
          title={`${sourceName}現在連不上`}
          acts={
            <>
              <Btn icon={Search} href={everywhere}>
                改找全部來源
              </Btn>
              <Btn icon={RefreshCw} onClick={() => retry('videos')}>
                再試一次
              </Btn>
            </>
          }
        >
          可能是對方暫時關站，或這裡的網路連不過去。
        </Note>
      );
    } else if (searchKeyword && isWaiting) {
      results = <Skel count={12} />;
    } else if (searchKeyword && !videos.length && !hasMore) {
      results = (
        <Empty
          icon={FolderSearch}
          title={`${sourceName}裡沒有「${searchKeyword}」`}
          acts={
            <Btn icon={Search} href={everywhere}>
              改找全部來源
            </Btn>
          }
        >
          換個寫法再找，或看看別的來源有沒有。
        </Empty>
      );
    } else if (searchKeyword) {
      results = (
        <>
          <Videos videos={videos} onBeforeNavigate={saveSnapshot} />
          {listEnd}
        </>
      );
    }
    return (
      <PageLayout
        title={`在${sourceName}裡找`}
        className='ui-fb'
        back={hrefOf()}
        find={null}
      >
        <div className='ui-stack ui-fb-w'>
          <SearchBox
            value={searchInputValue}
            onChange={setSearchInputValue}
            onSubmit={(keyword) => {
              if (keyword === searchKeyword) {
                // 網址不會變，自己重找一次
                restartList();
                retry('videos');
              } else {
                router.replace(hrefOf(keyword), { scroll: false });
              }
            }}
            placeholder='輸入片名'
            autoFocus={!searchKeyword}
          />
          {searchKeyword && videos.length > 0 && (
            <div className='ui-fb-pick'>
              <p role='status'>
                找到{' '}
                <span className='ui-num'>{Math.max(total, videos.length)}</span>{' '}
                部
              </p>
              <Btn kind='q' icon={Search} href={everywhere}>
                改找全部來源
              </Btn>
            </div>
          )}
        </div>
        {results}
      </PageLayout>
    );
  }

  const retrySources = (
    <Btn icon={RefreshCw} onClick={() => retry('sources')}>
      再試一次
    </Btn>
  );
  let list: ReactNode;
  if (failed.sources) {
    list = <Note title='來源清單沒有讀到' acts={retrySources} />;
  } else if (isLoadingSources && !apiSites.length) {
    list = (
      <p className='ui-dim' role='status'>
        正在讀來源清單…
      </p>
    );
  } else if (filteredApiSites.length) {
    list = (
      <SourceList
        sites={filteredApiSites}
        value={selectedSource}
        onChange={handleSourceChange}
        speeds={speeds}
      />
    );
  } else {
    list = (
      <p className='ui-dim' role='status'>
        {apiSites.length ? '沒有名稱符合的來源' : '這裡還沒有來源'}
      </p>
    );
  }
  const picker = (
    <>
      {apiSites.length > 0 && (
        <Field
          type='search'
          icon={Search}
          aria-label='找來源名稱'
          placeholder='找來源名稱'
          autoComplete='off'
          value={sourceFilter}
          onChange={(event) => setSourceFilter(event.target.value)}
        />
      )}
      <Tabs
        seg
        label='來源種類'
        value={sourceType}
        onChange={changeSourceType}
        items={[
          { value: 'normal', label: '一般來源' },
          { value: 'tvbox', label: 'TVBox 來源' },
        ]}
      />
      {list}
    </>
  );

  let body: ReactNode;
  if (failed.sources) {
    body = (
      <Note kind='bad' title='來源清單讀不到' acts={retrySources}>
        檢查一下網路再試一次。
      </Note>
    );
  } else if (isLoadingSources && !apiSites.length) {
    body = <Skel count={12} />;
  } else if (!apiSites.length) {
    const isTVBox = sourceType === 'tvbox';
    body = (
      <Empty
        icon={Library}
        title={isTVBox ? '還沒有 TVBox 來源' : '還沒有來源'}
        acts={
          <>
            {isTVBox && (
              <Btn kind='p' onClick={() => changeSourceType('normal')}>
                看一般來源
              </Btn>
            )}
            {!isTVBox && isAdmin && (
              <Btn kind='p' href='/admin'>
                去後台加來源
              </Btn>
            )}
          </>
        }
      >
        {isAdmin
          ? '在後台加了來源，這裡就會列出來。'
          : '站長加了來源，這裡就會列出來。'}
      </Empty>
    );
  } else if (failed.categories) {
    body = down('categories');
  } else if (categoriesFor !== selectedSource) {
    body = waiting;
  } else if (!categories.length) {
    body = (
      <Empty
        icon={Library}
        title={`${sourceName}沒有分類可以逛`}
        acts={
          <Btn kind='p' icon={Search} href={hrefOf('')}>
            用片名找
          </Btn>
        }
      >
        可以在這個來源裡用片名找，或換一個來源。
      </Empty>
    );
  } else {
    let grid: ReactNode;
    if (failed.videos && !videos.length) grid = down('videos');
    else if (isWaiting) grid = waiting;
    // 這一頁全被濾掉也要能往下找
    else if (videos.length || hasMore) {
      grid = (
        <>
          <Videos videos={videos} onBeforeNavigate={saveSnapshot} />
          {listEnd}
        </>
      );
    } else {
      grid = (
        <Empty icon={FolderSearch} title='這個分類沒有片'>
          換一個分類看看，或換別的來源。
        </Empty>
      );
    }
    body = (
      <>
        <div className='ui-fb-cats'>
          {isHierarchical && (
            <Tabs
              seg
              label='大分類'
              value={selectedParentCategory}
              onChange={handleParentCategoryChange}
              items={parentCategories.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
            />
          )}
          {subCategories.length > 0 && (
            <ScrollRow role='group' aria-label='分類'>
              {subCategories.map(({ id, name }) => (
                <Chip
                  key={id}
                  on={id === selectedCategory}
                  onClick={() => handleCategoryChange(id)}
                >
                  {name}
                </Chip>
              ))}
            </ScrollRow>
          )}
        </div>
        {grid}
      </>
    );
  }

  return (
    <PageLayout
      title='按來源逛片'
      className='ui-fb'
      back={isSpecialVersion ? SPECIAL_SOURCE_PATH : undefined}
      find={selectedSource ? hrefOf('') : undefined}
      placeholder={selectedSource && `在${sourceName}裡找片`}
      zone={
        <Zone
          title={isSpecialVersion ? '按來源逛片（特殊來源）' : '按來源逛片'}
        />
      }
    >
      <div className='ui-fb-src'>
        <aside className='ui-fb-sl' aria-label='選來源'>
          {picker}
          <SpeedButton sites={filteredApiSites} speeds={speeds} />
          <small className='ui-dim'>
            <TestedAt at={speeds.at} />
          </small>
        </aside>
        <div className='ui-fb-sb'>
          <div className='ui-fb-f ui-fb-mo'>
            <SourceButton
              name={selectedSource ? sourceName : '選來源'}
              onClick={() => setPicking(true)}
            />
          </div>
          {body}
        </div>
      </div>
      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title='選來源'
        sub={<TestedAt at={speeds.at} />}
        foot={<SpeedButton sites={filteredApiSites} speeds={speeds} />}
      >
        <div className='ui-stack'>{picker}</div>
      </Sheet>
    </PageLayout>
  );
}

export default function SourceSearchClient() {
  return (
    <Suspense>
      <SourceSearch />
    </Suspense>
  );
}
