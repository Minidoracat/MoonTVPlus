'use client';

import {
  CloudOff,
  Library,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { getAllMangaReadRecords, getAllMangaShelf } from '@/lib/db.client';
import type {
  MangaFilterSelection,
  MangaReadRecord,
  MangaRecommendResult,
  MangaRecommendType,
  MangaShelfItem,
  MangaSource,
  MangaSourceFilterOption,
  MangaSourceProbeSummary,
} from '@/lib/manga.types';
import { spaced } from '@/lib/film';
import {
  appendUniqueMangas,
  MANGA_BROWSE_STATE_KEY,
  parseMangaBrowseState,
} from '@/lib/manga-browse-state';
import { mangaReadRatio } from '@/lib/manga-chapter-name';
import { listMangaConditions, toggleMangaFilter } from '@/lib/manga-filters';
import {
  type MangaHotWindow,
  findMangaHotWindows,
  MANGA_HOT_WINDOW_LABELS,
  matchMangaHotWindow,
} from '@/lib/manga-hot-window';
import {
  buildMangaDetailHref,
  buildMangaReadHref,
  getMangaChapterLabel,
} from '@/lib/manga-reader';
import { formatMangaChapterLine } from '@/lib/manga-search-view';
import {
  pickDefaultMangaSourceId,
  readRecentMangaSourceIds,
} from '@/lib/manga-source-groups';
import { useMangaChapterSummaryQueue } from '@/hooks/useMangaChapterSummaryQueue';

import MangaFilterSheet from '@/components/manga/MangaFilterSheet';
import MangaFrame from '@/components/manga/MangaFrame';
import { MangaSafeModeNotice } from '@/components/manga/MangaSafeMode';
import {
  mangaSourceName,
  MangaSourceSelect,
} from '@/components/manga/MangaSourceFinder';
import MangaSourcePicker from '@/components/manga/MangaSourcePicker';
import { useSite } from '@/components/SiteProvider';
import {
  Btn,
  Chip,
  Empty,
  Note,
  Poster,
  Rail,
  Reading,
  ScrollRow,
  Sec,
  Skel,
  Tabs,
  toast,
} from '@/components/ui';

/** 「接著讀」最多擺幾本，其餘在紀錄 */
const RESUME_LIMIT = 12;

function mangaHomeHref(sourceId: string, type: MangaRecommendType): string {
  const params = new URLSearchParams();
  if (sourceId) params.set('sourceId', sourceId);
  params.set('type', type);
  const query = params.toString();
  return query ? `/manga?${query}` : '/manga';
}

/** setup：這個來源要管理員先去設定，不是壞掉 */
function explainRecommendError(message: string): {
  reason: string;
  setup: boolean;
} {
  const firstLine = message
    .split('\n')[0]
    .replace(/^Exception while fetching data \([^)]+\) :\s*/i, '');
  if (/使用者ID|用户ID|Token/i.test(firstLine)) {
    return {
      setup: true,
      reason: '要先在漫畫伺服器的來源設定裡填使用者 ID 或 Token。',
    };
  }
  if (/修改网址|修改網址/.test(firstLine)) {
    return {
      setup: true,
      reason: '要先在漫畫伺服器的來源設定裡換成現在能用的網址。',
    };
  }
  return { setup: false, reason: firstLine.slice(0, 180) };
}

export default function MangaRecommendPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  /*
   * `null` 代表「還沒載入完」，`[]` 才是「確實沒有可用來源」；
   * 讀不到另外記在 sourcesFailed，不能說成沒有來源。
   */
  const [sources, setSources] = useState<MangaSource[] | null>(null);
  const [sourceProbe, setSourceProbe] = useState<
    Record<string, MangaSourceProbeSummary>
  >({});
  const [sourcesFailed, setSourcesFailed] = useState(false);
  const [sourcesAttempt, setSourcesAttempt] = useState(0);
  const { features } = useSite();
  const [sourceId, setSourceId] = useState(
    () => searchParams.get('sourceId') || ''
  );
  const [recommendType, setRecommendType] = useState<MangaRecommendType>(() =>
    searchParams.get('type')?.toUpperCase() === 'LATEST' ? 'LATEST' : 'POPULAR'
  );
  const [result, setResult] = useState<MangaRecommendResult>({
    mangas: [],
    hasNextPage: false,
  });
  const [page, setPage] = useState(1);
  /*
   * 初值跟著 sourceId：URL 帶了 sourceId 時，第一次 render（含 SSR）就該是
   * 載入中，否則 result.mangas 是空陣列而 loading 為 false，畫面會先閃過
   * 「這個來源沒有推薦」。換來源那一路徑由 render 期的 setLoading(true)
   * 負責，這裡只管初始掛載。
   */
  const [loading, setLoading] = useState(() => Boolean(sourceId));
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [shelf, setShelf] = useState<Record<string, MangaShelfItem>>({});
  /** 閱讀紀錄，畫成最上面的「接著讀」；null 是還沒讀到 */
  const [history, setHistory] = useState<Record<
    string,
    MangaReadRecord
  > | null>(null);
  const [panel, setPanel] = useState<'source' | 'filter' | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const recommendRequestRef = useRef(0);
  const pendingRestoreRef = useRef<{
    keyword: string;
    filters: MangaFilterSelection[];
  } | null>(null);
  const [sourceFilters, setSourceFilters] = useState<MangaSourceFilterOption[]>(
    []
  );
  /** 在這個來源裡找的關鍵字，篩選面板按「套用」才會換 */
  const [keyword, setKeyword] = useState('');
  const [filterSelections, setFilterSelections] = useState<
    MangaFilterSelection[]
  >([]);
  const [filtersFailed, setFiltersFailed] = useState(false);
  const [filtersAttempt, setFiltersAttempt] = useState(0);
  /** 哪個來源的篩選項目已經回來（成功或失敗） */
  const [filtersLoadedFor, setFiltersLoadedFor] = useState('');
  /** 清單上面會變高的都到齊了（接著讀、本日本週本月），才能還原捲動位置 */
  const aboveReadyRef = useRef(false);
  aboveReadyRef.current = filtersLoadedFor === sourceId && history !== null;
  const { observe: observeChapterSummary, reset: resetChapterSummaryQueue } =
    useMangaChapterSummaryQueue({
      onSummaries: (summaries) => {
        setResult((prev) => ({
          ...prev,
          mangas: prev.mangas.map((item) => {
            const summary = summaries[`${item.sourceId}+${item.id}`];
            return summary
              ? {
                  ...item,
                  latestChapterCount: summary.count,
                  latestChapterName: summary.latestName,
                  singleChapter: summary.single,
                }
              : item;
          }),
        }));
      },
      onPageCount: (key, pageCount) => {
        setResult((prev) => ({
          ...prev,
          mangas: prev.mangas.map((item) =>
            `${item.sourceId}+${item.id}` === key && item.singleChapter
              ? { ...item, singleChapter: { ...item.singleChapter, pageCount } }
              : item
          ),
        }));
      },
    });

  /*
   * 換來源時「在 render 期」重設，而不是在 effect 裡。
   *
   * 在 effect 裡重設會留下一個 render 窗口：那一輪 sourceId 已是新值，
   * keyword/filterSelections 卻還是舊來源的，於是同一輪建立的
   * fetchRecommend closure 會把使用者在前一個來源打的關鍵字送去新來源
   * （實測過，log 出現「新 sourceId + 舊 q」）。effect 內的 setState
   * 不會改寫已建立的 closure，requestId guard 也只能丟棄回應、無法收回
   * 已送出的 HTTP。
   *
   * React 會在跑 effect 之前先用新 state 重跑 render，所以 effect 看到的
   * closure 已經是乾淨值 —— 窗口從根本消失，不需要額外的 override 參數或
   * ref，也少掉「先用舊值抓一次、再用新值抓一次」的多餘請求。
   */
  const [paramsSourceId, setParamsSourceId] = useState(sourceId);
  if (paramsSourceId !== sourceId) {
    setParamsSourceId(sourceId);
    setSourceFilters([]);
    setFilterSelections([]);
    setFiltersFailed(false);
    setFiltersLoadedFor('');
    // 關鍵字也要跟著清：換來源後同一個關鍵字的搜尋範圍／分類語意都變了
    setKeyword('');
    /*
     * 分頁面向也屬於舊來源，同樣要清：
     * - page 留著會讓 load-more 帶「新 sourceId + 舊頁碼」去抓
     * - result 留著更糟，append 只 concat 不比對 sourceId（見 fetchRecommend），
     *   新來源的結果會被併進舊來源的清單裡
     * - hasNextPage 留著會讓哨兵在新資料還沒回來前就觸發 load-more
     * 這與 effect 裡「sourceId 變空」那條分支的處理一致。
     */
    setResult({ mangas: [], hasNextPage: false });
    setPage(1);
    setError('');
    /*
     * 一併把 loading 設起來。清空 result 之後，若 loading 還是 false，
     * 這一次 commit 會走進「mangas 為空」那一臂而渲染「這個來源沒有推薦」
     * —— 在我們還沒送出任何請求時就斷言新來源沒有內容。實際把 loading 設
     * true 的是下面那個 effect，但 effect 排在 paint 之後，中間有一個可被
     * 繪製的 frame。「sourceId 變空」的情況由那個 effect 顯式設回 false。
     */
    setLoading(true);
  }

  useEffect(() => {
    if (!sourceId) return;

    let cancelled = false;
    fetch(`/api/manga/filters?sourceId=${encodeURIComponent(sourceId)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `读取来源分类失败（${res.status}）`);
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setSourceFilters(
          Array.isArray(data.filters)
            ? (data.filters as MangaSourceFilterOption[])
            : []
        );
        setFiltersLoadedFor(sourceId);
      })
      .catch(() => {
        if (cancelled) return;
        // 讀取失敗不能偽裝成「這個源沒有分類」
        setFiltersFailed(true);
        setFiltersLoadedFor(sourceId);
      });

    return () => {
      cancelled = true;
    };
  }, [filtersAttempt, sourceId]);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      !(window as any).RUNTIME_CONFIG?.SUWAYOMI_ENABLED
    ) {
      router.replace('/');
    }
  }, [router]);

  useEffect(() => {
    const query = searchParams.get('q')?.trim();
    if (!query) return;

    const params = new URLSearchParams(searchParams.toString());
    router.replace(`/manga/search?${params.toString()}`);
  }, [router, searchParams]);

  useEffect(() => {
    fetch('/api/manga/sources')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        const nextSources = (data.sources || []) as MangaSource[];
        const probe = (data.probe || {}) as Record<
          string,
          MangaSourceProbeSummary
        >;
        setSources(nextSources);
        // 管理員最近一次測試的燈號／延遲，供 picker 顯示
        setSourceProbe(probe);
        const fromUrl = searchParams.get('sourceId') || '';
        if (nextSources.some((source) => source.id === fromUrl)) return;
        /*
         * 沒帶來源（「推薦」分頁、首頁入口）先回到上次離開的列表：這裡只決定來源與
         * 類型，關鍵字／分類／清單／捲動位置由下面的還原 effect 依同一份狀態接回。
         * 沒有可還原的才用最近選過的來源，最後才是避開失敗源的預設。
         */
        let last: URLSearchParams | null = null;
        try {
          const cached = parseMangaBrowseState(
            sessionStorage.getItem(MANGA_BROWSE_STATE_KEY) || ''
          );
          if (cached) {
            last = new URL(cached.listHref, window.location.origin)
              .searchParams;
          }
        } catch {
          // sessionStorage 不可用：當成沒有上次的列表
        }
        const lastSourceId = last?.get('sourceId') || '';
        if (nextSources.some((source) => source.id === lastSourceId)) {
          setSourceId(lastSourceId);
          setRecommendType(
            last?.get('type') === 'LATEST' ? 'LATEST' : 'POPULAR'
          );
          return;
        }
        setSourceId(
          pickDefaultMangaSourceId(
            nextSources,
            probe,
            readRecentMangaSourceIds()
          )
        );
      })
      .catch(() => {
        // 失敗也要結束「載入中」，否則畫面永遠停在骨架
        setSources([]);
        setSourcesFailed(true);
      });
  }, [sourcesAttempt]);

  useEffect(() => {
    getAllMangaShelf()
      .then(setShelf)
      .catch(() => undefined);
    getAllMangaReadRecords()
      .then(setHistory)
      .catch(() => setHistory({}));
    const onShelf = (event: Event) =>
      setShelf((event as CustomEvent<Record<string, MangaShelfItem>>).detail);
    const onHistory = (event: Event) =>
      setHistory(
        (event as CustomEvent<Record<string, MangaReadRecord>>).detail
      );
    window.addEventListener('mangaShelfUpdated', onShelf);
    window.addEventListener('mangaHistoryUpdated', onHistory);
    return () => {
      window.removeEventListener('mangaShelfUpdated', onShelf);
      window.removeEventListener('mangaHistoryUpdated', onHistory);
    };
  }, []);

  const fetchRecommend = useCallback(
    async (nextPage: number, append: boolean) => {
      if (!sourceId) return;

      const requestId = ++recommendRequestRef.current;

      if (append) {
        setLoadingMore(true);
      } else {
        resetChapterSummaryQueue();
        setLoading(true);
        setError('');
      }

      try {
        const params = new URLSearchParams({
          sourceId,
          type: recommendType,
          page: String(nextPage),
        });
        if (filterSelections.length > 0) {
          params.set('filters', JSON.stringify(filterSelections));
        }
        if (keyword) {
          params.set('q', keyword);
        }
        const res = await fetch(`/api/manga/recommend?${params.toString()}`);
        if (recommendRequestRef.current !== requestId) return;

        const data = (await res.json()) as MangaRecommendResult & {
          error?: string;
        };
        if (recommendRequestRef.current !== requestId) return;
        if (!res.ok) throw new Error(data.error || '获取推荐失败');

        setPage(nextPage);
        setResult((prev) => {
          const { mangas, added } = appendUniqueMangas(
            append ? prev.mangas : [],
            data.mangas
          );
          // ponytail: 一整頁都是重複就當成到底 —— 否則哨兵留在視窗內會一路往上游打；
          // 若哪個來源真的整頁重疊又還有後續，再改成連續 N 頁無新項才停。
          return { mangas, hasNextPage: data.hasNextPage && added > 0 };
        });
        /*
         * 成功了就把 error 清掉。append 路徑沒有在開頭清（開頭只清 !append），
         * 留著會讓哨兵在之後真的到底時（hasNextPage 變 false）檢查到殘留的
         * error 而顯示重試按鈕 —— 使用者已經看完所有頁，卻被告知載入失敗，
         * 而且點下去又是「成功但沒有新資料」，永遠看不到「已經到底了」。
         */
        setError('');
      } catch (err) {
        if (recommendRequestRef.current !== requestId) return;
        setError((err as Error).message);
        if (append) {
          /*
           * 「載入更多」失敗必須把 hasNextPage 收掉，否則會無限重打上游。
           *
           * 哨兵 div 在失敗後仍掛在 DOM 且仍在視窗內（失敗不改變版面，
           * 使用者也還停在底部），而 load-more effect 的 deps 含 loadingMore，
           * true→false 會讓它重跑 → disconnect 後重新 observe → observe() 對
           * 正在相交的元素會投遞一次初始 observation → 條件再次成立 → 再次
           * 失敗。錯誤訊息已經顯示給使用者，讓他決定要不要重試，比我們替他
           * 反覆去打漫畫站好。
           */
          setResult((prev) => ({ ...prev, hasNextPage: false }));
        } else {
          setResult({ mangas: [], hasNextPage: false });
        }
      } finally {
        if (recommendRequestRef.current === requestId) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      filterSelections,
      keyword,
      recommendType,
      resetChapterSummaryQueue,
      sourceId,
    ]
  );

  const listHref = useMemo(
    () => mangaHomeHref(sourceId, recommendType),
    [recommendType, sourceId]
  );

  const saveBrowseState = () => {
    // 載入中、空清單或太大就不存；先前離開時存的狀態留著，下次照樣能還原
    if (loading || result.mangas.length === 0 || result.mangas.length > 300)
      return;
    try {
      sessionStorage.setItem(
        MANGA_BROWSE_STATE_KEY,
        JSON.stringify({
          listHref,
          keyword,
          filterSelections,
          page,
          mangas: result.mangas,
          hasNextPage: result.hasNextPage,
          scrollY: document.body.scrollTop,
          savedAt: Date.now(),
        })
      );
    } catch {
      // ignore unavailable or full session storage
    }
  };

  /*
   * 離開列表（點卡片、分頁、任何連結）都記下瀏覽狀態，回來時——包括沒帶來源的
   * 「推薦」——才能接著看。用 layout effect 的 cleanup：卸載當下舊 DOM 還在，
   * body.scrollTop 仍是列表的位置；passive cleanup 跑的時候新頁面已經換上了。
   */
  const saveBrowseStateRef = useRef(saveBrowseState);
  saveBrowseStateRef.current = saveBrowseState;
  useLayoutEffect(() => () => saveBrowseStateRef.current(), []);

  useEffect(() => {
    if (searchParams.get('q')?.trim()) return;
    const currentHref = mangaHomeHref(
      searchParams.get('sourceId') || '',
      searchParams.get('type')?.toUpperCase() === 'LATEST'
        ? 'LATEST'
        : 'POPULAR'
    );
    if (currentHref === listHref) return;
    if (!sourceId && !searchParams.get('sourceId')) return;
    router.replace(listHref, { scroll: false });
  }, [listHref, router, searchParams, sourceId]);

  useEffect(() => {
    let raw: string | null;
    try {
      raw = sessionStorage.getItem(MANGA_BROWSE_STATE_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    if (sources === null) return;

    const cached = parseMangaBrowseState(raw);
    if (
      !cached ||
      cached.listHref !== listHref ||
      !sources.some((source) => source.id === sourceId) ||
      cached.mangas.some((item) => item.sourceId !== sourceId)
    ) {
      sessionStorage.removeItem(MANGA_BROWSE_STATE_KEY);
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      return;
    }

    pendingRestoreRef.current = {
      keyword: cached.keyword,
      filters: cached.filterSelections,
    };
    setKeyword(cached.keyword);
    setFilterSelections(cached.filterSelections);
    setPage(cached.page);
    setResult({
      mangas: cached.mangas,
      hasNextPage: cached.hasNextPage,
    });
    setLoading(false);
    setLoadingMore(false);
    setError('');

    /*
     * 只寫 body.scrollTop：html 固定 100dvh、body 才是捲動容器，root 本來就捲不動。
     * 對 root 寫非 0 的 window.scrollTo／documentElement.scrollTop，iOS 會把這個不可達
     * 的位置原封送給原生捲動層；iOS 27 上從詳情返回後就整頁點不動（仍能捲、仍會載入
     * 更多），只能重開 App。
     *
     * 存下的位置包含列表上方的「接著讀」和榜單切換，兩者都比清單晚到，先捲會整頁偏上。
     * 等它們到齊（或約 1 秒）再捲。
     */
    let attempts = 0;
    let rafId = 0;
    const restoreScroll = () => {
      attempts += 1;
      const body = document.body;
      if (
        (aboveReadyRef.current &&
          body.scrollHeight - body.clientHeight >= cached.scrollY) ||
        attempts > 60
      ) {
        body.scrollTop = cached.scrollY;
        sessionStorage.removeItem(MANGA_BROWSE_STATE_KEY);
        return;
      }
      rafId = window.requestAnimationFrame(restoreScroll);
    };
    rafId = window.requestAnimationFrame(restoreScroll);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [listHref, sourceId, sources]);

  useEffect(() => {
    if (sources === null) return;
    if (pendingRestoreRef.current) {
      if (
        keyword === pendingRestoreRef.current.keyword &&
        filterSelections === pendingRestoreRef.current.filters
      ) {
        pendingRestoreRef.current = null;
      }
      return;
    }
    recommendRequestRef.current += 1;
    if (!sourceId) {
      resetChapterSummaryQueue();
      setResult({ mangas: [], hasNextPage: false });
      setPage(1);
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    void fetchRecommend(1, false);
  }, [fetchRecommend, resetChapterSummaryQueue, sourceId, sources]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          result.hasNextPage &&
          !loading &&
          !loadingMore
        ) {
          void fetchRecommend(page + 1, true);
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [fetchRecommend, loading, loadingMore, page, result.hasNextPage]);

  // 本日／本週／本月：從這個來源自帶的 filter 推出來，套用時就是一組 filterSelections
  const hotWindows = useMemo(
    () => findMangaHotWindows(sourceFilters),
    [sourceFilters]
  );
  const activeHotWindow = useMemo(
    () => matchMangaHotWindow(hotWindows, filterSelections),
    [filterSelections, hotWindows]
  );

  const source = sources?.find((item) => item.id === sourceId);
  const sourceName = source ? mangaSourceName(source) : '這個來源';
  // 套了關鍵字或篩選時，熱門和最新先不能切：整段換成「篩選結果」，清掉就回來
  const filtered =
    keyword !== '' || (filterSelections.length > 0 && !activeHotWindow);
  const conditions = filtered
    ? listMangaConditions(sourceFilters, filterSelections)
    : [];
  const conditionCount = conditions.length + (keyword ? 1 : 0);

  const resumes = useMemo(
    () =>
      Object.entries(history ?? {})
        .sort(([, a], [, b]) => b.saveTime - a.saveTime)
        .slice(0, RESUME_LIMIT),
    [history]
  );

  const failure = error ? explainRecommendError(error) : null;
  const changeSource = (
    <Btn icon={Library} onClick={() => setPanel('source')}>
      換個來源
    </Btn>
  );
  const sourceSelect = (
    <MangaSourceSelect
      label='來源'
      value={source ? sourceName : '選一個'}
      onClick={() => setPanel('source')}
    />
  );
  const filterButton = (
    <Btn icon={SlidersHorizontal} onClick={() => setPanel('filter')}>
      {['篩選', conditionCount || ''].join('　').trim()}
    </Btn>
  );

  const list = (
    <>
      {/* 換來源、篩選、載入下一頁後焦點不動，靠這裡把結果念出來 */}
      <p role='status' className='ui-vh'>
        {loading
          ? '正在找漫畫'
          : loadingMore
          ? '正在載入更多漫畫'
          : result.mangas.length > 0
          ? `已經列出 ${result.mangas.length} 部漫畫`
          : ''}
      </p>
      {loading || sources === null ? (
        <Skel count={12} />
      ) : result.mangas.length > 0 ? (
        <>
          <div className='ui-grid'>
            {result.mangas.map((item) => {
              const key = `${item.sourceId}+${item.id}`;
              return (
                <div
                  key={key}
                  ref={(element) => observeChapterSummary(element, item)}
                >
                  <Poster
                    name={item.title}
                    src={item.cover}
                    meta={formatMangaChapterLine(item)}
                    flag={shelf[key] && '已在書架'}
                    href={buildMangaDetailHref({
                      mangaId: item.id,
                      sourceId: item.sourceId,
                      title: item.title,
                      cover: item.cover,
                      sourceName: item.sourceName,
                      description: item.description,
                      author: item.author,
                      status: item.status,
                      returnTo: listHref,
                    })}
                  />
                </div>
              );
            })}
          </div>
          {/*
           * 載入失敗時不能說「已經到底了」，也不能叫人重新整理：關鍵字和篩選不在網址裡，
           * 一重整就沒了。observer 只看 hasNextPage（失敗時已收成 false），
           * 所以這顆按鈕不會變成一直重打。
           */}
          <div ref={loadMoreRef} className='ui-mg-more'>
            {result.hasNextPage || loadingMore ? (
              <Skel count={6} />
            ) : failure ? (
              <Note
                kind='bad'
                title='後面的沒有載入'
                acts={
                  <Btn
                    icon={RefreshCw}
                    onClick={() => void fetchRecommend(page + 1, true)}
                  >
                    再載入一次
                  </Btn>
                }
              >
                前面這些還在，不用從頭來。
              </Note>
            ) : (
              <p className='ui-dim ui-mg-end'>已經到底了</p>
            )}
          </div>
        </>
      ) : failure ? (
        <Empty
          icon={CloudOff}
          title={failure.setup ? '這個來源還不能用' : '這個來源現在讀不到'}
          acts={
            <>
              {failure.setup ? (
                features.admin && (
                  <Btn kind='p' icon={Settings} href='/admin?s=manga&p=sources'>
                    去設定
                  </Btn>
                )
              ) : (
                <Btn
                  kind='p'
                  icon={RefreshCw}
                  onClick={() => void fetchRecommend(1, false)}
                >
                  再試一次
                </Btn>
              )}
              {changeSource}
            </>
          }
        >
          {failure.setup && !features.admin
            ? '要等管理員設定好，先換個來源看看。'
            : failure.reason}
        </Empty>
      ) : filtered ? (
        <Empty
          icon={SlidersHorizontal}
          title='沒有符合的漫畫'
          acts={
            <Btn icon={SlidersHorizontal} onClick={() => setPanel('filter')}>
              改條件
            </Btn>
          }
        >
          少選幾個條件，或換個來源看看。
        </Empty>
      ) : (
        <Empty
          icon={Library}
          title={sourceId ? '這個來源沒有推薦' : '先選一個來源'}
          acts={changeSource}
        >
          {sourceId && '換個來源，或用上面的搜尋找書名。'}
        </Empty>
      )}
    </>
  );

  return (
    <MangaFrame>
      {!filtered && resumes.length > 0 && (
        <Sec title='接著讀' more='/manga/history'>
          <Rail>
            {resumes.map(([key, record]) => (
              <Reading
                key={key}
                name={record.title}
                src={record.cover}
                meta={`看到${getMangaChapterLabel(record.chapterName)}`}
                // 在書架上就知道最新第幾話，畫整部的進度；不然畫這一話看到哪
                progress={
                  mangaReadRatio(
                    record.chapterName,
                    shelf[key]?.latestChapterName
                  ) ?? (record.pageIndex + 1) / Math.max(record.pageCount, 1)
                }
                href={buildMangaReadHref({
                  mangaId: record.mangaId,
                  sourceId: record.sourceId,
                  chapterId: record.chapterId,
                  title: record.title,
                  cover: record.cover,
                  sourceName: record.sourceName,
                  chapterName: record.chapterName,
                  returnTo: listHref,
                  startAt: 'resume',
                })}
              />
            ))}
          </Rail>
        </Sec>
      )}

      {sources?.length === 0 ? (
        <>
          <MangaSafeModeNotice />
          {sourcesFailed ? (
            <Empty
              icon={CloudOff}
              title='漫畫來源讀不到'
              acts={
                <Btn
                  kind='p'
                  icon={RefreshCw}
                  onClick={() => {
                    setSourcesFailed(false);
                    setSources(null);
                    setSourcesAttempt((attempt) => attempt + 1);
                  }}
                >
                  再試一次
                </Btn>
              }
            >
              看看網路是不是斷了。書架和紀錄還是可以看。
            </Empty>
          ) : (
            <Empty
              icon={Library}
              title='還沒有可以看的來源'
              acts={
                features.admin && (
                  <Btn kind='p' icon={Settings} href='/admin?s=manga&p=sources'>
                    去打開來源
                  </Btn>
                )
              }
            >
              {features.admin
                ? '到管理來源打開幾個，這裡就會有漫畫。'
                : '請管理員打開幾個漫畫來源。'}
            </Empty>
          )}
        </>
      ) : filtered ? (
        <Sec
          title='篩選結果'
          extra={
            <Btn
              kind='q'
              onClick={() => {
                setKeyword('');
                setFilterSelections([]);
              }}
            >
              清除，回到{recommendType === 'LATEST' ? '最新' : '熱門'}
            </Btn>
          }
        >
          <ScrollRow className='ui-mg-gap'>
            {sourceSelect}
            {filterButton}
            {keyword && (
              <Chip
                on
                icon={X}
                aria-label={`拿掉「${keyword}」`}
                onClick={() => setKeyword('')}
              >
                「{keyword}」
              </Chip>
            )}
            {conditions.map(({ filter, position, name }) => (
              <Chip
                key={`${filter.position}-${filter.kind}-${
                  'innerPosition' in filter ? filter.innerPosition : ''
                }-${position}`}
                on
                icon={X}
                aria-label={`拿掉「${name}」`}
                onClick={() =>
                  setFilterSelections((prev) =>
                    toggleMangaFilter(prev, filter, position)
                  )
                }
              >
                {name}
              </Chip>
            ))}
          </ScrollRow>
          {list}
        </Sec>
      ) : (
        <section className='ui-sec'>
          <div className='ui-sec-h ui-mh'>
            <h2>找新漫畫</h2>
            <Tabs
              seg
              label='榜單'
              items={[
                { value: 'POPULAR', label: '熱門' },
                ...(Object.keys(MANGA_HOT_WINDOW_LABELS) as MangaHotWindow[])
                  .filter((key) => hotWindows[key])
                  .map((key) => ({
                    value: key,
                    label: MANGA_HOT_WINDOW_LABELS[key],
                  })),
                { value: 'LATEST', label: '最新' },
              ]}
              value={activeHotWindow ?? recommendType}
              onChange={(value) => {
                const windowSelections = hotWindows[value as MangaHotWindow];
                if (windowSelections) {
                  setFilterSelections(windowSelections);
                  setRecommendType('POPULAR');
                  return;
                }
                // 從本日／本週切回熱門最新：那就是一組篩選，要一起清掉
                if (activeHotWindow) setFilterSelections([]);
                setRecommendType(value as MangaRecommendType);
              }}
            />
            <div className='ui-mf'>
              {sourceSelect}
              {filterButton}
            </div>
          </div>
          {list}
        </section>
      )}

      {panel === 'source' && sources && (
        <MangaSourcePicker
          sources={sources}
          value={sourceId}
          probe={sourceProbe}
          onChange={(picked) => {
            setPanel(null);
            if (picked.id === sourceId) return;
            setSourceId(picked.id);
            toast(`已換成${spaced(mangaSourceName(picked))}`);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'filter' && (
        <MangaFilterSheet
          sourceName={sourceName}
          filters={filtersLoadedFor === sourceId ? sourceFilters : null}
          error={filtersFailed}
          onRetry={() => {
            setFiltersFailed(false);
            setFiltersLoadedFor('');
            setFiltersAttempt((attempt) => attempt + 1);
          }}
          keyword={keyword}
          selections={filterSelections}
          onApply={(nextKeyword, nextSelections) => {
            setPanel(null);
            setKeyword(nextKeyword);
            setFilterSelections(nextSelections);
          }}
          onClose={() => setPanel(null)}
        />
      )}
    </MangaFrame>
  );
}
