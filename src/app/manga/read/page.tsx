'use client';

import { Replace } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type MouseEvent,
  type TouchEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/manga.css';

import {
  deleteMangaShelf,
  getAllMangaReadRecords,
  getAllMangaShelf,
  MangaShelfMutationCancelledError,
  saveMangaReadRecord,
  saveMangaShelf,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { goBack } from '@/lib/layers';
import type {
  MangaChapter,
  MangaDetail,
  MangaReadRecord,
  MangaShelfItem,
} from '@/lib/manga.types';
import {
  type MangaTapPoint,
  buildMangaDetailHref,
  buildMangaReadHref,
  buildMangaShelfItem,
  getHorizontalPageIndex,
  getHorizontalPageOffset,
  getMangaChapterLabel,
  getMangaTapZone,
  getMangaTurn,
  getMangaVolumeSkipTarget,
  getNextMangaChapter,
  getPreviousMangaChapter,
  getReaderStartPage,
  isMangaDoubleTap,
  isVerticalRestoreWindowSettled,
  MANGA_DOUBLE_TAP_MS,
  orderMangaChapters,
  readMangaChapterNewestFirst,
  shouldEagerLoadVerticalRestorePage,
} from '@/lib/manga-reader';
import { processImageUrl } from '@/lib/utils';

import MangaPageImage from '@/components/manga/MangaPageImage';
import { useMangaAdultView } from '@/components/manga/MangaSafeMode';
import MangaZoomViewer, {
  type MangaZoomTarget,
} from '@/components/manga/MangaZoomViewer';
import { Btn, Sheet, toast } from '@/components/ui';

import MangaReaderBars from './MangaReaderBars';
import {
  type ReadMode,
  type ScaleMode,
  MangaChapterSheet,
  MangaPreviousSheet,
  MangaSettingsSheet,
  MangaVolumeSheet,
} from './MangaReaderSheets';
import {
  type MangaReadError,
  MangaOtherSources,
  MangaPageFail,
  MangaReadEnd,
  MangaReadFail,
  MangaReadWait,
} from './MangaReadStates';

const READ_MODE_STORAGE_KEY = 'mangaReadMode';
const READ_DIRECTION_STORAGE_KEY = 'mangaReadDirection';
const SCALE_MODE_STORAGE_KEY = 'mangaScaleMode';
const PAGE_GAP_STORAGE_KEY = 'mangaPageGap';
/** 翻頁後最慢這麼久寫入閱讀紀錄；切到背景、離開頁面時另外立刻寫 */
const SAVE_INTERVAL_MS = 2000;
/** 章節開頭再往前拉（直式往下、水平往右）超過這個距離，就問要不要回上一話 */
const EDGE_PULL_PX = 72;

/** 左右滑：手指往右（dx > 0）或往左時，那一頁（原始大小時比畫面寬）或整排還有沒有得捲 */
const canSwipe = (target: EventTarget | null, dx: number) =>
  ['.ui-mg-f', '.ui-mg-h'].some((selector) => {
    const box = (target as HTMLElement).closest(selector);
    if (!box) return false;
    const room = box.scrollWidth - box.clientWidth;
    // 右到左的整排從 0 往負數捲
    const left =
      getComputedStyle(box).direction === 'rtl'
        ? room + box.scrollLeft
        : box.scrollLeft;
    return dx > 0 ? left > 1 : left < room - 1;
  });
const PRELOAD_PAGE_COUNT = 5;
const VERTICAL_RESTORE_TIMEOUT_MS = 4000;
const SHELF_SYNC_RETRY_MS = 30_000;

/** 瘦長的畫面（直放的手機）：一次兩頁改成上下疊。manga.css 的 .ui-mg-s 用同一個條件 */
const TALL_SCREEN = '(max-aspect-ratio: 7/10)';

/**
 * 全站 CSS 讓某些 viewport 由 body 自己捲動（html 高度固定）。
 * 同時取兩者可讓 reader 在 desktop／mobile 與 fullscreen 使用同一套邊界。
 */
const getReaderScrollTop = () =>
  Math.max(
    window.scrollY,
    document.documentElement.scrollTop,
    document.body.scrollTop
  );

const getReaderScrollHeight = () =>
  Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);

const scrollReaderBy = (top: number, behavior: ScrollBehavior) => {
  if (document.body.scrollHeight > document.documentElement.scrollHeight) {
    document.body.scrollBy({ top, behavior });
    return;
  }
  window.scrollBy({ top, behavior });
};

const scrollReaderTo = (top: number, behavior: ScrollBehavior) => {
  if (document.body.scrollHeight > document.documentElement.scrollHeight) {
    document.body.scrollTo({ top, behavior });
    return;
  }
  window.scrollTo({ top, behavior });
};

/** 是從這部漫畫的介紹頁點進來的。不支援的瀏覽器當成不是，只是返回時會多一頁 */
const cameFromDetail = (mangaId: string) => {
  const { navigation } = window as {
    navigation?: {
      currentEntry: { index: number } | null;
      entries: () => Array<{ url: string | null }>;
    };
  };
  const index = navigation?.currentEntry?.index ?? 0;
  const url = navigation?.entries()[index - 1]?.url;
  if (!url) return false;
  const { pathname, searchParams } = new URL(url);
  return (
    pathname === '/manga/detail' && searchParams.get('mangaId') === mangaId
  );
};

export default function MangaReadPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const mangaId = searchParams.get('mangaId') || '';
  const sourceId = searchParams.get('sourceId') || '';
  const chapterId = searchParams.get('chapterId') || '';
  const title = searchParams.get('title') || '漫畫閱讀';
  const cover = searchParams.get('cover') || '';
  const sourceName = searchParams.get('sourceName') || sourceId;
  const chapterName = searchParams.get('chapterName') || '這一話';
  const returnTo = searchParams.get('returnTo') || '/manga';
  /**
   * 明確的起始頁優先於歷史續讀紀錄：章節列表／下一話帶 `startPage=1`，
   * 第一頁再往前的「上一話」帶 `startPage=last`，接著往回看。
   */
  const startPageParam = searchParams.get('startPage');
  const startPageIntent =
    startPageParam === '1'
      ? 'first'
      : startPageParam === 'last'
      ? 'last'
      : null;
  const chapterRestoreKey = `${sourceId}+${mangaId}+${chapterId}`;
  const historyRestoreToken = `${chapterRestoreKey}:${
    startPageIntent ?? 'resume'
  }`;
  const mangaDetailRequestKey = `${sourceId}+${mangaId}`;

  const [pages, setPages] = useState<string[]>([]);
  const [pagesError, setPagesError] = useState<MangaReadError | null>(null);
  /** 本話頁面清單載入失敗時按「再試一次」遞增，讓載入 effect 重跑 */
  const [pagesRetryToken, setPagesRetryToken] = useState(0);
  /** 等待和失敗畫面要說「上次的第 N 頁」；從 1 起算 */
  const [savedPage, setSavedPage] = useState<number | null>(null);
  const [activePage, setActivePage] = useState(0);
  /** 直式捲在最上面。其他模式看 activePage 就知道 */
  const [atTop, setAtTop] = useState(true);
  /** 已經看到「讀完了」那一塊；單頁、雙頁是最後一頁再按下一頁才會進來 */
  const [atEnd, setAtEnd] = useState(false);
  const [readMode, setReadMode] = useState<ReadMode>('vertical');
  /** 從右翻到左；只影響左右翻頁的三種模式 */
  const [rtl, setRtl] = useState(false);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('fit');
  const [pageGap, setPageGap] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(false);
  /** 打開時畫面上只有漫畫，第一次要說選單在哪；換話不再說 */
  const [tipVisible, setTipVisible] = useState(true);
  const [sheet, setSheet] = useState<
    'settings' | 'chapters' | 'previous' | 'volume' | 'sources' | null
  >(null);
  const [chapterListDesc, setChapterListDesc] = useState(false);
  const [mangaDetail, setMangaDetail] = useState<MangaDetail | null>(null);
  const [mangaDetailError, setMangaDetailError] = useState('');
  const [mangaDetailLoading, setMangaDetailLoading] = useState(() =>
    Boolean(mangaId && sourceId)
  );
  /** 章節清單讀不到時按「再試一次」遞增 */
  const [detailRetryToken, setDetailRetryToken] = useState(0);
  const [shelf, setShelf] = useState<Record<string, MangaShelfItem>>({});
  const [shelfSaving, setShelfSaving] = useState(false);
  const [shelfLoaded, setShelfLoaded] = useState(false);
  const [historyRestorePending, setHistoryRestorePending] = useState(() =>
    Boolean(chapterId)
  );
  const [verticalRestoreActive, setVerticalRestoreActive] = useState(false);
  /**
   * 「重載這頁」用的 cache-busting token，key 是 page index。
   * 只有被點過重載的頁會拿到 token，其餘頁維持原本的 URL 與快取行為。
   */
  const [pageReloadTokens, setPageReloadTokens] = useState<
    Record<number, number>
  >({});
  /** 載入失敗的頁；改畫重試的說明，不留一張破圖 */
  const [failedPages, setFailedPages] = useState<Set<number>>(new Set());
  /** 雙擊放大中的那一頁 */
  const [zoomTarget, setZoomTarget] = useState<MangaZoomTarget | null>(null);
  const namesHidden = useMangaAdultView() === 'hidden';

  const topBarRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const verticalPageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const horizontalContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingRecordRef = useRef<MangaReadRecord | null>(null);
  const pendingRecordDirtyRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const restoredChapterKeyRef = useRef<string | null>(null);
  const previousReadModeRef = useRef<ReadMode>('vertical');
  const requestVerticalPageSyncRef = useRef<(() => void) | null>(null);
  const currentVerticalPageIndexRef = useRef(0);
  const preloadedImageUrlsRef = useRef<Set<string>>(new Set());
  const mangaDetailOwnerRef = useRef('');
  const shelfSyncAttemptRef = useRef<{
    inflight: boolean;
    signature: string;
    timer: number | null;
  } | null>(null);
  /** pages 目前屬於哪一話；防止「新 chapterId + 舊 pages」寫入髒紀錄 */
  const pagesChapterIdRef = useRef('');
  const pendingRecordVersionRef = useRef(0);
  /**
   * vertical 續讀以 target 鄰近圖片提早 settle，另有 timeout 保證不會因
   * 上游圖片永久 pending 而鎖住 scroll/page sync。
   */
  const pendingVerticalRestorePageRef = useRef<number | null>(null);
  const settledVerticalPagesRef = useRef<Set<number>>(new Set());
  const loadedVerticalPagesRef = useRef<Set<number>>(new Set());
  const verticalRestoreTimeoutRef = useRef<number | null>(null);
  const historyRestorePendingRef = useRef(Boolean(chapterId));
  const historyRestoreVersionRef = useRef(0);
  const verticalRestoreGenerationRef = useRef(0);
  /** 圖上的上一次單擊；第二下落在雙擊時間窗內就放大 */
  const lastImageTapRef = useRef<MangaTapPoint | null>(null);
  const controlsTapTimerRef = useRef<number | null>(null);
  /** 在章節開頭按下的位置；放開時往回拉夠遠就問要不要回上一話 */
  const edgePullStartRef = useRef<{ x: number; y: number } | null>(null);
  const mangaDetailIsCurrent =
    mangaDetailOwnerRef.current === mangaDetailRequestKey;
  const ownedMangaDetail = mangaDetailIsCurrent ? mangaDetail : null;
  const ownedMangaDetailError = mangaDetailIsCurrent ? mangaDetailError : '';
  const ownedMangaDetailLoading = !mangaDetailIsCurrent || mangaDetailLoading;
  const getCurrentVerticalPageIndex = () => {
    const pageNodes = verticalPageRefs.current;
    if (!pageNodes.length) return 0;
    // 控制列收起來時是 0。要比 scrollToPage 的落點（上列底緣 + 8）再寬一點，
    // 否則 seek 後會被判成前一頁
    const barBottom = topBarRef.current?.getBoundingClientRect().bottom ?? 0;
    const topAnchor = Math.max(80, barBottom + 16);
    let low = 0;
    let high = pageNodes.length - 1;
    let currentIndex = 0;

    while (low <= high) {
      const index = Math.floor((low + high) / 2);
      const node = pageNodes[index];
      if (!node || node.getBoundingClientRect().top > topAnchor) {
        high = index - 1;
      } else {
        currentIndex = index;
        low = index + 1;
      }
    }

    return currentIndex;
  };

  /** 垂直／水平模式的定位邏輯；單頁／雙頁模式不需要滾動。 */
  const scrollToPage = useCallback(
    (page: number, behavior: ScrollBehavior) => {
      if (readMode === 'vertical') {
        const node = verticalPageRefs.current[page];
        if (!node) return;
        // body 是捲動容器時 scroll-margin 實測對 scrollIntoView 無效，
        // 自己量上列的實際底緣（含 safe-area）再留 8px 餘量。
        const barBottom =
          topBarRef.current?.getBoundingClientRect().bottom ?? 0;
        scrollReaderTo(
          getReaderScrollTop() +
            node.getBoundingClientRect().top -
            (barBottom > 0 ? barBottom + 8 : 0),
          behavior
        );
        return;
      }
      if (readMode === 'horizontal') {
        const container = horizontalContainerRef.current;
        // 從右翻到左的容器，瀏覽器的 scrollLeft 是負的
        container?.scrollTo({
          left:
            getHorizontalPageOffset(page, container.clientWidth, pageGap) *
            (rtl ? -1 : 1),
          behavior,
        });
      }
    },
    [pageGap, readMode, rtl]
  );

  const clearVerticalRestoreTimeout = useCallback(() => {
    if (verticalRestoreTimeoutRef.current === null) return;
    window.clearTimeout(verticalRestoreTimeoutRef.current);
    verticalRestoreTimeoutRef.current = null;
  }, []);

  const cancelVerticalRestore = useCallback(() => {
    verticalRestoreGenerationRef.current += 1;
    pendingVerticalRestorePageRef.current = null;
    setVerticalRestoreActive(false);
    clearVerticalRestoreTimeout();
  }, [clearVerticalRestoreTimeout]);

  const finishVerticalRestore = useCallback(
    (target: number, generation: number) => {
      if (
        generation !== verticalRestoreGenerationRef.current ||
        pendingVerticalRestorePageRef.current !== target
      ) {
        return;
      }
      pendingVerticalRestorePageRef.current = null;
      clearVerticalRestoreTimeout();
      window.requestAnimationFrame(() => {
        if (generation !== verticalRestoreGenerationRef.current) return;
        // 先用 placeholder 幾何把 viewport 放到 target，再 mount 其他 lazy 圖；
        // 否則 browser 會在 scroll 前先預抓頁首 0..N。
        scrollToPage(target, 'auto');
        window.requestAnimationFrame(() => {
          if (generation !== verticalRestoreGenerationRef.current) return;
          setVerticalRestoreActive(false);
          window.requestAnimationFrame(() => {
            if (generation === verticalRestoreGenerationRef.current) {
              requestVerticalPageSyncRef.current?.();
            }
          });
        });
      });
    },
    [clearVerticalRestoreTimeout, scrollToPage]
  );

  const armVerticalRestore = useCallback(
    (target: number) => {
      cancelVerticalRestore();
      if (target <= 0) return;
      const generation = verticalRestoreGenerationRef.current;
      pendingVerticalRestorePageRef.current = target;
      setVerticalRestoreActive(true);
      if (
        isVerticalRestoreWindowSettled(settledVerticalPagesRef.current, target)
      ) {
        finishVerticalRestore(target, generation);
        return;
      }
      verticalRestoreTimeoutRef.current = window.setTimeout(
        () => finishVerticalRestore(target, generation),
        VERTICAL_RESTORE_TIMEOUT_MS
      );
    },
    [cancelVerticalRestore, finishVerticalRestore]
  );

  const handleImageSettled = (index: number, loaded: boolean) => {
    if (!loaded) {
      setFailedPages((prev) => {
        if (prev.has(index)) return prev;
        const next = new Set(prev);
        next.add(index);
        return next;
      });
    }
    // 以下是直式量高度、還原位置用的
    if (readMode !== 'vertical') return;
    settledVerticalPagesRef.current.add(index);
    if (loaded) {
      loadedVerticalPagesRef.current.add(index);
      verticalPageRefs.current[index]?.style.removeProperty('min-height');
    }

    const target = pendingVerticalRestorePageRef.current;
    if (target === null) {
      if (!verticalRestoreActive) {
        requestVerticalPageSyncRef.current?.();
      }
      return;
    }
    const generation = verticalRestoreGenerationRef.current;
    if (
      isVerticalRestoreWindowSettled(settledVerticalPagesRef.current, target)
    ) {
      finishVerticalRestore(target, generation);
      return;
    }

    window.requestAnimationFrame(() => {
      if (
        generation === verticalRestoreGenerationRef.current &&
        pendingVerticalRestorePageRef.current === target
      ) {
        scrollToPage(target, 'auto');
      }
    });
  };

  const getPreloadAnchorPage = () =>
    readMode === 'vertical' ? currentVerticalPageIndexRef.current : activePage;

  const getImageLoadingStrategy = (index: number): 'eager' | 'lazy' => {
    const restoreTarget = pendingVerticalRestorePageRef.current;
    if (
      restoreTarget !== null &&
      shouldEagerLoadVerticalRestorePage(
        index,
        restoreTarget,
        PRELOAD_PAGE_COUNT
      )
    ) {
      return 'eager';
    }
    const anchorPage = getPreloadAnchorPage();
    return index >= Math.max(anchorPage - 1, 0) &&
      index <= anchorPage + PRELOAD_PAGE_COUNT
      ? 'eager'
      : 'lazy';
  };

  /**
   * 重抓目前畫面的圖片，不動 activePage、捲動位置、章節或閱讀設定。
   * 雙頁模式的兩張都屬於目前畫面；其他模式只重抓 active page。
   */
  const reloadCurrentPage = () => {
    if (!pages.length) return;
    const raw =
      readMode === 'vertical'
        ? currentVerticalPageIndexRef.current
        : activePage;
    const index = Math.min(Math.max(raw, 0), pages.length - 1);
    const reloadIndexes =
      readMode === 'double' && index + 1 < pages.length
        ? [index, index + 1]
        : [index];

    // 垂直模式先釘住容器高度；成功載入才移除，失敗時保留避免頁面塌陷。
    if (readMode === 'vertical') {
      const node = verticalPageRefs.current[index];
      const height = node?.getBoundingClientRect().height ?? 0;
      if (node && height > 0) node.style.minHeight = `${height}px`;
    }
    // 失敗 placeholder 取代了 <img>，要連 failedPages 一起清，token 換了才會重新掛圖
    reloadIndexes.forEach(retryPage);
    toast('這一頁重新載入了');
  };

  /** 失敗頁的重試：清掉失敗標記並換一個 token 重抓那一頁。 */
  const retryPage = (index: number) => {
    setFailedPages((prev) => {
      if (!prev.has(index)) return prev;
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
    setPageReloadTokens((prev) => ({
      ...prev,
      [index]: (prev[index] ?? 0) + 1,
    }));
  };

  /** 換話後舊 token 不再對應任何頁，直接清掉。 */
  useEffect(() => {
    setPageReloadTokens((prev) => (Object.keys(prev).length ? {} : prev));
    setFailedPages((prev) => (prev.size ? new Set() : prev));
  }, [chapterId]);

  /** 沒有 token 時回傳 undefined，讓 ProxyImage 走它原本的 URL 解析。 */
  const getPageDisplaySrc = (page: string, index: number) => {
    const token = pageReloadTokens[index];
    if (!token) return undefined;
    const resolved = processImageUrl(page);
    if (!resolved) return undefined;
    return `${resolved}${resolved.includes('?') ? '&' : '?'}_reload=${token}`;
  };

  /** token 變更就換 key：舊的 retry／onLoad 不能覆蓋重載後的那張圖。 */
  const getPageRenderKey = (index: number) =>
    `page-${index}-${pageReloadTokens[index] ?? 0}`;

  /**
   * 在 UI 操作／scroll event 當下同步 stage 紀錄，不等待 React passive effect。
   * 否則 slider change 後立刻按 SPA 返回，state 尚未 commit，cleanup 看到的
   * pendingRecord 仍是空的，整次閱讀不會留下歷史。
   */
  const stagePendingRecord = useCallback(
    (pageIndex: number) => {
      if (
        historyRestorePendingRef.current ||
        !pages.length ||
        pagesChapterIdRef.current !== chapterId ||
        !mangaId ||
        !sourceId ||
        !chapterId
      ) {
        return;
      }
      pendingRecordRef.current = {
        title,
        cover,
        sourceId,
        sourceName,
        mangaId,
        chapterId,
        chapterName,
        pageIndex,
        pageCount: pages.length,
        saveTime: Date.now(),
      };
      pendingRecordVersionRef.current += 1;
      pendingRecordDirtyRef.current = true;
    },
    [
      chapterId,
      chapterName,
      cover,
      mangaId,
      pages.length,
      sourceId,
      sourceName,
      title,
    ]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedMode = window.localStorage.getItem(
      READ_MODE_STORAGE_KEY
    ) as ReadMode | null;
    if (
      savedMode &&
      ['single', 'double', 'vertical', 'horizontal'].includes(savedMode)
    ) {
      setReadMode(savedMode);
    }
    setRtl(window.localStorage.getItem(READ_DIRECTION_STORAGE_KEY) === 'rtl');
    const savedScaleMode = window.localStorage.getItem(
      SCALE_MODE_STORAGE_KEY
    ) as ScaleMode | null;
    if (savedScaleMode && ['fit', 'original'].includes(savedScaleMode)) {
      setScaleMode(savedScaleMode);
    }
    const savedGap = Number(
      window.localStorage.getItem(PAGE_GAP_STORAGE_KEY) || 0
    );
    if (!Number.isNaN(savedGap)) {
      setPageGap(Math.min(Math.max(savedGap, 0), 48));
    }
    setChapterListDesc(readMangaChapterNewestFirst());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(READ_MODE_STORAGE_KEY, readMode);
    window.localStorage.setItem(SCALE_MODE_STORAGE_KEY, scaleMode);
    window.localStorage.setItem(PAGE_GAP_STORAGE_KEY, String(pageGap));
  }, [pageGap, readMode, scaleMode]);

  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates<Record<string, MangaShelfItem>>(
      'mangaShelfUpdated',
      (nextShelf) => {
        setShelf(nextShelf);
        setShelfLoaded(true);
      }
    );
    getAllMangaShelf({ throwOnError: true })
      .then((nextShelf) => {
        setShelf(nextShelf);
        setShelfLoaded(true);
      })
      .catch(() => setShelfLoaded(false));
    return unsubscribe;
  }, []);

  /** 離開閱讀頁時一起離開全螢幕，避免介紹頁仍卡在全螢幕。 */
  useEffect(
    () => () => {
      if (verticalRestoreTimeoutRef.current !== null) {
        window.clearTimeout(verticalRestoreTimeoutRef.current);
      }
      if (controlsTapTimerRef.current !== null) {
        window.clearTimeout(controlsTapTimerRef.current);
      }
      const shelfSyncTimer = shelfSyncAttemptRef.current?.timer;
      if (shelfSyncTimer !== null && shelfSyncTimer !== undefined) {
        window.clearTimeout(shelfSyncTimer);
      }
      shelfSyncAttemptRef.current = null;
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
    },
    []
  );

  useEffect(() => {
    // chapterId 變了就讓上一話的 fetch／restore generation 失效並清空頁面狀態。
    const hasReaderContext = Boolean(chapterId && mangaId && sourceId);
    verticalRestoreGenerationRef.current += 1;
    historyRestoreVersionRef.current += 1;
    historyRestorePendingRef.current = hasReaderContext;
    setHistoryRestorePending(hasReaderContext);
    // 每次打開都是滿版的漫畫，點一下才出現控制列
    setControlsVisible(false);
    setActivePage(0);
    setAtTop(true);
    setAtEnd(false);
    setZoomTarget(null);
    restoredChapterKeyRef.current = null;
    preloadedImageUrlsRef.current.clear();
    settledVerticalPagesRef.current.clear();
    loadedVerticalPagesRef.current.clear();
    setVerticalRestoreActive(false);
    pendingVerticalRestorePageRef.current = null;
    if (verticalRestoreTimeoutRef.current !== null) {
      window.clearTimeout(verticalRestoreTimeoutRef.current);
      verticalRestoreTimeoutRef.current = null;
    }
    pagesChapterIdRef.current = '';
    if (!hasReaderContext) {
      setPages([]);
      setPagesError('params');
      return;
    }
    /*
     * chapterId 已變時，舊 pages 不能繼續留在畫面／restore effect 裡。
     * 先前新章 fetch 回來前會拿「新 chapterId + 舊 pages」去套閱讀紀錄，
     * 這是右上章節選單跳到尾頁的其中一個根因。
     */
    setPages([]);
    setPagesError(null);
    verticalPageRefs.current = [];
    currentVerticalPageIndexRef.current = 0;
    const controller = new AbortController();
    let cancelled = false;
    const fail = (error: MangaReadError) => {
      setPages([]);
      setPagesError(error);
      historyRestorePendingRef.current = false;
      setHistoryRestorePending(false);
    };

    fetch(`/api/manga/pages?chapterId=${encodeURIComponent(chapterId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          fail(
            data?.code === 'safe_mode'
              ? 'safe'
              : res.status === 401 || res.status === 403
              ? 'denied'
              : 'source'
          );
        } else if (!Array.isArray(data.pages) || !data.pages.length) {
          fail('empty');
        } else {
          pagesChapterIdRef.current = chapterId;
          setPages(data.pages);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        // fetch 在網路層失敗一律是 TypeError，Safari 的原文只有 "Load failed"
        fail(err instanceof TypeError ? 'network' : 'source');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [chapterId, mangaId, sourceId, pagesRetryToken]);

  useEffect(() => {
    setSavedPage(null);
    if (startPageIntent) return undefined;
    let cancelled = false;
    getAllMangaReadRecords()
      .then((records) => {
        const record = records[`${sourceId}+${mangaId}`];
        if (cancelled || record?.chapterId !== chapterId) return;
        setSavedPage(record.pageIndex + 1);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [chapterId, mangaId, sourceId, startPageIntent]);

  useEffect(() => {
    mangaDetailOwnerRef.current = '';
    setMangaDetail(null);
    setMangaDetailError('');
    if (!mangaId || !sourceId) {
      mangaDetailOwnerRef.current = mangaDetailRequestKey;
      setMangaDetailLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setMangaDetailLoading(true);
    const params = new URLSearchParams({
      mangaId,
      sourceId,
      title,
      cover,
      sourceName,
    });

    fetch(`/api/manga/detail?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error);
        if (!cancelled) {
          mangaDetailOwnerRef.current = mangaDetailRequestKey;
          setMangaDetail(data);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        mangaDetailOwnerRef.current = mangaDetailRequestKey;
        setMangaDetailError(
          err instanceof TypeError ? '網路斷了。' : `${sourceName}沒有回應。`
        );
      })
      .finally(() => {
        if (!cancelled) setMangaDetailLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    cover,
    detailRetryToken,
    mangaDetailRequestKey,
    mangaId,
    sourceId,
    sourceName,
    title,
  ]);

  useEffect(() => {
    if (
      !pages.length ||
      pagesChapterIdRef.current !== chapterId ||
      !mangaId ||
      !sourceId ||
      !chapterId
    ) {
      return;
    }

    if (restoredChapterKeyRef.current === historyRestoreToken) {
      historyRestorePendingRef.current = false;
      setHistoryRestorePending(false);
      return;
    }

    let cancelled = false;
    const requestVersion = historyRestoreVersionRef.current;
    const applyStartPage = (nextPage: number, consumeStartIntent = false) => {
      if (
        cancelled ||
        requestVersion !== historyRestoreVersionRef.current ||
        !historyRestorePendingRef.current ||
        pagesChapterIdRef.current !== chapterId
      ) {
        return;
      }

      setActivePage(nextPage);
      currentVerticalPageIndexRef.current = nextPage;
      if (readMode === 'vertical') {
        armVerticalRestore(nextPage);
      } else {
        cancelVerticalRestore();
      }
      historyRestorePendingRef.current = false;
      setHistoryRestorePending(false);
      restoredChapterKeyRef.current = consumeStartIntent
        ? `${chapterRestoreKey}:resume`
        : historyRestoreToken;
      stagePendingRecord(nextPage);
      window.setTimeout(() => scrollToPage(nextPage, 'auto'), 0);

      if (consumeStartIntent) {
        const params = new URLSearchParams(searchParams.toString());
        params.delete('startPage');
        router.replace(`/manga/read?${params.toString()}`, { scroll: false });
      }
    };

    // 明確的起始頁（選章第 1 頁、上一話最後一頁）無須等待 history cache/network。
    if (startPageIntent) {
      // 雙頁模式最後一組從倒數第二頁開始，兩頁才會一起出現
      const lastPage =
        readMode === 'double'
          ? Math.max(pages.length - 2, 0)
          : pages.length - 1;
      applyStartPage(startPageIntent === 'last' ? lastPage : 0, true);
      return () => {
        cancelled = true;
      };
    }

    getAllMangaReadRecords()
      .then((records) => {
        const record = records[`${sourceId}+${mangaId}`];
        applyStartPage(
          getReaderStartPage({
            forceFirstPage: false,
            record,
            chapterId,
            pageCount: pages.length,
          })
        );
      })
      .catch(() => applyStartPage(0));

    return () => {
      cancelled = true;
    };
  }, [
    armVerticalRestore,
    cancelVerticalRestore,
    chapterId,
    chapterRestoreKey,
    historyRestoreToken,
    mangaId,
    pages.length,
    readMode,
    router,
    scrollToPage,
    searchParams,
    sourceId,
    stagePendingRecord,
    startPageIntent,
  ]);

  useEffect(() => {
    if (
      historyRestorePending ||
      readMode !== 'vertical' ||
      !pages.length ||
      !mangaId ||
      !sourceId ||
      !chapterId
    )
      return;

    let ticking = false;
    let rafId = 0;
    const updateActivePageFromViewport = () => {
      ticking = false;
      // restore 尚未 settle 時，placeholder／圖片高度仍可能變動；此時反推頁碼
      // 會把正確 target 覆寫成 viewport 中暫時可見的頁。
      if (pendingVerticalRestorePageRef.current !== null) return;
      const nextIndex = getCurrentVerticalPageIndex();
      currentVerticalPageIndexRef.current = nextIndex;
      setActivePage((prev) => (prev === nextIndex ? prev : nextIndex));
      setAtTop(getReaderScrollTop() <= 2);
      setAtEnd(
        getReaderScrollTop() + window.innerHeight >=
          getReaderScrollHeight() - 24
      );
      stagePendingRecord(nextIndex);
    };

    const requestUpdate = () => {
      if (ticking) return;
      ticking = true;
      rafId = window.requestAnimationFrame(updateActivePageFromViewport);
    };

    requestVerticalPageSyncRef.current = requestUpdate;
    requestUpdate();
    window.addEventListener('scroll', requestUpdate, { passive: true });
    document.body.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(requestUpdate);
      verticalPageRefs.current.forEach((node) => {
        if (node) resizeObserver?.observe(node);
      });
    }

    return () => {
      requestVerticalPageSyncRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', requestUpdate);
      document.body.removeEventListener('scroll', requestUpdate);
      window.removeEventListener('resize', requestUpdate);
      resizeObserver?.disconnect();
    };
  }, [
    chapterId,
    historyRestorePending,
    mangaId,
    pages,
    readMode,
    sourceId,
    stagePendingRecord,
  ]);

  useEffect(() => {
    if (readMode !== 'horizontal' || historyRestorePending) return;
    const container = horizontalContainerRef.current;
    if (!container) return;

    const onScroll = () => {
      const left = Math.abs(container.scrollLeft);
      const page = getHorizontalPageIndex(
        left,
        container.clientWidth,
        pageGap,
        pages.length
      );
      setActivePage(page);
      // 最後一頁後面還有一格「讀完了」，過半就算到了
      setAtEnd(
        left >=
          getHorizontalPageOffset(
            pages.length - 0.5,
            container.clientWidth,
            pageGap
          )
      );
      stagePendingRecord(page);
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [
    historyRestorePending,
    pageGap,
    pages.length,
    readMode,
    stagePendingRecord,
  ]);

  useEffect(() => {
    if (!pages.length || historyRestorePending) {
      previousReadModeRef.current = readMode;
      return;
    }

    const previousReadMode = previousReadModeRef.current;
    previousReadModeRef.current = readMode;
    if (previousReadMode === readMode) return;

    const targetPage = Math.min(
      Math.max(activePage, 0),
      Math.max(pages.length - 1, 0)
    );

    window.setTimeout(() => scrollToPage(targetPage, 'auto'), 0);
  }, [activePage, historyRestorePending, pages.length, readMode, scrollToPage]);

  useEffect(() => {
    const currentPageIndex =
      readMode === 'vertical'
        ? currentVerticalPageIndexRef.current
        : activePage;
    stagePendingRecord(currentPageIndex);
  }, [activePage, readMode, stagePendingRecord]);

  useEffect(() => {
    if (typeof window === 'undefined' || !pages.length || historyRestorePending)
      return;

    const anchorPage = getPreloadAnchorPage();
    const preloadTargets = pages.slice(
      anchorPage + 1,
      anchorPage + 1 + PRELOAD_PAGE_COUNT
    );

    preloadTargets.forEach((page) => {
      const resolvedUrl = processImageUrl(page);
      if (!resolvedUrl || preloadedImageUrlsRef.current.has(resolvedUrl))
        return;

      const img = new window.Image();
      img.decoding = 'async';
      img.src = resolvedUrl;
      preloadedImageUrlsRef.current.add(resolvedUrl);
    });
  }, [activePage, historyRestorePending, pages, readMode]);

  useEffect(() => {
    if (!mangaId || !sourceId || !chapterId) return;

    const stageVisibleVerticalPage = () => {
      if (
        readMode !== 'vertical' ||
        pendingVerticalRestorePageRef.current !== null ||
        !verticalPageRefs.current.some((node) => node?.isConnected)
      ) {
        return;
      }

      const pageIndex = getCurrentVerticalPageIndex();
      const pending = pendingRecordRef.current;
      if (
        pending?.sourceId === sourceId &&
        pending.mangaId === mangaId &&
        pending.chapterId === chapterId &&
        pending.pageIndex === pageIndex
      ) {
        return;
      }
      currentVerticalPageIndexRef.current = pageIndex;
      stagePendingRecord(pageIndex);
    };

    const flushPendingRecord = () => {
      const record = pendingRecordRef.current;
      if (
        !record ||
        !pendingRecordDirtyRef.current ||
        saveInFlightRef.current
      ) {
        return;
      }

      const version = pendingRecordVersionRef.current;
      const recordToSave = { ...record, saveTime: Date.now() };

      // 先認領這個版本。儲存途中若使用者翻頁，新版會重新設 dirty；
      // 舊 Promise settle 時不得清掉或覆蓋新版 pending record。
      pendingRecordDirtyRef.current = false;
      saveInFlightRef.current = true;
      void saveMangaReadRecord(
        recordToSave.sourceId,
        recordToSave.mangaId,
        recordToSave
      )
        .catch(() => {
          // storage layer 已顯示錯誤並 recovery；不立即重試，保留 dirty 給下個 interval。
          if (pendingRecordVersionRef.current === version) {
            pendingRecordDirtyRef.current = true;
          }
        })
        .finally(() => {
          saveInFlightRef.current = false;
          if (
            pendingRecordDirtyRef.current &&
            pendingRecordVersionRef.current !== version
          ) {
            queueMicrotask(flushPendingRecord);
          }
        });
    };

    const stageAndFlushVisibleRecord = () => {
      stageVisibleVerticalPage();
      flushPendingRecord();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stageAndFlushVisibleRecord();
      }
    };

    const intervalId = window.setInterval(
      stageAndFlushVisibleRecord,
      SAVE_INTERVAL_MS
    );
    window.addEventListener('pagehide', stageAndFlushVisibleRecord);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      // React cleanup 可能晚於 DOM/ref detach，只能寫先前同步 stage 的 record。
      flushPendingRecord();
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', stageAndFlushVisibleRecord);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [chapterId, mangaId, readMode, sourceId, stagePendingRecord]);

  useEffect(() => {
    if (!mangaId || !sourceId || !chapterId || !ownedMangaDetail) return;

    const key = `${sourceId}+${mangaId}`;
    const orderedChapters = orderMangaChapters(ownedMangaDetail.chapters || []);
    const latestChapter = orderedChapters[orderedChapters.length - 1];
    // 未读数只代表「cron 侦测到的新章节」；进入阅读器即视为已看过更新，故归零。

    const clearPendingShelfSync = () => {
      const pending = shelfSyncAttemptRef.current;
      if (pending?.timer !== null && pending?.timer !== undefined) {
        window.clearTimeout(pending.timer);
      }
      shelfSyncAttemptRef.current = null;
    };
    const item = shelf[key];
    if (!item) {
      clearPendingShelfSync();
      return;
    }
    const nextItem: MangaShelfItem = {
      ...item,
      lastChapterId: chapterId,
      lastChapterName: chapterName,
      latestChapterId: latestChapter?.id || item.latestChapterId,
      latestChapterName: latestChapter?.name || item.latestChapterName,
      latestChapterCount: orderedChapters.length || item.latestChapterCount,
      unreadChapterCount: 0,
    };
    const changed =
      nextItem.lastChapterId !== item.lastChapterId ||
      nextItem.lastChapterName !== item.lastChapterName ||
      nextItem.latestChapterId !== item.latestChapterId ||
      nextItem.latestChapterName !== item.latestChapterName ||
      nextItem.latestChapterCount !== item.latestChapterCount ||
      nextItem.unreadChapterCount !== item.unreadChapterCount;
    if (!changed) {
      if (shelfSyncAttemptRef.current?.inflight === false) {
        clearPendingShelfSync();
      }
      return;
    }
    const syncSignature = JSON.stringify([
      key,
      nextItem.lastChapterId,
      nextItem.lastChapterName,
      nextItem.latestChapterId,
      nextItem.latestChapterName,
      nextItem.latestChapterCount,
      nextItem.unreadChapterCount,
    ]);
    if (shelfSyncAttemptRef.current?.signature === syncSignature) return;
    clearPendingShelfSync();

    const sync = (retriesLeft: number) => {
      const pending = shelfSyncAttemptRef.current;
      if (!pending || pending.signature !== syncSignature) return;
      pending.inflight = true;
      pending.timer = null;
      saveMangaShelf(sourceId, mangaId, nextItem)
        .then(() => {
          if (shelfSyncAttemptRef.current?.signature === syncSignature) {
            shelfSyncAttemptRef.current = null;
          }
        })
        .catch((error) => {
          const current = shelfSyncAttemptRef.current;
          if (!current || current.signature !== syncSignature) return;
          if (error instanceof MangaShelfMutationCancelledError) {
            shelfSyncAttemptRef.current = null;
            return;
          }
          current.inflight = false;
          if (retriesLeft <= 0) return;
          current.timer = window.setTimeout(() => {
            sync(retriesLeft - 1);
          }, SHELF_SYNC_RETRY_MS);
        });
    };

    shelfSyncAttemptRef.current = {
      inflight: false,
      signature: syncSignature,
      timer: null,
    };
    sync(1);
  }, [chapterId, chapterName, mangaId, ownedMangaDetail, shelf, sourceId]);

  /** 單頁、雙頁再往後就是「讀完了」 */
  const isLastPageVisible =
    pages.length > 0 &&
    (readMode === 'double'
      ? activePage >= Math.max(pages.length - 2, 0)
      : activePage >= pages.length - 1);

  const previousChapter = useMemo<MangaChapter | null>(
    () => getPreviousMangaChapter(ownedMangaDetail?.chapters || [], chapterId),
    [chapterId, ownedMangaDetail?.chapters]
  );
  /** 確定本來就是第一話才不問；章節清單還在讀或讀不到時照樣開，面板會說明 */
  const canAskPreviousChapter =
    Boolean(previousChapter) ||
    ownedMangaDetailLoading ||
    Boolean(ownedMangaDetailError);

  /** 章節開頭：直式捲在最上面，其他模式停在第一頁（雙頁是第一組） */
  const isAtChapterStart = () =>
    readMode === 'vertical'
      ? getReaderScrollTop() <= 2
      : activePage <= 0 && !atEnd;

  const clampPage = (page: number) => {
    if (!pages.length) return 0;
    return Math.min(Math.max(page, 0), pages.length - 1);
  };

  const changeReadMode = (nextMode: ReadMode) => {
    if (nextMode === readMode) return;
    setAtEnd(false);
    cancelVerticalRestore();
    if (nextMode === 'vertical' && !historyRestorePendingRef.current) {
      currentVerticalPageIndexRef.current = activePage;
      armVerticalRestore(activePage);
    }
    setReadMode(nextMode);
  };

  const seekToPage = (page: number, behavior: ScrollBehavior = 'smooth') => {
    const nextPage = clampPage(page);
    // slider／目前章節選擇取得 page ownership，讓仍在飛行的 history query 失效。
    historyRestoreVersionRef.current += 1;
    historyRestorePendingRef.current = false;
    setHistoryRestorePending(false);
    restoredChapterKeyRef.current = historyRestoreToken;
    setActivePage(nextPage);
    setAtEnd(false);
    if (readMode === 'vertical') {
      currentVerticalPageIndexRef.current = nextPage;
      armVerticalRestore(nextPage);
    } else {
      cancelVerticalRestore();
    }
    stagePendingRecord(nextPage);
    window.setTimeout(() => scrollToPage(nextPage, behavior), 0);
  };

  /** 垂直模式翻頁是視窗滾動，水平模式是容器捲動，單頁／雙頁則直接換頁碼。 */
  const stepPage = (direction: 1 | -1) => {
    // 已在第一頁還往前：問要不要回上一話，而不是什麼都不做
    if (direction === -1 && isAtChapterStart()) {
      if (canAskPreviousChapter) setSheet('previous');
      return;
    }
    if (readMode !== 'vertical' && atEnd) {
      if (direction === -1) seekToPage(activePage);
      return;
    }
    const narrowDouble =
      readMode === 'double' && window.matchMedia(TALL_SCREEN).matches;
    const canScrollForward =
      getReaderScrollTop() + window.innerHeight < getReaderScrollHeight() - 24;
    if (
      readMode === 'vertical' ||
      (narrowDouble && direction === 1 && canScrollForward)
    ) {
      // 上下列蓋住的地方看不到，捲的距離要扣掉，才不會漏看一截
      const visibleHeight =
        (bottomBarRef.current?.getBoundingClientRect().top ??
          window.innerHeight) -
        (topBarRef.current?.getBoundingClientRect().bottom ?? 0);
      scrollReaderBy(direction * visibleHeight * 0.85, 'smooth');
      return;
    }
    if (direction === 1 && isLastPageVisible) {
      setAtEnd(true);
      if (readMode === 'horizontal') scrollToPage(pages.length, 'smooth');
      else window.setTimeout(() => scrollReaderTo(0, 'auto'), 0);
      return;
    }

    // 水平模式一次一頁、雙頁一次兩頁；scrollToPage 對單頁／雙頁是 no-op。
    const pageStep = readMode === 'double' ? 2 : 1;
    const nextPage = clampPage(activePage + direction * pageStep);
    setActivePage(nextPage);
    stagePendingRecord(nextPage);
    scrollToPage(nextPage, 'smooth');
    if (narrowDouble && direction === 1 && nextPage !== activePage) {
      window.setTimeout(() => scrollReaderTo(0, 'auto'), 0);
    }
  };

  const nextChapter = useMemo<MangaChapter | null>(
    () => getNextMangaChapter(ownedMangaDetail?.chapters || [], chapterId),
    [chapterId, ownedMangaDetail?.chapters]
  );
  const volumeSkipChapter = useMemo<MangaChapter | null>(
    () => getMangaVolumeSkipTarget(ownedMangaDetail?.chapters || [], chapterId),
    [chapterId, ownedMangaDetail?.chapters]
  );

  const chapterList = useMemo(
    () => orderMangaChapters(ownedMangaDetail?.chapters || []),
    [ownedMangaDetail?.chapters]
  );

  const sourceCommentsUrl =
    chapterList.find((chapter) => chapter.id === chapterId)?.realUrl ||
    ownedMangaDetail?.realUrl;
  const shelfKey = `${sourceId}+${mangaId}`;
  const inShelf = Boolean(shelf[shelfKey]);
  const toggleReaderShelf = useCallback(async () => {
    if (!ownedMangaDetail || !shelfLoaded || shelfSaving) return;
    const pendingSync = shelfSyncAttemptRef.current;
    if (pendingSync?.timer !== null && pendingSync?.timer !== undefined) {
      window.clearTimeout(pendingSync.timer);
    }
    shelfSyncAttemptRef.current = null;
    setShelfSaving(true);
    try {
      const removed = shelf[shelfKey];
      if (removed) {
        await deleteMangaShelf(sourceId, mangaId);
        toast('已移出書架', {
          act: '復原',
          onAct: () => {
            // 失敗時 db.client 會自己提示
            saveMangaShelf(sourceId, mangaId, removed).catch(() => undefined);
          },
        });
      } else {
        await saveMangaShelf(
          sourceId,
          mangaId,
          buildMangaShelfItem({
            detail: ownedMangaDetail,
            currentChapter: { id: chapterId, name: chapterName },
            unreadChapterCount: 0,
          })
        );
        toast('已加入書架');
      }
    } catch {
      // db.client 已顯示錯誤並用伺服器狀態回復 optimistic cache。
    } finally {
      setShelfSaving(false);
    }
  }, [
    chapterId,
    chapterName,
    mangaId,
    ownedMangaDetail,
    shelf,
    shelfKey,
    shelfLoaded,
    shelfSaving,
    sourceId,
  ]);

  /**
   * 使用者明確點章節列表／下一話時一律從第 1 頁開始；第一頁再往前的「上一話」
   * 從最後一頁接著往回看。這是導航意圖，不等同從書架／歷史進來的「繼續閱讀」。
   */
  const chapterReadHref = (
    chapter: MangaChapter,
    startAt: 'first' | 'last' = 'first'
  ) =>
    buildMangaReadHref({
      mangaId,
      sourceId,
      chapterId: chapter.id,
      title,
      cover,
      sourceName,
      chapterName: chapter.name,
      returnTo,
      startAt,
    });

  /** 換話、換來源都蓋掉目前這一筆紀錄，按一次返回就離開整段閱讀 */
  const go = (event: MouseEvent<HTMLElement>, href: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setSheet(null);
    router.replace(href);
  };

  /** 「下一話」遇到夾在話中間的單行本先問，不直接進去 */
  const goNextChapter = (event: MouseEvent<HTMLElement>) => {
    if (!nextChapter) return;
    if (!volumeSkipChapter) {
      go(event, chapterReadHref(nextChapter));
      return;
    }
    event.preventDefault();
    setSheet('volume');
  };

  const retryDetail = () => {
    setDetailRetryToken((token) => token + 1);
    toast('正在重新讀章節清單');
  };

  const detailHref = buildMangaDetailHref({
    mangaId,
    sourceId,
    title,
    cover,
    sourceName,
    returnTo,
  });

  const goDetail = (event: MouseEvent<HTMLElement>) => {
    if (!cameFromDetail(mangaId)) {
      go(event, detailHref);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    goBack(router, detailHref);
  };

  const pagedItems = useMemo(() => {
    if (readMode === 'single') {
      return pages[activePage] ? [pages[activePage]] : [];
    }
    if (readMode === 'double') {
      return pages.slice(activePage, activePage + 2);
    }
    return [];
  }, [activePage, pages, readMode]);

  const readerReady = pages.length > 0 && !historyRestorePending;

  /*
   * 水平容器在 readerReady 那一輪才掛上；applyStartPage 的 setTimeout 可能在它掛上前就跑掉，
   * 頁碼已是目標頁、畫面卻停在第 1 頁（「上一話」從最後一頁接著看就是這樣壞的）。
   * 掛上的那一刻在繪製前補捲一次。
   */
  const activePageRef = useRef(activePage);
  activePageRef.current = activePage;
  useLayoutEffect(() => {
    if (readerReady && readMode === 'horizontal') {
      scrollToPage(activePageRef.current, 'auto');
    }
  }, [readerReady, readMode, scrollToPage]);

  useEffect(() => {
    if (!readerReady) return undefined;
    const timer = window.setTimeout(() => setTipVisible(false), 4000);
    return () => window.clearTimeout(timer);
  }, [readerReady]);

  // 本話載好後在背景預熱下一話的內頁清單（伺服器端快取），讀完按下一話不必再等來源站
  const nextChapterId = nextChapter?.id;
  useEffect(() => {
    if (!readerReady || !nextChapterId) return undefined;
    const timer = window.setTimeout(() => {
      fetch(
        `/api/manga/pages?chapterId=${encodeURIComponent(nextChapterId)}`
      ).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [nextChapterId, readerReady]);

  /** 直式點哪裡都是開關控制列；左右翻頁的模式點兩側是翻頁。控制列開著時點哪裡都先收起來 */
  const tapReader = (x: number) => {
    const zone = getMangaTapZone(x, window.innerWidth);
    if (controlsVisible || readMode === 'vertical' || zone === 'center') {
      setControlsVisible(!controlsVisible);
      return;
    }
    stepPage(getMangaTurn(zone, rtl));
  };
  // 圖上的單擊要等雙擊時間窗過了才動作，那時要用最新的頁碼
  const tapReaderRef = useRef(tapReader);
  tapReaderRef.current = tapReader;

  const handleReaderClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('a, button, input, select, label')) return;

    const image = target.closest('img');
    if (!image) {
      lastImageTapRef.current = null;
      tapReader(event.clientX);
      return;
    }
    // 圖上單擊要等雙擊時間窗過了才翻頁或開關控制列；雙擊則放大點到的位置
    if (controlsTapTimerRef.current !== null) {
      window.clearTimeout(controlsTapTimerRef.current);
      controlsTapTimerRef.current = null;
    }
    const tap = { time: event.timeStamp, x: event.clientX, y: event.clientY };
    if (isMangaDoubleTap(lastImageTapRef.current, tap)) {
      lastImageTapRef.current = null;
      const rect = image.getBoundingClientRect();
      // 還沒載好的圖沒有尺寸可放大
      if (image.naturalWidth > 0 && rect.width > 0 && rect.height > 0) {
        setZoomTarget({
          src: image.currentSrc || image.src,
          alt: image.alt,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
          point: { x: tap.x, y: tap.y },
        });
      }
      return;
    }
    lastImageTapRef.current = tap;
    controlsTapTimerRef.current = window.setTimeout(() => {
      controlsTapTimerRef.current = null;
      tapReaderRef.current(tap.x);
    }, MANGA_DOUBLE_TAP_MS);
  };

  const handleReaderTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    edgePullStartRef.current = null;
    if (event.touches.length !== 1) return;
    const atStart =
      readMode === 'vertical'
        ? getReaderScrollTop() <= 2
        : readMode === 'horizontal' && !canSwipe(event.target, rtl ? -1 : 1);
    if (!atStart) return;
    const touch = event.touches[0];
    edgePullStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  // 左右滑到頭再滑，瀏覽器會當成「回上一頁」離開閱讀器；React 的 onTouchMove 擋不了
  useEffect(() => {
    const container = horizontalContainerRef.current;
    if (!readerReady || readMode !== 'horizontal' || !container) {
      return undefined;
    }
    let from = { x: 0, y: 0 };
    const start = (event: globalThis.TouchEvent) => {
      const touch = event.touches[0];
      from = { x: touch.clientX, y: touch.clientY };
    };
    const move = (event: globalThis.TouchEvent) => {
      const touch = event.touches[0];
      const dx = touch.clientX - from.x;
      if (
        event.cancelable &&
        event.touches.length === 1 &&
        Math.abs(dx) > Math.abs(touch.clientY - from.y) &&
        !canSwipe(event.target, dx)
      ) {
        event.preventDefault();
      }
    };
    container.addEventListener('touchstart', start, { passive: true });
    container.addEventListener('touchmove', move, { passive: false });
    return () => {
      container.removeEventListener('touchstart', start);
      container.removeEventListener('touchmove', move);
    };
  }, [readerReady, readMode]);

  /** 第一頁再往前拉（直式往下、水平往前一頁的方向）、頁面沒跟著動，就問要不要回上一話 */
  const handleReaderTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = edgePullStartRef.current;
    edgePullStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const [along, across] =
      readMode === 'vertical' ? [dy, dx] : [rtl ? -dx : dx, dy];
    if (
      along > EDGE_PULL_PX &&
      along > Math.abs(across) * 1.5 &&
      isAtChapterStart() &&
      canAskPreviousChapter
    ) {
      setSheet('previous');
    }
  };

  // 讀最新 state 與非 memo 的 stepPage，故每次 render 重綁
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // 面板、放大檢視開著時不翻後面的頁；Esc 由它們自己關（lib/layers）
      if (sheet || zoomTarget || !readerReady) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      // 焦點在按鈕／連結上時 Space 是啟動元件，不能攔成翻頁
      if (event.key === ' ' && target?.closest('button, a')) return;

      const turnRtl = rtl && readMode !== 'vertical';
      const directions: Record<string, 1 | -1> = {
        ArrowRight: getMangaTurn('right', turnRtl),
        ArrowLeft: getMangaTurn('left', turnRtl),
        PageDown: 1,
        PageUp: -1,
        ' ': 1,
      };
      const direction = directions[event.key];
      if (!direction) return;
      // Space 不 preventDefault 會再吃一次瀏覽器原生捲動。
      event.preventDefault();
      stepPage(direction);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const renderPage = (index: number, loading: 'eager' | 'lazy') =>
    failedPages.has(index) ? (
      <MangaPageFail page={index + 1} onRetry={() => retryPage(index)} />
    ) : (
      <MangaPageImage
        key={getPageRenderKey(index)}
        pageNumber={index + 1}
        showLoading={Math.abs(index - activePage) <= PRELOAD_PAGE_COUNT + 1}
        originalSrc={pages[index]}
        displaySrc={getPageDisplaySrc(pages[index], index)}
        alt={`第 ${index + 1} 頁`}
        className='ui-mg-pg'
        loading={loading}
        retryOnError={false}
        onLoad={() => handleImageSettled(index, true)}
        onError={() => handleImageSettled(index, false)}
      />
    );

  const chapterEnd = (
    <MangaReadEnd
      chapterId={chapterId}
      chapterName={chapterName}
      chapters={chapterList}
      next={nextChapter}
      nextHref={nextChapter ? chapterReadHref(nextChapter) : undefined}
      loading={ownedMangaDetailLoading}
      error={ownedMangaDetailError}
      commentsUrl={sourceCommentsUrl}
      detailHref={detailHref}
      onNext={goNextChapter}
      onRetry={retryDetail}
      onDetail={goDetail}
    />
  );

  const otherSources = {
    title: searchParams.get('title') ?? '',
    sourceId,
    mangaId,
    returnTo,
  };
  const scaleClass = scaleMode === 'original' ? ' ui-org' : '';

  if (pagesError) {
    return (
      <MangaReadFail
        error={pagesError}
        title={namesHidden || pagesError === 'safe' ? '漫畫' : title}
        chapterLabel={
          namesHidden ? '這一話' : getMangaChapterLabel(chapterName)
        }
        sourceName={namesHidden ? '來源' : sourceName}
        savedPage={savedPage}
        detailHref={detailHref}
        others={otherSources}
        onRetry={() => setPagesRetryToken((token) => token + 1)}
        onGo={go}
        onDetail={goDetail}
      />
    );
  }

  return (
    <div className='ui ui-mg-rd'>
      {!readerReady ? (
        // 安全模式下，伺服器還沒放行前不露出是哪一話、哪個來源
        <MangaReadWait
          back={detailHref}
          label={`正在打開${
            namesHidden ? '這一話' : getMangaChapterLabel(chapterName)
          }`}
          sourceName={namesHidden ? undefined : sourceName}
          acts={
            otherSources.title && (
              <Btn icon={Replace} onClick={() => setSheet('sources')}>
                換別的來源
              </Btn>
            )
          }
        >
          {savedPage !== null && savedPage > 1 && (
            <>
              打開後會回到上次的第 <span className='ui-num'>{savedPage}</span>{' '}
              頁。
            </>
          )}
        </MangaReadWait>
      ) : (
        <>
          <Btn
            className='ui-mg-kb'
            aria-expanded={controlsVisible}
            onClick={() => setControlsVisible(!controlsVisible)}
          >
            {controlsVisible ? '收起選單' : '打開選單'}
          </Btn>
          {controlsVisible ? (
            <MangaReaderBars
              topRef={topBarRef}
              bottomRef={bottomBarRef}
              title={title}
              chapterName={chapterName}
              page={activePage}
              pageCount={pages.length}
              previousChapter={{
                href: previousChapter
                  ? chapterReadHref(previousChapter)
                  : undefined,
                disabled: !previousChapter && !ownedMangaDetailError,
                onClick: (event) =>
                  previousChapter
                    ? go(event, chapterReadHref(previousChapter))
                    : retryDetail(),
              }}
              nextChapter={{
                href: nextChapter ? chapterReadHref(nextChapter) : undefined,
                disabled: !nextChapter && !ownedMangaDetailError,
                checking: !nextChapter && ownedMangaDetailLoading,
                onClick: (event) =>
                  nextChapter ? goNextChapter(event) : retryDetail(),
              }}
              canStepBack={
                canAskPreviousChapter ||
                atEnd ||
                (readMode === 'vertical' ? !atTop : activePage > 0)
              }
              canStepForward={!atEnd}
              inShelf={inShelf}
              shelfDisabled={!ownedMangaDetail || !shelfLoaded || shelfSaving}
              onBack={() => goBack(router, detailHref)}
              onSeek={(page) => seekToPage(page, 'auto')}
              onStep={stepPage}
              onChapters={() => setSheet('chapters')}
              onSettings={() => setSheet('settings')}
              onReload={reloadCurrentPage}
              onShelf={() => void toggleReaderShelf()}
            />
          ) : (
            <>
              <span className='ui-mg-no ui-num'>
                {activePage + 1} / {pages.length}
              </span>
              {tipVisible && !sheet && (
                <p className='ui-toast' role='status'>
                  點一下畫面中間，會出現選單
                </p>
              )}
            </>
          )}

          <div
            className='ui-mg-in'
            onClick={handleReaderClick}
            onTouchStart={handleReaderTouchStart}
            onTouchEnd={handleReaderTouchEnd}
          >
            {readMode === 'vertical' ? (
              <div className={`ui-mg-v${scaleClass}`} style={{ gap: pageGap }}>
                {pages.map((page, index) => (
                  <div
                    key={`${page}-${index}`}
                    ref={(node) => {
                      verticalPageRefs.current[index] = node;
                    }}
                    data-index={index}
                    className='ui-mg-f'
                    style={{
                      minHeight:
                        failedPages.has(index) ||
                        loadedVerticalPagesRef.current.has(index)
                          ? undefined
                          : '100dvh',
                    }}
                  >
                    {(failedPages.has(index) ||
                      !verticalRestoreActive ||
                      loadedVerticalPagesRef.current.has(index) ||
                      shouldEagerLoadVerticalRestorePage(
                        index,
                        pendingVerticalRestorePageRef.current ?? -1,
                        PRELOAD_PAGE_COUNT
                      )) &&
                      renderPage(index, getImageLoadingStrategy(index))}
                  </div>
                ))}
                {chapterEnd}
              </div>
            ) : readMode === 'horizontal' ? (
              <div
                ref={horizontalContainerRef}
                className={`ui-mg-h${scaleClass}`}
                style={{ gap: pageGap, direction: rtl ? 'rtl' : 'ltr' }}
              >
                {pages.map((page, index) => (
                  <div key={`${page}-${index}`} className='ui-mg-f'>
                    {renderPage(index, getImageLoadingStrategy(index))}
                  </div>
                ))}
                <div>{chapterEnd}</div>
              </div>
            ) : atEnd ? (
              <div className='ui-mg-en'>
                <div className='ui-mg-ps'>
                  {renderPage(pages.length - 1, 'eager')}
                </div>
                {chapterEnd}
              </div>
            ) : (
              <div
                className={`ui-mg-s${scaleClass}${
                  readMode === 'double' ? ' ui-two' : ''
                }`}
                style={{ direction: rtl ? 'rtl' : 'ltr' }}
              >
                {pagedItems.map((page, index) => (
                  <div
                    key={`${page}-${activePage + index}`}
                    className='ui-mg-f'
                  >
                    {renderPage(activePage + index, 'eager')}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 面板的點擊會沿著 React 樹往上傳，不能放進上面那塊閱讀區 */}
      <MangaSettingsSheet
        open={sheet === 'settings'}
        onClose={() => setSheet(null)}
        readMode={readMode}
        rtl={rtl}
        scaleMode={scaleMode}
        pageGap={pageGap}
        onReadMode={changeReadMode}
        onRtl={(next) => {
          setRtl(next);
          window.localStorage.setItem(
            READ_DIRECTION_STORAGE_KEY,
            next ? 'rtl' : 'ltr'
          );
        }}
        onScaleMode={setScaleMode}
        onPageGap={setPageGap}
      />
      <MangaChapterSheet
        open={sheet === 'chapters'}
        onClose={() => setSheet(null)}
        chapters={chapterList}
        current={{ id: chapterId, page: activePage, pageCount: pages.length }}
        currentName={chapterName}
        loading={ownedMangaDetailLoading}
        error={ownedMangaDetailError}
        onRetry={retryDetail}
        newestFirst={chapterListDesc}
        onOrder={setChapterListDesc}
        hrefFor={(chapter) => chapterReadHref(chapter)}
        onPick={(event, chapter) => {
          if (chapter.id !== chapterId) {
            go(event, chapterReadHref(chapter));
            return;
          }
          // 網址沒變、Next 不會換頁，明確再點目前這一話也要從第 1 頁開始
          event.preventDefault();
          setSheet(null);
          seekToPage(0, 'auto');
        }}
      />
      <MangaPreviousSheet
        open={sheet === 'previous'}
        onClose={() => setSheet(null)}
        chapterName={chapterName}
        previous={previousChapter}
        loading={ownedMangaDetailLoading}
        error={ownedMangaDetailError}
        onRetry={retryDetail}
        hrefFor={chapterReadHref}
        onGo={go}
      />
      <MangaVolumeSheet
        open={sheet === 'volume'}
        onClose={() => setSheet(null)}
        volume={nextChapter}
        skipTo={volumeSkipChapter}
        hrefFor={(chapter) => chapterReadHref(chapter)}
        onGo={go}
      />
      <Sheet
        open={sheet === 'sources'}
        onClose={() => setSheet(null)}
        title='換別的來源'
        sub='會打開它的介紹頁，這裡的進度還在'
      >
        <MangaOtherSources {...otherSources} onGo={go} />
      </Sheet>

      {zoomTarget && (
        <MangaZoomViewer
          target={zoomTarget}
          onClose={() => setZoomTarget(null)}
        />
      )}
    </div>
  );
}
