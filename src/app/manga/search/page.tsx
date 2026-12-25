'use client';

import clsx from 'clsx';
import {
  CircleStop,
  CloudOff,
  RefreshCw,
  Search,
  SearchX,
  Square,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type ReactNode,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import {
  type MangaChapterSummary,
  type MangaSearchFailure,
  type MangaSourceProbeSummary,
  isAllMangaSourcesFailed,
  MangaSearchItem,
  MangaShelfItem,
  MangaSource,
} from '@/lib/manga.types';
import { shortSourceName } from '@/lib/manga-alternative';
import { MANGA_SEARCH_STATE_KEY } from '@/lib/manga-browse-state';
import { buildMangaDetailHref } from '@/lib/manga-reader';
import {
  type MangaCreatorFilter,
  type MangaCreatorRole,
  type MangaResultSort,
  type MangaResultView,
  type MangaSearchBatch,
  type MangaWork,
  buildSourceBuckets,
  formatMangaChapterLine,
  groupResultsBySource,
  groupResultsByTitle,
  MANGA_RESULT_RENDER_PAGE_SIZE,
  mangaVersionKey,
  planMangaSearchBatches,
  selectVisibleResults,
  sortMangaWorks,
} from '@/lib/manga-search-view';
import { toMangaShelfItem } from '@/lib/manga-shelf';
import {
  type MangaSourceHealth,
  type MangaSourceHealthEntry,
  formatMangaSearchStatus,
  readMangaSourceHealth,
  recordMangaSourceHealth,
} from '@/lib/manga-source-health';
import { useMangaChapterSummaryQueue } from '@/hooks/useMangaChapterSummaryQueue';
import { useMangaShelf } from '@/hooks/useMangaShelf';

import MangaFrame from '@/components/manga/MangaFrame';
import MangaParts from '@/components/manga/MangaParts';
import MangaResultTools, {
  MANGA_RESULT_VIEWS,
} from '@/components/manga/MangaResultTools';
import MangaSearchStart from '@/components/manga/MangaSearchStart';
import {
  mangaSourceName,
  MangaSourceSelect,
} from '@/components/manga/MangaSourceFinder';
import MangaSourceMultiPicker from '@/components/manga/MangaSourceMultiPicker';
import MangaVersionSheet from '@/components/manga/MangaVersionSheet';
import {
  Bar,
  Btn,
  Empty,
  Note,
  Poster,
  SearchBox,
  Sec,
  Skel,
} from '@/components/ui';

const MANGA_SOURCE_PLAN_TIMEOUT_MS = 3000;

const RESULT_VIEW_KEY = 'mangaSearchView';
/** 上次勾了哪些來源；空的就是全部 */
const SCOPE_KEY = 'mangaSearchSources';
const NO_SHELF: Record<string, MangaShelfItem> = {};
const FAILED_PREVIEW = 3;

const splitIds = (value: string) =>
  value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

/** 這台裝置上次選的排法；沒選過就同名合併 */
function readResultView(): MangaResultView {
  try {
    const saved = localStorage.getItem(RESULT_VIEW_KEY);
    return (
      MANGA_RESULT_VIEWS.find(({ value }) => value === saved)?.value ?? 'merge'
    );
  } catch {
    return 'merge';
  }
}

/*
 * 失敗來源的形狀直接沿用後端的 MangaSearchFailure，不在這裡另立一份。
 *
 * 先前這裡自訂了一個同名同形的 interface，其中 timedOut 寫成 optional ——
 * 而後端當時根本沒有這個欄位，於是「含 N 个超时」恆為 0 而 tsc 全綠。
 * 共用同一個型別才會讓兩端漂移編不過。
 */

/**
 * 一個批次的結束方式。
 *
 * 序列批次必須能分辨三件事，否則會出現「停止後又發下一批」或「連線斷了卻
 * 當成這批沒有結果」：
 *   - complete：這批正常收尾，可以接著發下一批
 *   - error：傳輸層或伺服器層失敗，後續批次一律不發
 *   - aborted：使用者按停止或發起了新搜尋，這條路徑不碰任何畫面狀態
 */
type MangaSearchBatchOutcome =
  | {
      kind: 'complete';
      /** 這批實際查了幾顆來源（伺服器可能因政策砍掉幾顆） */
      attempted: number;
      failedCount: number;
      firstFailure?: MangaSearchFailure;
    }
  | { kind: 'error'; message: string }
  | { kind: 'aborted' };

/** 兩條路徑（SSE／REST）的失敗來源要收斂成同一個形狀才能混在一份清單裡 */
function normalizeFailure(raw: {
  sourceId?: unknown;
  sourceName?: unknown;
  error?: unknown;
  timedOut?: unknown;
}): MangaSearchFailure {
  return {
    sourceId: String(raw.sourceId || ''),
    sourceName: String(raw.sourceName || raw.sourceId || '不知名的來源'),
    error: String(raw.error || '沒有說明原因')
      .split('\n')[0]
      .slice(0, 160),
    timedOut: raw.timedOut === true,
  };
}

/**
 * 一批要送出的 query string，SSE 與 REST 共用。
 *
 * `sourceIds: null` 是「交給伺服器挑預設來源」，不帶這個參數；空陣列則是
 * 規劃不出任何來源，回 null 讓呼叫端當成錯誤 —— 送出去會被伺服器誤當成
 * 前者，整批改用預設來源重查一次。
 */
function buildBatchParams(
  keyword: string,
  batch: MangaSearchBatch
): URLSearchParams | null {
  const sourceIds = batch.sourceIds;
  if (sourceIds?.length === 0) return null;
  const params = new URLSearchParams({ q: keyword });
  if (sourceIds) params.set('sourceIds', sourceIds.join(','));
  return params;
}

/** 連不上的原因換成看得懂的話；認不得的照來源說的寫 */
function failureReason({ error, timedOut }: MangaSearchFailure): string {
  if (timedOut) return '等太久沒有回應';
  const status = /HTTP\D{0,12}(\d{3})/i.exec(error)?.[1];
  if (status === '401' || status === '403') return '被來源的網站擋下';
  if (status?.startsWith('5')) return '來源的網站出問題了';
  return error;
}

export default function MangaSearchPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('q')?.trim() || '';
  const urlSourceId =
    searchParams.get('sourceIds') || searchParams.get('sourceId') || '';
  const urlCreator = searchParams.get('creator')?.trim() || '';
  /** 「换源」帶進來的，這一次固定全部列出 */
  const urlListAll = searchParams.get('view') === 'all';
  const rawCreatorRole = searchParams.get('creatorRole');
  const urlCreatorRole: MangaCreatorRole | undefined =
    rawCreatorRole === 'author' || rawCreatorRole === 'artist'
      ? rawCreatorRole
      : undefined;

  const [query, setQuery] = useState('');
  const [sources, setSources] = useState<MangaSource[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [results, setResults] = useState<MangaSearchItem[]>([]);
  const { shelf, put, remove } = useMangaShelf();
  /** 這一頁移出過的收藏：誤按後再收藏回來時，最愛與閱讀進度不能不見 */
  const removedShelfRef = useRef<Record<string, MangaShelfItem>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ title: string; text: string } | null>(
    null
  );
  const [hasSearched, setHasSearched] = useState(false);
  /** 上次找的關鍵字和範圍，放在起始頁讓人一按再找 */
  const [last, setLast] = useState<{ query: string; sourceId: string } | null>(
    null
  );
  const [picking, setPicking] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  /**
   * 讓「停止」能立刻解掉正在 await 的那一批（SSE 與非流式共用）。
   *
   * 不能只靠 `EventSource.close()` 觸發 onerror —— 規範上 close() 不派送
   * 任何事件，那條路徑上批次迴圈會永遠停在 await，後續批次雖然不會發出，
   * 但整個搜尋流程也永遠收不了尾。
   */
  const abortBatchRef = useRef<(() => void) | null>(null);
  /**
   * 批次規劃需要的來源清單／探測結果／上限。
   *
   * 刻意放在 ref 而不是讓 performSearch 依賴同名 state：來源 API 會更新
   * setSources，搜尋收尾會更新 setSourceHealth；任一變成 callback dependency
   * 都會讓 URL effect 對同一組條件重新搜尋。
   */
  const searchPlanRef = useRef<{
    sources: MangaSource[];
    probe: Record<string, MangaSourceProbeSummary>;
    maxSources?: number;
  }>({ sources: [], probe: {} });
  /**
   * 每次搜尋單調遞增。不可用 `sourceId::query` 當識別：對同一組條件
   * 重新搜尋時新舊 generation 的 key 相同，舊流殘留的 message/error
   * 會通過檢查，把新搜尋誤報成「連線中斷」並關掉新流。
   */
  const searchGenerationRef = useRef(0);
  const pendingResultsRef = useRef<MangaSearchItem[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const [totalSources, setTotalSources] = useState(0);
  const [completedSources, setCompletedSources] = useState(0);
  /** 使用者按了停止：不是錯誤，畫面要留著已完成的部分結果 */
  const [stopped, setStopped] = useState(false);
  const [sourceHealth, setSourceHealth] = useState<
    Record<string, MangaSourceHealth>
  >({});
  const [sourceProbe, setSourceProbe] = useState<
    Record<string, MangaSourceProbeSummary>
  >({});
  const pendingHealthRef = useRef<MangaSourceHealthEntry[]>([]);
  const [maxSources, setMaxSources] = useState<number | undefined>(undefined);
  const [failedSources, setFailedSources] = useState<MangaSearchFailure[]>([]);
  /**
   * 來源清單是否已經取回（成功或失敗都算）。
   *
   * URL 帶著 q 進站時要等這一步才開始搜尋：有授權後的來源清單與 probe
   * 才能排序；清單不可用時，performSearch 再依是否明確選源安全退回。
   */
  const [sourcesReady, setSourcesReady] = useState(false);
  /** 空陣列 = 不篩選（顯示全部來源的結果） */
  const [sourceFilter, setSourceFilter] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<MangaResultSort>('relevance');
  /** 目前這批結果對應的關鍵字；relevance 排序拿它比對，不用輸入框的即時值 */
  const [searchedQuery, setSearchedQuery] = useState('');
  const [resultView, setResultView] = useState<MangaResultView>('merge');
  /** 書名轉簡體用的轉換器；還沒載好之前是 null */
  const [toSimplified, setToSimplified] = useState<
    ((text: string) => string) | null
  >(null);
  /** 這次搜尋裡每部作品的卡片用哪個版本（規則見 groupResultsByTitle） */
  const leadKeysRef = useRef(new Map<string, string>());
  /** 來源清單開著的那部作品 */
  const [openWorkKey, setOpenWorkKey] = useState<string | null>(null);
  const [showFailedDetail, setShowFailedDetail] = useState(false);
  /** 實際 render 的卡片數上限；資料 state 仍保留全部結果 */
  const [renderLimit, setRenderLimit] = useState(MANGA_RESULT_RENDER_PAGE_SIZE);
  const applySummaries = (summaries: Record<string, MangaChapterSummary>) => {
    setResults((prev) =>
      prev.map((item) => {
        const summary = summaries[mangaVersionKey(item)];
        return summary
          ? {
              ...item,
              latestChapterCount: summary.count,
              latestChapterName: summary.latestName,
              // 來源清單與卡片佇列可能先後回同一本；晚到的沒帶頁數時別蓋掉已補到的
              singleChapter: summary.single && {
                ...summary.single,
                pageCount:
                  summary.single.pageCount ??
                  (item.singleChapter?.id === summary.single.id
                    ? item.singleChapter.pageCount
                    : undefined),
              },
            }
          : item;
      })
    );
  };
  const { observe: observeChapterSummary, reset: resetChapterSummaryQueue } =
    useMangaChapterSummaryQueue({
      onSummaries: applySummaries,
      onPageCount: (key, pageCount) => {
        setResults((prev) =>
          prev.map((item) =>
            `${item.sourceId}+${item.id}` === key && item.singleChapter
              ? { ...item, singleChapter: { ...item.singleChapter, pageCount } }
              : item
          )
        );
      },
    });

  useEffect(() => {
    setSourceHealth(readMangaSourceHealth());
  }, []);

  useEffect(() => {
    setResultView(urlListAll ? 'all' : readResultView());
  }, [urlListAll, urlQuery]);

  useEffect(() => {
    if (resultView !== 'merge') return;
    // 載不到就照原文比對，簡繁分成兩張卡，不擋住結果
    void loadTraditionalToSimplifiedConverter().then((converter) =>
      setToSimplified(() => converter ?? ((text: string) => text))
    );
  }, [resultView]);

  const changeResultView = (view: MangaResultView) => {
    setResultView(view);
    try {
      localStorage.setItem(RESULT_VIEW_KEY, view);
    } catch {
      // 記不住就下次再選
    }
  };

  /**
   * 搜尋結果**不做客戶端持久化快取**。
   *
   * 先前有兩個 sessionStorage store（結果快取與整份 search state）存的都是
   * 「經過伺服器授權才拿到的內容」，key 只有來源與關鍵字。於是停用來源後、
   * 撤銷漫畫權限後、或同一分頁登出 A 換 B，舊結果都會在任何 API 授權檢查
   * **之前**被重播出來。
   *
   * 這件事無法用 key 修好：加使用者名稱擋不住「同一人、來源剛被停用」；
   * 加政策版本也只在頁面載入時取一次；改成「先畫快取再打 API 覆蓋」則會
   * 短暫顯示剛被封鎖的內容 —— 對成人來源屏蔽而言那已經是繞過。
   *
   * 所以只保留「關鍵字與來源選擇」這類非授權的 UI 狀態。搜尋結果一律由
   * 授權後的 API 取得，SSE 再逐批、逐來源回傳。
   */
  const saveSearchState = useCallback(
    (nextState: { query: string; sourceId: string }) => {
      if (typeof window === 'undefined') return;
      try {
        sessionStorage.setItem(
          MANGA_SEARCH_STATE_KEY,
          JSON.stringify({
            query: nextState.query,
            sourceId: nextState.sourceId,
          })
        );
      } catch {
        // ignore session cache failures
      }
    },
    []
  );

  const restoreSearchState = useCallback(() => {
    if (typeof window === 'undefined') return null;
    try {
      const cached = sessionStorage.getItem(MANGA_SEARCH_STATE_KEY);
      if (!cached) return null;
      const parsed = JSON.parse(cached) as {
        query?: string;
        sourceId?: string;
      };
      return parsed.query
        ? { query: parsed.query, sourceId: parsed.sourceId || '' }
        : null;
    } catch {
      return null;
    }
  }, []);

  const readFluidSearchSetting = useCallback(() => {
    if (typeof window === 'undefined') return true;
    try {
      const savedFluidSearch = localStorage.getItem('fluidSearch');
      if (savedFluidSearch !== null)
        return JSON.parse(savedFluidSearch) !== false;
    } catch {
      // ignore invalid localStorage values
    }
    return (window as any).RUNTIME_CONFIG?.FLUID_SEARCH !== false;
  }, []);

  const closeEventSource = useCallback(() => {
    if (eventSourceRef.current) {
      try {
        eventSourceRef.current.close();
      } catch {
        // ignore close failures
      }
      eventSourceRef.current = null;
    }
  }, []);

  const clearPendingResults = useCallback(() => {
    pendingResultsRef.current = [];
    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  /** 立刻清空 buffer；一般更新用 transition，停止操作則同步顯示已取得的結果 */
  const flushPendingResults = useCallback((urgent = false) => {
    const toAppend = pendingResultsRef.current;
    pendingResultsRef.current = [];
    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (toAppend.length === 0) return;
    const append = () => setResults((prev) => prev.concat(toAppend));
    if (urgent) {
      append();
    } else {
      startTransition(append);
    }
  }, []);

  const appendBufferedResults = useCallback(
    (nextResults: MangaSearchItem[]) => {
      if (nextResults.length === 0) return;
      pendingResultsRef.current.push(...nextResults);
      if (!flushTimerRef.current) {
        flushTimerRef.current = window.setTimeout(() => {
          flushTimerRef.current = null;
          flushPendingResults();
        }, 80);
      }
    },
    [flushPendingResults]
  );

  /**
   * 同步取走並落盤已完成來源的速度量測。cleanup 只需持久化，不應再 setState；
   * 一般收尾再用 flushPendingHealth 同步畫面的狀態標記。
   */
  const persistPendingHealth = useCallback(() => {
    const measured = pendingHealthRef.current;
    pendingHealthRef.current = [];
    return measured.length > 0 ? recordMangaSourceHealth(measured) : null;
  }, []);

  const flushPendingHealth = useCallback(() => {
    const next = persistPendingHealth();
    if (next) setSourceHealth(next);
  }, [persistPendingHealth]);

  /**
   * 作廢目前這一輪搜尋。
   *
   * generation 遞增讓晚到的 SSE message 與 fetch resolve 全部失效，也讓
   * 批次迴圈在下一個檢查點退出 —— 尚未開始的批次因此完全不會發出請求。
   * 遞增必須排在中止之前：反過來的話舊流的中斷會被當成「這一次」的連線失敗。
   *
   * 最後一步是主動解掉停在 await 的那一批：`EventSource.close()` 規範上
   * 不派送任何事件，光關連線那個 promise 永遠不會 resolve。
   */
  const cancelActiveSearch = useCallback(() => {
    searchGenerationRef.current += 1;
    closeEventSource();
    const abortBatch = abortBatchRef.current;
    abortBatchRef.current = null;
    abortBatch?.();
  }, [closeEventSource]);

  /**
   * 使用者按下停止。
   *
   * 已經回來的結果與量測都留著：停止是「不要再等了」，不是「取消這次搜尋」。
   */
  const stopSearch = useCallback(() => {
    if (!loading) return;
    cancelActiveSearch();
    flushPendingResults(true);
    flushPendingHealth();
    setLoading(false);
    setStopped(true);
  }, [cancelActiveSearch, flushPendingHealth, flushPendingResults, loading]);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(
      () => controller.abort(),
      MANGA_SOURCE_PLAN_TIMEOUT_MS
    );

    fetch('/api/manga/sources', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('來源清單讀不到');
        return res.json();
      })
      .then((data) => {
        const nextSources: MangaSource[] = Array.isArray(data.sources)
          ? data.sources
          : [];
        const nextProbe: Record<string, MangaSourceProbeSummary> =
          data.probe || {};
        const nextMaxSources =
          typeof data.maxSources === 'number' && data.maxSources > 0
            ? data.maxSources
            : undefined;
        searchPlanRef.current = {
          sources: nextSources,
          probe: nextProbe,
          maxSources: nextMaxSources,
        };
        setSources(nextSources);
        setSourceProbe(nextProbe);
        if (nextMaxSources) setMaxSources(nextMaxSources);
      })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timeout);
        if (!disposed) setSourcesReady(true);
      });

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
      persistPendingHealth();
      cancelActiveSearch();
      clearPendingResults();
    };
  }, [cancelActiveSearch, clearPendingResults, persistPendingHealth]);

  /**
   * 跑一批 SSE 搜尋。
   *
   * payload 裡的 completedSources／totalSources 都是**批內**計數，絕不能
   * 直接寫進全域 state —— 那會讓「找過 7/12 個來源」在每批開頭歸零成 0/5。
   * 全域進度一律用累加。
   */
  const runFluidBatch = useCallback(
    (keyword: string, batch: MangaSearchBatch, generation: number) =>
      new Promise<MangaSearchBatchOutcome>((resolve) => {
        const params = buildBatchParams(keyword, batch);
        if (!params) {
          resolve({ kind: 'error', message: '沒有可以找的來源。' });
          return;
        }
        const trackTotalFromResponse = batch.total === 'server';
        let settled = false;
        let batchFailures = 0;
        let firstFailure: MangaSearchFailure | undefined;
        const finish = (outcome: MangaSearchBatchOutcome) => {
          if (settled) return;
          settled = true;
          // 只清掉自己掛上的 hook：晚到的 onerror 不可把新一批的停止鉤子抹掉
          if (abortBatchRef.current === abortHook) abortBatchRef.current = null;
          closeEventSource();
          resolve(outcome);
        };
        const abortHook = () => finish({ kind: 'aborted' });
        abortBatchRef.current = abortHook;

        const es = new EventSource(`/api/manga/search/ws?${params.toString()}`);
        eventSourceRef.current = es;

        es.onmessage = (event) => {
          if (!event.data) return;
          if (searchGenerationRef.current !== generation) {
            finish({ kind: 'aborted' });
            return;
          }
          try {
            const payload = JSON.parse(event.data);
            switch (payload.type) {
              case 'start':
                // 只有「規劃不出批次」時才靠串流回報總數，否則分母是計畫值
                if (trackTotalFromResponse) {
                  setTotalSources((prev) => prev + (payload.totalSources || 0));
                }
                break;
              case 'source_result':
                setCompletedSources((prev) => prev + 1);
                pendingHealthRef.current.push({
                  sourceId: String(payload.sourceId || ''),
                  elapsedMs:
                    typeof payload.elapsedMs === 'number'
                      ? payload.elapsedMs
                      : undefined,
                  failed: false,
                });
                if (
                  Array.isArray(payload.results) &&
                  payload.results.length > 0
                ) {
                  appendBufferedResults(payload.results as MangaSearchItem[]);
                }
                break;
              case 'source_error': {
                setCompletedSources((prev) => prev + 1);
                batchFailures += 1;
                pendingHealthRef.current.push({
                  sourceId: String(payload.sourceId || ''),
                  failed: true,
                  timedOut: payload.timedOut === true,
                });
                const failure = normalizeFailure(payload);
                if (!firstFailure) firstFailure = failure;
                // 單顆來源失敗只累積，後續批次照發
                setFailedSources((prev) => [...prev, failure]);
                break;
              }
              case 'error':
                finish({
                  kind: 'error',
                  message: payload.error || '伺服器沒有說明原因。',
                });
                break;
              case 'complete': {
                const failedCount = Array.isArray(payload.failedSources)
                  ? payload.failedSources.length
                  : batchFailures;
                const reportedAttempted =
                  typeof payload.totalSources === 'number'
                    ? payload.totalSources
                    : batch.sourceIds?.length || 0;
                const attempted = Math.max(reportedAttempted, failedCount);
                finish({
                  kind: 'complete',
                  attempted,
                  failedCount,
                  firstFailure,
                });
                break;
              }
            }
          } catch {
            // ignore malformed SSE payloads
          }
        };

        es.onerror = () => {
          if (settled) return;
          if (searchGenerationRef.current !== generation) {
            finish({ kind: 'aborted' });
            return;
          }
          // 連線層失敗（401、代理中斷、串流提前結束）不可偽裝成「沒有結果」
          finish({
            kind: 'error',
            message: '找到一半連線斷了，結果可能少了幾部。',
          });
        };
      }),
    [appendBufferedResults, closeEventSource]
  );

  /** 非流式路徑的一批；用 AbortController 讓停止與新搜尋能真的掐掉請求 */
  const runRestBatch = useCallback(
    async (
      keyword: string,
      batch: MangaSearchBatch,
      generation: number
    ): Promise<MangaSearchBatchOutcome> => {
      const params = buildBatchParams(keyword, batch);
      if (!params) {
        return { kind: 'error', message: '沒有可以找的來源。' };
      }
      const trackTotalFromResponse = batch.total === 'server';
      const controller = new AbortController();
      const abortHook = () => controller.abort();
      abortBatchRef.current = abortHook;

      try {
        const res = await fetch(`/api/manga/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (searchGenerationRef.current !== generation)
          return { kind: 'aborted' };
        if (!res.ok) throw new Error(data.error || '伺服器沒有說明原因。');

        // 失敗來源要留給畫面，兩條路徑的可見度要一致
        const failures: MangaSearchFailure[] = Array.isArray(data.failedSources)
          ? (data.failedSources as MangaSearchFailure[]).map(normalizeFailure)
          : [];
        const reportedAttempted =
          typeof data.attemptedSources === 'number'
            ? data.attemptedSources
            : batch.sourceIds?.length || 1;
        const attempted = Math.max(reportedAttempted, failures.length);

        if (trackTotalFromResponse) setTotalSources((prev) => prev + attempted);
        setCompletedSources((prev) => prev + attempted);
        if (failures.length > 0) {
          setFailedSources((prev) => prev.concat(failures));
        }
        // 非流式路徑同樣要累積來源健康度，否則關閉流式搜尋後速度標記永遠不更新
        if (Array.isArray(data.measurements) && data.measurements.length > 0) {
          pendingHealthRef.current.push(...data.measurements);
        }
        // 逐批 append（不是覆蓋）：前面批次的結果要留在畫面上
        if (Array.isArray(data.results) && data.results.length > 0) {
          appendBufferedResults(data.results as MangaSearchItem[]);
        }
        return {
          kind: 'complete',
          attempted,
          failedCount: failures.length,
          firstFailure: failures[0],
        };
      } catch (err) {
        if (
          controller.signal.aborted ||
          searchGenerationRef.current !== generation
        ) {
          return { kind: 'aborted' };
        }
        return {
          kind: 'error',
          message: (err as Error).message || '伺服器沒有說明原因。',
        };
      } finally {
        // 只清掉自己掛上的 hook（見 runFluidBatch 的同一條理由）
        if (abortBatchRef.current === abortHook) abortBatchRef.current = null;
      }
    },
    [appendBufferedResults]
  );

  const performSearch = useCallback(
    async (keyword: string, selectedSourceId: string) => {
      const trimmedQuery = keyword.trim();
      if (!trimmedQuery) return;
      const normalizedSourceId = selectedSourceId || '';

      // 新搜尋不重播舊結果，但上一輪已完成來源的速度量測仍然有效；先同步
      // 落盤，再關 transport，緊接著的排序即可使用這批最新資料。
      flushPendingHealth();
      cancelActiveSearch();
      clearPendingResults();
      const generation = searchGenerationRef.current;

      setLoading(true);
      setStopped(false);
      setError(null);
      setHasSearched(true);
      setTotalSources(0);
      setCompletedSources(0);
      setFailedSources([]);
      setShowFailedDetail(false);
      // 分段展開的位置跟著這次搜尋重來
      setRenderLimit(MANGA_RESULT_RENDER_PAGE_SIZE);
      /*
       * 來源篩選也要清：上一次搜尋選的來源在這次可能根本沒有結果，
       * 留著會讓畫面看起來「什麼都沒搜到」。排序與分組是使用者的顯示
       * 偏好，跨搜尋保留。
       */
      setSourceFilter([]);
      leadKeysRef.current.clear();
      setOpenWorkKey(null);

      // 結果一律重新向伺服器取得。不從本地快取先畫 ——
      // 那會讓剛被停用的來源內容短暫顯示出來，等同繞過授權。
      resetChapterSummaryQueue();
      setResults([]);
      setSearchedQuery(trimmedQuery);

      const currentFluidSearch = readFluidSearchSetting();

      const plan = searchPlanRef.current;
      /*
       * 排序要用「這一刻」的本機量測，而不是讓 performSearch 依賴
       * sourceHealth state：收尾時落盤會重建 callback，而 URL effect 依賴
       * performSearch —— 同一組條件就會被無限重搜。
       *
       * sources 只是預設語言清單，不是完整授權集合；明確指定的跨語言來源
       * 必須保留，再由每一批的伺服器請求做最終授權。
       */
      const batches = planMangaSearchBatches({
        requestedSourceIds: normalizedSourceId.split(','),
        defaultSourceIds: plan.sources.map((source) => source.id),
        maxSources: plan.maxSources,
        hints: {
          probe: plan.probe,
          health: readMangaSourceHealth(),
        },
      });

      const plannedTotal = batches.reduce(
        (sum, batch) =>
          sum + (batch.total === 'planned' ? batch.sourceIds?.length ?? 0 : 0),
        0
      );
      if (plannedTotal > 0) setTotalSources(plannedTotal);

      const runBatch = currentFluidSearch ? runFluidBatch : runRestBatch;

      let attempted = 0;
      let failedCount = 0;

      for (const batch of batches) {
        // 序列批次的重點就在這個 await：上一批收尾前不發下一批
        const outcome = await runBatch(trimmedQuery, batch, generation);

        // 停止或新搜尋：畫面狀態已由 stopSearch／新一輪接手，這裡什麼都不碰
        if (
          outcome.kind === 'aborted' ||
          searchGenerationRef.current !== generation
        ) {
          return;
        }
        if (outcome.kind === 'error') {
          // transport 或伺服器層錯誤會中止後續批次，但保留已回來的部分結果
          flushPendingResults(true);
          flushPendingHealth();
          setError({ title: '這次沒有找完', text: outcome.message });
          setLoading(false);
          return;
        }
        attempted += outcome.attempted;
        failedCount += outcome.failedCount;
      }

      if (searchGenerationRef.current !== generation) return;

      flushPendingResults(true);
      flushPendingHealth();
      /*
       * 全滅要跨所有批次判斷。只看最後一批的話，前面全掛、最後一批成功會
       * 被講成「沒有找到」，而真正的全滅也可能因為最後一批是 0 顆而漏報。
       */
      if (isAllMangaSourcesFailed(attempted, failedCount)) {
        setError({
          title: '來源都連不上',
          text: '不是沒有這一部，是現在問不到。',
        });
      } else {
        /*
         * 只記關鍵字與來源選擇（非授權內容），供返回時還原輸入。
         * 全滅時不記：否則返回時會還原成一個看起來正常的空搜尋。
         */
        saveSearchState({ query: trimmedQuery, sourceId: normalizedSourceId });
      }
      // 伺服器可能因政策砍掉幾顆，分母對齊實際查過的數量
      if (attempted > 0) {
        setTotalSources((prev) => Math.min(prev, attempted));
        setCompletedSources(attempted);
      }
      setLoading(false);
    },
    [
      cancelActiveSearch,
      clearPendingResults,
      flushPendingHealth,
      flushPendingResults,
      readFluidSearchSetting,
      resetChapterSummaryQueue,
      runFluidBatch,
      runRestBatch,
      saveSearchState,
    ]
  );

  useEffect(() => {
    if (!urlQuery) {
      setQuery('');
      // 只還原上次找了什麼；結果一律重新搜尋，不從本地重播
      setLast(restoreSearchState());
      setSourceId(localStorage.getItem(SCOPE_KEY) ?? '');
      cancelActiveSearch();
      clearPendingResults();
      resetChapterSummaryQueue();
      setResults([]);
      setLoading(false);
      setStopped(false);
      setHasSearched(false);
      setTotalSources(0);
      setCompletedSources(0);
      setError(null);
      setFailedSources([]);
      setShowFailedDetail(false);
      setSourceFilter([]);
      return;
    }

    setQuery(urlQuery);
    setSourceId(urlSourceId);
  }, [
    cancelActiveSearch,
    clearPendingResults,
    resetChapterSummaryQueue,
    restoreSearchState,
    urlQuery,
    urlSourceId,
  ]);

  useEffect(() => {
    if (!urlQuery || !sourcesReady) return;
    void performSearch(urlQuery, urlSourceId);
  }, [performSearch, sourcesReady, urlQuery, urlSourceId]);

  // 記住的來源可能已經被關掉；留著會變成「只找一個不存在的來源」
  useEffect(() => {
    if (urlQuery || sources.length === 0) return;
    setSourceId((prev) =>
      splitIds(prev)
        .filter((id) => sources.some((source) => source.id === id))
        .join(',')
    );
  }, [sources, urlQuery]);

  const startSearch = (keyword: string, nextSourceId: string) => {
    const params = new URLSearchParams({ q: keyword });
    if (nextSourceId) params.set('sourceId', nextSourceId);
    // 看某個作者時換一個來源，還是看同一個人；其他情況就離開作者頁
    const keepCreator =
      creatorFilter !== null && splitIds(nextSourceId).length === 1;
    if (keepCreator) {
      params.set('creator', urlCreator);
      if (urlCreatorRole) params.set('creatorRole', urlCreatorRole);
    }
    if (
      urlQuery === keyword &&
      urlSourceId === nextSourceId &&
      (keepCreator || !urlCreator)
    ) {
      // metadata 尚未 ready 時 URL effect 會在收尾後啟動；這裡先發會造成重複搜尋，
      // 也會讓使用者剛按下的「停止搜尋」被 readiness effect 撤銷。
      if (sourcesReady) void performSearch(keyword, nextSourceId);
    } else {
      router.replace(`/manga/search?${params.toString()}`);
    }
  };

  const changeScope = (ids: string[]) => {
    const next = ids.join(',');
    setSourceId(next);
    // 作者頁換來源只算這一次，不改平常要找的範圍
    if (creatorFilter) return next;
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      // 記不住就下次再選
    }
    return next;
  };

  /* returnTo 完全由目前 URL 組成，不混入上一代 lastSearched state。 */
  const returnTo = useMemo(() => {
    const params = new URLSearchParams();
    if (urlQuery) params.set('q', urlQuery);
    if (urlSourceId) params.set('sourceId', urlSourceId);
    if (urlCreator) params.set('creator', urlCreator);
    if (urlCreatorRole) params.set('creatorRole', urlCreatorRole);
    // 使用者在這一頁改選別的排法後，返回時就照他選的
    if (urlListAll && resultView === 'all') params.set('view', 'all');
    const queryString = params.toString();
    return queryString ? `/manga/search?${queryString}` : '/manga/search';
  }, [
    urlQuery,
    urlSourceId,
    urlCreator,
    urlCreatorRole,
    urlListAll,
    resultView,
  ]);

  /**
   * creator filter 完全由 URL 推導，不再維護第二份 state。
   * 點作者時 URL 一定只帶單一 sourceId；手動竄改成多來源則不套 creator
   * exact filter，避免一個來源的作者名誤套到另一顆來源。
   */
  const creatorFilter = useMemo<MangaCreatorFilter | null>(() => {
    const ids = splitIds(urlSourceId);
    if (!urlCreator || ids.length !== 1) return null;
    return {
      sourceId: ids[0],
      name: urlCreator,
      role: urlCreatorRole,
    };
  }, [urlCreator, urlCreatorRole, urlSourceId]);

  /** 作者頁只有一個來源的幾部書，不分組也不合併 */
  const view = creatorFilter ? 'all' : resultView;

  const sourceBuckets = useMemo(
    () => buildSourceBuckets(results, { streaming: loading }),
    [results, loading]
  );

  const visibleResults = useMemo(
    () =>
      selectVisibleResults(results, {
        sourceFilter,
        // 合併要吃到達順序，排序在合併之後才做
        sortMode: view === 'merge' ? 'arrival' : sortMode,
        creatorFilter,
        query: searchedQuery,
      }),
    [results, sourceFilter, view, sortMode, creatorFilter, searchedQuery]
  );

  /** 同名合併後的作品；其他排法是 null，轉換器還沒好時是空陣列 */
  const works = useMemo(() => {
    if (view !== 'merge') return null;
    if (!toSimplified) return [];
    return sortMangaWorks(
      groupResultsByTitle(visibleResults, {
        toSimplified,
        shelf: shelf ?? NO_SHELF,
        leadKeys: leadKeysRef.current,
      }),
      { sortMode, query: searchedQuery }
    );
  }, [view, toSimplified, visibleResults, shelf, sortMode, searchedQuery]);

  const openWork = openWorkKey
    ? works?.find((work) => work.key === openWorkKey)
    : undefined;

  // 畫到畫面上的卡片才鎖定版本；「再看幾部」後面的還沒人看過，可以再換成書架版
  useEffect(() => {
    for (const work of works?.slice(0, renderLimit) ?? []) {
      if (!leadKeysRef.current.has(work.key)) {
        leadKeysRef.current.set(work.key, mangaVersionKey(work.lead));
      }
    }
  }, [works, renderLimit]);

  /*
   * 只 render 前 renderLimit 筆（理由見 MANGA_RESULT_RENDER_PAGE_SIZE）；
   * 資料 state 保留全部結果，篩選 chip 的計數與來源分桶都要用完整資料。
   */
  const renderedResults = useMemo(
    () => visibleResults.slice(0, renderLimit),
    [visibleResults, renderLimit]
  );

  const hiddenResultCount = Math.max(
    0,
    (works ?? visibleResults).length - renderLimit
  );

  /**
   * 換來源／作者篩選後要從新篩選的前 96 筆重新看，否則使用者在 A 來源展開
   * 到 288 筆、切到只有 12 筆的 B 來源，limit 仍留在 288 —— 下一次切回
   * 全部又直接畫 288 張卡。換排法同理：合併後的 96 部可能是好幾百筆。
   */
  useEffect(() => {
    setRenderLimit(MANGA_RESULT_RENDER_PAGE_SIZE);
  }, [sourceFilter, creatorFilter, view]);

  const groupedResults = useMemo(
    () =>
      view === 'source'
        ? groupResultsBySource(
            renderedResults,
            buildSourceBuckets(visibleResults, { streaming: loading }),
            { sortMode }
          )
        : [],
    [view, visibleResults, loading, renderedResults, sortMode]
  );

  /** 只解除 exact filter；保留作者名搜尋結果，讓使用者看來源的模糊匹配內容 */
  const clearCreatorFilter = () => {
    const params = new URLSearchParams();
    if (urlQuery) params.set('q', urlQuery);
    if (urlSourceId) params.set('sourceId', urlSourceId);
    router.replace(`/manga/search?${params.toString()}`);
  };

  const toggleShelf = (item: MangaSearchItem) => {
    const key = mangaVersionKey(item);
    const shelved = shelf?.[key];
    if (shelved) {
      removedShelfRef.current[key] = shelved;
      void remove(shelved);
    } else {
      void put(removedShelfRef.current[key] ?? toMangaShelfItem(item));
    }
  };

  const detailHref = (item: MangaSearchItem) =>
    buildMangaDetailHref({
      mangaId: item.id,
      sourceId: item.sourceId,
      title: item.title,
      cover: item.cover,
      sourceName: item.sourceName,
      description: item.description,
      author: item.author,
      status: item.status,
      returnTo,
    });

  const sourceStatusOf = (item: MangaSearchItem) =>
    formatMangaSearchStatus(
      sourceProbe[item.sourceId],
      sourceHealth[item.sourceId]
    );

  /** 三種排法共用同一份卡片渲染，避免各改一次而長歪；合併時才有 `work` */
  const renderResultCard = (item: MangaSearchItem, work?: MangaWork) => {
    const versions = work?.versions ?? [item];
    const versionLabel =
      work && work.sourceCount > 1
        ? `${work.sourceCount} 個來源`
        : `${versions.length} 個版本`;
    return (
      <div
        key={work?.key ?? mangaVersionKey(item)}
        ref={(element) => observeChapterSummary(element, item)}
        className='ui-mg-hit'
      >
        <Poster
          name={item.title}
          src={item.cover}
          href={detailHref(item)}
          // 收藏的可能是同一部的別的版本，打開清單就看得到是哪一個
          flag={
            versions.some((version) => shelf?.[mangaVersionKey(version)]) &&
            '已在書架'
          }
          meta={
            <MangaParts
              text={[
                // 每個來源各列一張時，不寫來源就分不出誰是誰
                view === 'all' &&
                  !creatorFilter &&
                  shortSourceName(item.sourceName),
                formatMangaChapterLine(item),
              ]
                .filter(Boolean)
                .join('　')}
            />
          }
        />
        {work && versions.length > 1 && (
          <Btn
            kind='q'
            aria-haspopup='dialog'
            aria-label={`${item.title}有 ${versionLabel}，看各來源`}
            onClick={() => setOpenWorkKey(work.key)}
          >
            {versionLabel}
          </Btn>
        )}
      </div>
    );
  };

  const scopeLabel = (value: string) => {
    const ids = splitIds(value);
    if (ids.length > 1) return `自己選的 ${ids.length} 個來源`;
    if (ids.length === 1) {
      const only = sources.find((source) => source.id === ids[0]);
      return only ? mangaSourceName(only) : '1 個來源';
    }
    return sources.length > 0 ? `全部 ${sources.length} 個來源` : '全部來源';
  };
  const scopeSelect = (
    <MangaSourceSelect
      label='在哪裡找'
      value={scopeLabel(sourceId)}
      onClick={() => setPicking(true)}
    />
  );
  const picker = {
    sources,
    value: splitIds(sourceId),
    probe: sourceProbe,
    health: sourceHealth,
    maxActive: maxSources,
  };

  const searching = loading || !hasSearched;
  const total = (works ?? visibleResults).length;
  const searchAgain = (
    <Btn
      icon={RefreshCw}
      onClick={() => void performSearch(urlQuery, urlSourceId)}
    >
      再找一次
    </Btn>
  );
  // 不寫出來的話，會把「這幾個沒回來」看成「這些來源沒有這一部」
  const failedNote = !searching && failedSources.length > 0 && (
    <Note
      kind='warn'
      title={`${failedSources.length} 個來源這次連不上`}
      acts={
        <>
          {!error && searchAgain}
          {failedSources.length > FAILED_PREVIEW && (
            <Btn
              aria-expanded={showFailedDetail}
              onClick={() => setShowFailedDetail((prev) => !prev)}
            >
              {showFailedDetail
                ? '只列前幾個'
                : `看全部 ${failedSources.length} 個`}
            </Btn>
          )}
        </>
      }
    >
      {results.length > 0
        ? '結果可能少了幾部。'
        : !error && '可能有這一部，只是現在找不到。'}
      {failedSources
        .slice(0, showFailedDetail ? undefined : FAILED_PREVIEW)
        .map((failure) => (
          <span key={failure.sourceId} className='ui-mg-why'>
            {shortSourceName(failure.sourceName)}：{failureReason(failure)}
          </span>
        ))}
    </Note>
  );

  const progress = (
    <div
      className={clsx('ui-mg-p', !searching && !stopped && 'ui-done')}
      role='status'
    >
      <div>
        <b>
          {!searching && !stopped
            ? `找到 ${total} 部`
            : totalSources > 0
            ? `找過 ${completedSources}/${totalSources} 個來源`
            : '正在問各個來源'}
        </b>
        <small>
          {searching
            ? total > 0
              ? `先找到 ${total} 部，還在找`
              : '還在找'
            : stopped
            ? `停下來了，先看找到的 ${total} 部`
            : sourceFilter.length > 0
            ? `只看選到的來源，全部有 ${results.length} 筆`
            : view === 'merge'
            ? '同一部在不同來源會合成一張'
            : '同一部在不同來源會分開列'}
        </small>
      </div>
      {searching || stopped ? (
        <Btn
          icon={searching ? Square : RefreshCw}
          disabled={!hasSearched}
          onClick={
            searching
              ? stopSearch
              : () => void performSearch(urlQuery, urlSourceId)
          }
        >
          {searching ? '停止搜尋' : '再找一次'}
        </Btn>
      ) : (
        <Btn className='ui-only-m' onClick={() => setPicking(true)}>
          換找的來源
        </Btn>
      )}
      {searching && (
        <Bar
          label='搜尋進度'
          value={totalSources > 0 ? completedSources / totalSources : 0}
        />
      )}
    </div>
  );

  const grid = (children: ReactNode) => (
    <div className='ui-grid'>{children}</div>
  );
  // 轉換器就緒前不先畫未合併的卡，免得畫面先散開再收攏
  const waiting = results.length === 0 || (works !== null && !toSimplified);
  const list = waiting ? (
    <Skel count={12} />
  ) : total === 0 ? (
    <Empty
      icon={SearchX}
      title={
        creatorFilter
          ? `這個來源沒有${creatorFilter.name}的其他漫畫`
          : '選到的來源沒有找到'
      }
      acts={
        creatorFilter ? (
          <Btn onClick={clearCreatorFilter}>也看名字相近的</Btn>
        ) : (
          <Btn onClick={() => setSourceFilter([])}>看全部來源</Btn>
        )
      }
    />
  ) : works ? (
    grid(
      works
        .slice(0, renderLimit)
        .map((work) => renderResultCard(work.lead, work))
    )
  ) : view === 'source' ? (
    groupedResults.map((group) => (
      <Sec
        key={group.sourceId}
        title={shortSourceName(group.sourceName)}
        extra={
          <span className='ui-dim'>
            {group.items.length === group.count
              ? `${group.count} 部`
              : `先列 ${group.items.length}/${group.count} 部`}
          </span>
        }
      >
        {grid(group.items.map((item) => renderResultCard(item)))}
      </Sec>
    ))
  ) : (
    grid(renderedResults.map((item) => renderResultCard(item)))
  );

  const found = (
    <div>
      {error && (
        <Note kind='bad' title='只找到一部分' acts={searchAgain}>
          {error.text}
        </Note>
      )}
      {failedNote}
      {list}
      {/* 分組與平鋪都吃同一個 render 窗口，所以展開按鈕放在兩者外面 */}
      {hiddenResultCount > 0 && (
        <div className='ui-mg-more'>
          <Btn
            wide
            onClick={() =>
              setRenderLimit((prev) => prev + MANGA_RESULT_RENDER_PAGE_SIZE)
            }
          >
            再看 {Math.min(hiddenResultCount, MANGA_RESULT_RENDER_PAGE_SIZE)} 部
          </Btn>
        </div>
      )}
    </div>
  );

  /** 找完了一部都沒有；分清楚是沒有這一部、停在半路，還是連不上 */
  const nothing = (
    <>
      <div role='status'>
        {error ? (
          <Empty icon={CloudOff} title={error.title} acts={searchAgain}>
            {error.text}
          </Empty>
        ) : stopped ? (
          <Empty
            icon={CircleStop}
            title='停下來了，還沒有找到'
            acts={searchAgain}
          >
            {totalSources > 0 &&
              `找過 ${completedSources}/${totalSources} 個來源。`}
          </Empty>
        ) : (
          <Empty
            icon={SearchX}
            title={`沒有找到「${urlQuery}」`}
            acts={
              urlSourceId && (
                <Btn icon={Search} onClick={() => startSearch(urlQuery, '')}>
                  改找全部來源
                </Btn>
              )
            }
          >
            {urlSourceId
              ? '試試只打書名的前兩個字，也可以多找幾個來源。'
              : '試試只打書名的前兩個字。'}
          </Empty>
        )}
      </div>
      <div className='ui-mg-mid'>{failedNote}</div>
    </>
  );

  const creatorTools = creatorFilter && (
    <div className='ui-row ui-mg-gap'>
      {scopeSelect}
      <Btn onClick={clearCreatorFilter}>也看名字相近的</Btn>
    </div>
  );

  let content: ReactNode;
  if (!urlQuery) {
    content = (
      <MangaSearchStart
        {...picker}
        onChange={changeScope}
        ready={sourcesReady}
        last={last && [last.query, scopeLabel(last.sourceId)].join('　')}
        onLast={() => last && startSearch(last.query, last.sourceId)}
      />
    );
  } else if (!searching && results.length === 0) {
    content = (
      <>
        {creatorTools}
        {nothing}
      </>
    );
  } else if (creatorFilter) {
    content = (
      <>
        {searching || stopped ? (
          progress
        ) : (
          <p role='status'>
            {creatorFilter.role === 'artist' ? '繪師' : '作者'}是
            {creatorFilter.name}，找到 {total} 部。
          </p>
        )}
        {creatorTools}
        <div className='ui-mg-more'>{found}</div>
      </>
    );
  } else {
    content = (
      <>
        {progress}
        <div className='ui-mg-2'>
          <MangaResultTools
            view={resultView}
            onView={changeResultView}
            sort={sortMode}
            onSort={setSortMode}
            buckets={sourceBuckets}
            filter={sourceFilter}
            onFilter={setSourceFilter}
          />
          {found}
        </div>
      </>
    );
  }

  return (
    <MangaFrame
      title={creatorFilter ? `${creatorFilter.name}的漫畫` : undefined}
    >
      {!creatorFilter && (
        <div className='ui-mg-sb'>
          <SearchBox
            value={query}
            onChange={setQuery}
            onSubmit={(keyword) => startSearch(keyword, sourceId)}
            placeholder='書名、作者或繪師'
            autoFocus={!urlQuery}
          />
          <div
            className={clsx(
              !urlQuery && 'ui-only-m',
              // 手機有結果時，換來源的按鈕在「找到幾部」旁邊
              urlQuery && (searching || results.length > 0) && 'ui-only-d'
            )}
          >
            {scopeSelect}
          </div>
        </div>
      )}
      {content}
      {picking && (
        <MangaSourceMultiPicker
          {...picker}
          action={query.trim() ? '開始找' : '選好了'}
          onChange={(ids) => {
            const next = changeScope(ids);
            if (query.trim()) startSearch(query.trim(), next);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {openWork && (
        <MangaVersionSheet
          title={openWork.lead.title}
          versions={openWork.versions}
          hrefFor={detailHref}
          shelf={shelf}
          onToggleShelf={toggleShelf}
          onSummary={(key, summary) => applySummaries({ [key]: summary })}
          statusOf={sourceStatusOf}
          onClose={() => setOpenWorkKey(null)}
        />
      )}
    </MangaFrame>
  );
}
