'use client';

import { BookX, ExternalLink, FileText, LoaderCircle } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import '@/styles/ui/books.css';

import { saveBookReadRecord } from '@/lib/book.db.client';
import {
  BookChapter,
  BookChapterContent,
  BookReadManifest,
  BookReadRecord,
} from '@/lib/book.types';
import {
  buildBookCacheKey,
  deleteCachedBookFile,
  enforceBookCacheLimit,
  getCachedBookFile,
  putCachedBookFile,
  touchCachedBookFile,
} from '@/lib/book-cache.client';
import {
  BookRouteCacheItem,
  buildBookDetailPath,
  cacheBookDetail,
  getBookRouteCache,
} from '@/lib/book-route-cache.client';
import { replaceUrl } from '@/lib/layers';

import { Btn, Empty, toast } from '@/components/ui';

import { chapterHtml } from './chapter-html';
import { watchPastEnd } from './past-end';
import {
  ChapterEnd,
  openHint,
  Opening,
  ReaderFrame,
  ReadFailed,
  SettingsSheet,
  TocSheet,
  useReaderPanel,
  VoiceSheet,
} from './ReaderFrame';
import { ReaderMode, ReaderSettings, useReaderSettings } from './settings';
import {
  chapterStops,
  isSameTocTarget,
  normalizeHrefForMatch,
  stopAt,
  tocChapters,
  TocItem,
} from './toc';
import { useBookTts } from './useBookTts';

declare global {
  interface Window {
    ePub?: (input: string | ArrayBuffer) => EpubBookInstance;
    JSZip?: unknown;
  }
}

interface EpubLocation {
  start?: {
    cfi?: string;
    href?: string;
    index?: number;
    displayed?: { chapter?: string };
  };
  end?: { cfi?: string };
}

interface EpubNavigation {
  toc?: TocItem[];
}

interface EpubSection {
  href: string;
  /** 讀過的章節才有 */
  document?: Document;
  prev?: () => EpubSection | undefined;
  next?: () => EpubSection | undefined;
}

interface EpubContents {
  document: Document;
  cfiFromRange: (range: Range) => string;
}

interface EpubView {
  /** 字變多變少後，把這一章的書頁撐到剛好 */
  expand: () => void;
}

interface EpubBookInstance {
  on?: (event: 'openFailed', callback: () => void) => void;
  renderTo: (
    element: HTMLElement,
    options: Record<string, string | boolean>
  ) => EpubRendition;
  locations?: {
    percentageFromCfi?: (cfi: string) => number;
    generate?: (chars?: number) => Promise<void>;
  };
  loaded?: {
    navigation?: Promise<EpubNavigation>;
  };
  navigation?: EpubNavigation;
  spine?: {
    spineItems?: EpubSection[];
    get: (target?: number | string) => EpubSection | null;
    hooks?: {
      content: { register: (hook: (page: Document) => void) => void };
    };
  };
  ready?: Promise<unknown>;
  destroy?: () => void;
}

interface EpubRendition {
  display: (target?: string) => Promise<void>;
  on: {
    (event: 'relocated', callback: (location: EpubLocation) => void): void;
    (event: 'click', callback: (event: MouseEvent) => void): void;
  };
  getContents?: () => EpubContents[];
  getRange?: (cfi: string) => Range | undefined;
  views?: () => { forEach: (visit: (view: EpubView) => void) => void };
  reportLocation?: () => void;
  /** 還沒開始排版時沒有 */
  manager?: unknown;
  resize?: () => void;
  prev?: () => void;
  next?: () => void;
  destroy?: () => void;
}

interface ScrolledReadingPosition {
  href: string;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  updatedAt: number;
}

const SCROLLED_POSITION_STORAGE_KEY = 'books_epub_scrolled_positions';
const SAVE_INTERVAL_MS = 10000;
const CHAPTER_SAVE_INTERVAL_MS = 20000;

function loadScriptOnce(selector: string, src: string, errorMessage: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(
      selector
    ) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error(errorMessage)),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    if (selector.includes('jszip')) script.dataset.jszip = 'true';
    if (selector.includes('epubjs')) script.dataset.epubjs = 'true';
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => {
      // 留著壞掉的標籤，再試一次就會一直等它載入
      script.remove();
      reject(new Error(errorMessage));
    };
    document.body.appendChild(script);
  });
}

async function loadEpubScript() {
  if (window.ePub && window.JSZip) return;
  if (!window.JSZip) {
    await loadScriptOnce(
      'script[data-jszip]',
      'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
      'JSZip 加载失败'
    );
  }
  if (!window.ePub) {
    await loadScriptOnce(
      'script[data-epubjs]',
      'https://cdn.jsdelivr.net/npm/epubjs/dist/epub.min.js',
      'epub.js 加载失败'
    );
  }
}

function buildScrolledPositionKey(
  sourceId: string,
  bookId: string,
  href?: string
) {
  return `${sourceId}::${bookId}::${normalizeHrefForMatch(href)}`;
}

function loadScrolledPositions(): Record<string, ScrolledReadingPosition> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SCROLLED_POSITION_STORAGE_KEY);
    return raw
      ? (JSON.parse(raw) as Record<string, ScrolledReadingPosition>)
      : {};
  } catch {
    return {};
  }
}

function saveScrolledPosition(
  sourceId: string,
  bookId: string,
  position: ScrolledReadingPosition
) {
  if (typeof window === 'undefined') return;
  const all = loadScrolledPositions();
  all[buildScrolledPositionKey(sourceId, bookId, position.href)] = position;
  localStorage.setItem(SCROLLED_POSITION_STORAGE_KEY, JSON.stringify(all));
}

function getScrolledPosition(
  sourceId: string,
  bookId: string,
  href?: string
): ScrolledReadingPosition | null {
  const all = loadScrolledPositions();
  return all[buildScrolledPositionKey(sourceId, bookId, href)] || null;
}

function getIframeScrollMetrics(viewer: HTMLDivElement | null) {
  if (!viewer) return null;

  const iframe = viewer.querySelector('iframe');
  const doc = iframe?.contentDocument;
  const win = iframe?.contentWindow;

  const elementCandidates = [
    viewer,
    ...Array.from(viewer.querySelectorAll('div')),
  ];

  let bestElement: HTMLDivElement | null = null;
  let bestOverflow = 0;
  for (const candidate of elementCandidates) {
    const el = candidate as HTMLDivElement;
    const overflow = el.scrollHeight - el.clientHeight;
    if (overflow > bestOverflow + 8) {
      bestOverflow = overflow;
      bestElement = el;
    }
  }

  const root = doc
    ? doc.scrollingElement || doc.documentElement || doc.body
    : null;
  const rootOverflow = root
    ? Math.max(
        (root.scrollHeight || 0) - (root.clientHeight || win?.innerHeight || 0),
        0
      )
    : 0;

  if (root && rootOverflow >= bestOverflow) {
    return {
      iframe,
      root,
      scrollTop: Math.max(0, win?.scrollY || root.scrollTop || 0),
      scrollHeight: Math.max(
        root.scrollHeight || 0,
        doc?.body?.scrollHeight || 0
      ),
      clientHeight: root.clientHeight || win?.innerHeight || 0,
      setScrollTop: (value: number) => {
        if (typeof root.scrollTo === 'function') {
          root.scrollTo({ top: value, behavior: 'auto' });
        } else {
          root.scrollTop = value;
        }
      },
      addScrollListener: (listener: () => void) =>
        win?.addEventListener('scroll', listener, { passive: true }),
      removeScrollListener: (listener: () => void) =>
        win?.removeEventListener('scroll', listener),
      interactionTarget: root,
    };
  }

  if (bestElement) {
    const scrollElement = bestElement;
    return {
      iframe,
      root: scrollElement,
      scrollTop: Math.max(0, scrollElement.scrollTop || 0),
      scrollHeight: scrollElement.scrollHeight || 0,
      clientHeight: scrollElement.clientHeight || 0,
      setScrollTop: (value: number) => {
        scrollElement.scrollTo({ top: value, behavior: 'auto' });
      },
      addScrollListener: (listener: () => void) =>
        scrollElement.addEventListener('scroll', listener, { passive: true }),
      removeScrollListener: (listener: () => void) =>
        scrollElement.removeEventListener('scroll', listener),
      interactionTarget: scrollElement,
    };
  }

  return null;
}

function computeScrolledTargetScrollTop(
  position: ScrolledReadingPosition,
  currentScrollHeight: number,
  currentClientHeight: number
) {
  const maxSaved = Math.max(0, position.scrollHeight - position.clientHeight);
  const maxCurrent = Math.max(0, currentScrollHeight - currentClientHeight);
  if (maxCurrent <= 0) return 0;
  if (maxSaved <= 0) return Math.min(position.scrollTop, maxCurrent);
  const ratio = Math.max(0, Math.min(1, position.scrollTop / maxSaved));
  return ratio * maxCurrent;
}

function encodeChapterScrollLocator(
  href: string,
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number
) {
  const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
  const ratio =
    maxScrollTop > 0 ? Math.max(0, Math.min(1, scrollTop / maxScrollTop)) : 0;
  return `${href}#scroll=${ratio.toFixed(6)}`;
}

function parseChapterScrollLocator(value?: string) {
  if (!value) return null;
  const match = value.match(/(?:^|[#&?])scroll=([0-9.]+)/);
  if (!match) return null;
  const ratio = Number(match[1]);
  if (!Number.isFinite(ratio)) return null;
  return Math.max(0, Math.min(1, ratio));
}

function getHrefFromScrollLocator(value?: string) {
  if (!value || parseChapterScrollLocator(value) === null) return '';
  return value.split('#scroll=')[0] || '';
}

function getScrolledPositionFromRecord(
  record?: BookReadRecord | null
): ScrolledReadingPosition | null {
  const ratio = parseChapterScrollLocator(record?.locator?.value);
  if (ratio === null) return null;
  const href =
    record?.chapterHref ||
    record?.locator?.href ||
    getHrefFromScrollLocator(record?.locator?.value);
  if (!href) return null;
  return {
    href,
    scrollTop: ratio,
    scrollHeight: 2,
    clientHeight: 1,
    updatedAt: record?.saveTime || Date.now(),
  };
}

/** 左右翻頁時字框自己捲；上下捲動時捲整頁，這個站捲的是 body */
function getChapterScroller(node: HTMLDivElement | null) {
  return node?.closest('.ui-flow') ? document.body : node;
}

function getChapterScrollMetrics(node: HTMLDivElement | null) {
  const {
    scrollTop = 0,
    scrollHeight = 0,
    clientHeight = 0,
  } = getChapterScroller(node) ?? {};
  return {
    scrollTop: Math.max(0, scrollTop),
    scrollHeight,
    clientHeight,
    maxScrollTop: Math.max(0, scrollHeight - clientHeight),
  };
}

function setChapterScrollTop(node: HTMLDivElement | null, top: number) {
  getChapterScroller(node)?.scrollTo({ top, behavior: 'auto' });
}

async function fetchJsonWithRetry<T>(
  url: string,
  init?: RequestInit,
  retries = 2
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, init);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `请求失败: ${res.status}`);
      return json as T;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) =>
          setTimeout(resolve, 300 * (attempt + 1))
        );
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('请求失败');
}

async function downloadBookWithProgress(
  manifest: Pick<BookReadManifest, 'book' | 'format' | 'acquisitionHref'>,
  onProgress: (received: number, total: number | null) => void
): Promise<Blob> {
  const response = await fetch('/api/books/file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceId: manifest.book.sourceId,
      bookId: manifest.book.id,
      format: manifest.format,
      href: manifest.acquisitionHref || undefined,
    }),
    cache: 'force-cache',
  });
  if (!response.ok) throw new Error(`下载电子书失败: ${response.status}`);
  const total = Number(response.headers.get('content-length') || '') || null;
  if (!response.body) {
    const blob = await response.blob();
    onProgress(blob.size, total);
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  let done = false;
  while (!done) {
    const result = await reader.read();
    done = result.done;
    const value = result.value;
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      onProgress(received, total);
    }
  }

  return new Blob(chunks, {
    type: response.headers.get('content-type') || 'application/epub+zip',
  });
}

function ChapterReader({ manifest }: { manifest: BookReadManifest }) {
  const searchParams = useSearchParams();
  /** 從介紹頁挑的那一章，只決定第一次打開讀哪裡 */
  const [initialChapterHref] = useState(searchParams.get('chapterHref') || '');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [chapter, setChapter] = useState<BookChapterContent | null>(null);
  const [settings, changeSettings] = useReaderSettings();
  const [chaptersLoaded, setChaptersLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [listAttempt, setListAttempt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  /** 這一章讀到哪，0–1 */
  const [chapterRatio, setChapterRatio] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const restoredChapterPositionRef = useRef(false);
  const pendingChapterRestoreRatioRef = useRef<number | null>(null);
  /** 往回翻到上一章時停在那一章的最後一頁 */
  const landAtEndRef = useRef(false);
  const lastChapterScrollMetricsRef = useRef<ReturnType<
    typeof getChapterScrollMetrics
  > | null>(null);
  const currentIndexRef = useRef(0);
  const lastChapterSavedLocatorValueRef = useRef(
    manifest.lastRecord?.locator?.value || ''
  );
  const currentChapterHref = chapters[currentIndex]?.href || '';
  const currentChapterTitle =
    chapters[currentIndex]?.title || chapter?.title || '';

  const content = chapter?.content || '';
  const hasImage = /<img\b/i.test(content);
  /** 圖文章節顯示出來的那塊，聽書唸這裡的字 */
  const htmlRef = useRef<HTMLDivElement>(null);
  const flow = settings.mode === 'scrolled';

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const buildChapterReadRecord = useCallback(
    (item: BookChapter, index: number): BookReadRecord => {
      const currentMetrics = getChapterScrollMetrics(scrollRef.current);
      const savedMetrics = lastChapterScrollMetricsRef.current;
      const { scrollTop, scrollHeight, clientHeight, maxScrollTop } =
        currentMetrics.scrollTop === 0 &&
        savedMetrics &&
        savedMetrics.scrollTop > 0
          ? savedMetrics
          : currentMetrics;
      const chapterCount = Math.max(1, chapters.length);
      const chapterRatio =
        maxScrollTop > 0
          ? Math.max(0, Math.min(1, scrollTop / maxScrollTop))
          : 0;
      const progressPercent =
        chapters.length > 0
          ? Math.max(
              0,
              Math.min(100, ((index + chapterRatio) / chapterCount) * 100)
            )
          : 0;

      return {
        sourceId: manifest.book.sourceId,
        sourceName: manifest.book.sourceName,
        bookId: manifest.book.id,
        title: manifest.book.title,
        author: manifest.book.author,
        cover: manifest.book.cover,
        detailHref: manifest.book.detailHref,
        acquisitionHref: manifest.acquisitionHref,
        format: 'chapters',
        locator: {
          type: 'chapter',
          value: encodeChapterScrollLocator(
            item.href,
            scrollTop,
            scrollHeight,
            clientHeight
          ),
          href: item.href,
          chapterTitle: item.title,
        },
        chapterTitle: item.title,
        chapterHref: item.href,
        progressPercent,
        saveTime: Date.now(),
      };
    },
    [chapters.length, manifest]
  );

  const persistChapterProgress = useCallback(
    (index = currentIndexRef.current) => {
      const item = chapters[index];
      // 還沒捲回上次的位置就存，會把進度蓋成章首
      if (!item || !restoredChapterPositionRef.current) return;
      const record = buildChapterReadRecord(item, index);
      if (record.locator.value === lastChapterSavedLocatorValueRef.current)
        return;
      const { value } = record.locator;
      lastChapterSavedLocatorValueRef.current = value;
      saveBookReadRecord(record.sourceId, record.bookId, record).catch(() => {
        // 斷網沒存成就當作沒存過，下一次定時存的時候補上
        if (lastChapterSavedLocatorValueRef.current === value)
          lastChapterSavedLocatorValueRef.current = '';
      });
    },
    [buildChapterReadRecord, chapters]
  );

  useEffect(() => {
    if (!manifest.chaptersUrl && !manifest.book.id) return;
    let cancelled = false;
    setChapters([]);
    setChaptersLoaded(false);
    setChapter(null);
    setCurrentIndex(0);
    restoredChapterPositionRef.current = false;
    pendingChapterRestoreRatioRef.current = null;
    lastChapterSavedLocatorValueRef.current =
      manifest.lastRecord?.locator?.value || '';
    setFailed(false);
    const url =
      manifest.chaptersUrl ||
      `/api/books/read/chapters?sourceId=${encodeURIComponent(
        manifest.book.sourceId
      )}&bookId=${encodeURIComponent(manifest.book.id)}`;
    fetchJsonWithRetry<{ chapters?: BookChapter[] }>(url, { cache: 'no-store' })
      .then((json) => {
        if (cancelled) return;
        const list = (json.chapters || []) as BookChapter[];
        setChapters(list);
        setChaptersLoaded(true);
        const savedHref =
          initialChapterHref ||
          manifest.lastRecord?.chapterHref ||
          manifest.lastRecord?.locator?.href ||
          manifest.lastRecord?.locator?.value?.split('#scroll=')[0] ||
          '';
        const savedIndex = list.findIndex((item) => item.href === savedHref);
        setCurrentIndex(savedIndex >= 0 ? savedIndex : 0);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [initialChapterHref, manifest, listAttempt]);

  useEffect(() => {
    const item = chapters[currentIndex];
    if (!item) return;
    let cancelled = false;
    setChapter(null);
    setFailed(false);
    setChapterRatio(0);
    lastChapterScrollMetricsRef.current = null;
    setChapterScrollTop(scrollRef.current, 0);
    pendingChapterRestoreRatioRef.current = null;
    const params = new URLSearchParams({
      sourceId: manifest.book.sourceId,
      href: item.href,
    });
    if (manifest.acquisitionHref)
      params.set('tocHref', manifest.acquisitionHref);
    fetchJsonWithRetry<BookChapterContent>(
      `/api/books/read/chapter?${params.toString()}`,
      { cache: 'no-store' }
    )
      .then((json) => {
        if (cancelled) return;
        const shouldRestore =
          !restoredChapterPositionRef.current &&
          !initialChapterHref &&
          (manifest.lastRecord?.chapterHref === item.href ||
            manifest.lastRecord?.locator?.href === item.href);
        pendingChapterRestoreRatioRef.current = shouldRestore
          ? parseChapterScrollLocator(manifest.lastRecord?.locator?.value)
          : null;
        setChapter({
          ...(json as BookChapterContent),
          title: (json as BookChapterContent).title || item.title,
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [chapters, currentIndex, initialChapterHref, manifest, attempt]);

  const openChapter = useCallback(
    (index: number, atEnd = false) => {
      persistChapterProgress();
      landAtEndRef.current = atEnd;
      setCurrentIndex(index);
    },
    [persistChapterProgress]
  );

  const turnPage = (direction: 1 | -1) => {
    const node = scrollRef.current;
    if (!node) return;
    const { clientHeight, maxScrollTop, scrollTop } =
      getChapterScrollMetrics(node);
    if (direction > 0 && scrollTop >= maxScrollTop - 8) {
      if (currentIndex < chapters.length - 1) openChapter(currentIndex + 1);
      return;
    }
    if (direction < 0 && scrollTop <= 8) {
      if (currentIndex > 0) openChapter(currentIndex - 1, true);
      return;
    }
    // 純文字的一頁剛好是整數行，整頁翻不會漏字；有圖的留一點重疊
    const page = hasImage ? Math.max(240, clientHeight * 0.88) : clientHeight;
    setChapterScrollTop(node, scrollTop + page * direction);
  };

  const scrollToRatio = useCallback(
    (target: number) => {
      const node = scrollRef.current;
      if (!node) return;
      const top = getChapterScrollMetrics(node).maxScrollTop * target;
      // 左右翻頁要停在整行上，字才不會被切一半
      const line =
        hasImage || node.scrollHeight <= node.clientHeight
          ? 0
          : parseFloat(getComputedStyle(node).lineHeight);
      setChapterScrollTop(node, line ? Math.round(top / line) * line : top);
    },
    [hasImage]
  );

  const ui = useReaderPanel(flow, turnPage);
  const tts = useBookTts({
    sourceId: manifest.book.sourceId,
    bookId: manifest.book.id,
    chapterHref: currentChapterHref,
    chapterTitle: currentChapterTitle,
    getText: () => {
      if (hasImage) return htmlRef.current?.innerText ?? null;
      return chapter && content;
    },
  });

  useEffect(() => {
    if (!chapter || restoredChapterPositionRef.current) return;
    const savedRatio = pendingChapterRestoreRatioRef.current;
    openHint(!initialChapterHref && (currentIndex > 0 || !!savedRatio));
    if (savedRatio === null) {
      restoredChapterPositionRef.current = true;
      persistChapterProgress();
      if (initialChapterHref) {
        // 還留在網址上的話，讀到後面再重新整理會退回這一章，把進度蓋掉
        const { pathname, search } = window.location;
        const params = new URLSearchParams(search);
        params.delete('chapterHref');
        replaceUrl(`${pathname}?${params}`);
      }
      return;
    }

    let cancelled = false;
    const restore = (attempt = 0) => {
      if (cancelled) return;
      const node = scrollRef.current;
      if (!node) {
        if (attempt < 20) window.setTimeout(() => restore(attempt + 1), 100);
        return;
      }
      const { maxScrollTop } = getChapterScrollMetrics(node);
      if (maxScrollTop <= 0 && attempt < 20) {
        window.setTimeout(() => restore(attempt + 1), 100);
        return;
      }
      scrollToRatio(savedRatio);
      restoredChapterPositionRef.current = true;
      pendingChapterRestoreRatioRef.current = null;
      window.setTimeout(() => persistChapterProgress(), 0);
    };

    window.requestAnimationFrame(() => restore());
    return () => {
      cancelled = true;
    };
  }, [
    chapter,
    currentIndex,
    initialChapterHref,
    persistChapterProgress,
    scrollToRatio,
  ]);

  // 調字級、行距、翻頁方式或轉螢幕以後，留在原本讀的地方
  useEffect(() => {
    const node = scrollRef.current;
    if (!node || !chapter) return;
    if (landAtEndRef.current) {
      landAtEndRef.current = false;
      scrollToRatio(1);
    }
    const keep = () => {
      const last = lastChapterScrollMetricsRef.current;
      if (last?.maxScrollTop) scrollToRatio(last.scrollTop / last.maxScrollTop);
    };
    keep();
    // 上下捲動時圖片一張張載入也會改變高度，那時不能動它
    if (flow) return;
    const watch = new ResizeObserver(keep);
    watch.observe(node);
    return () => watch.disconnect();
  }, [chapter, flow, scrollToRatio, settings.fontSize, settings.lineHeight]);

  useEffect(() => {
    const page = scrollRef.current?.closest('main');
    if (!flow || !page || currentIndex >= chapters.length - 1) return;
    return watchPastEnd(
      [page],
      () => {
        const { maxScrollTop, scrollTop } = getChapterScrollMetrics(
          scrollRef.current
        );
        return maxScrollTop - scrollTop <= 8;
      },
      () => openChapter(currentIndex + 1)
    );
  }, [chapter, chapters.length, currentIndex, flow, openChapter]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const handleScroll = () => {
      const metrics = getChapterScrollMetrics(scrollRef.current);
      lastChapterScrollMetricsRef.current = metrics;
      setChapterRatio(
        metrics.maxScrollTop ? metrics.scrollTop / metrics.maxScrollTop : 0
      );
    };
    node.addEventListener('scroll', handleScroll, {
      passive: true,
    });
    document.body.addEventListener('scroll', handleScroll, {
      passive: true,
    });
    return () => {
      node.removeEventListener('scroll', handleScroll);
      document.body.removeEventListener('scroll', handleScroll);
      persistChapterProgress();
    };
  }, [chapter, currentChapterHref, persistChapterProgress]);

  useEffect(() => {
    const flush = () => persistChapterProgress();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const timer = window.setInterval(flush, CHAPTER_SAVE_INTERVAL_MS);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(timer);
      flush();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [persistChapterProgress]);

  const toc = useMemo(
    () => chapters.map((item) => ({ label: item.title, href: item.href })),
    [chapters]
  );
  const body = useMemo(() => {
    if (!chapter) return null;
    if (hasImage) {
      return <div ref={htmlRef}>{chapterHtml(content)}</div>;
    }
    const lines = content
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines[0] === chapter.title) lines.shift();
    return lines.map((line, index) => <p key={index}>{line}</p>);
  }, [chapter, content, hasImage]);
  /** 整章都是圖的（漫畫、插圖集）把圖放滿，不印章名 */
  const pictures =
    hasImage && content.replace(/<[^>]*>/g, '').trim().length < 100;

  const { book } = manifest;
  const backHref = buildBookDetailPath(book.sourceId, book.id);

  if (chapters.length === 0) {
    const retry = () => setListAttempt((count) => count + 1);
    return (
      <ReaderFrame
        title={book.title}
        sub={failed || chaptersLoaded ? '打不開' : '正在打開'}
        backHref={backHref}
      >
        {failed ? (
          <ReadFailed title='這本書打不開' onRetry={retry}>
            書庫沒有回應，或網路剛好斷了。你讀到哪裡都還留著。
          </ReadFailed>
        ) : chaptersLoaded ? (
          <ReadFailed title='書庫還沒有這本書的章節' onRetry={retry}>
            書庫找得到這本書，但沒有給任何一章，可能還沒上架。可以晚點再來，或先看別本。
          </ReadFailed>
        ) : (
          <Opening
            title={book.title}
            cover={book.cover}
            heading='正在打開這本書'
          />
        )}
      </ReaderFrame>
    );
  }

  const onPrev =
    currentIndex > 0 ? () => openChapter(currentIndex - 1) : undefined;
  const onNext =
    currentIndex < chapters.length - 1
      ? () => openChapter(currentIndex + 1)
      : undefined;
  const retry = () => setAttempt((count) => count + 1);

  return (
    <>
      <ReaderFrame
        title={book.title}
        sub={currentChapterTitle}
        backHref={backHref}
        settings={settings}
        reading={{
          ui,
          percent: ((currentIndex + chapterRatio) / chapters.length) * 100,
          chapterNo: currentIndex + 1,
          chapterCount: chapters.length,
          turnPage,
          onPrev,
          onNext,
          tts,
        }}
      >
        {failed ? (
          <ReadFailed title='這一章打不開' onRetry={retry}>
            書庫沒有把這一章傳過來，或網路剛好斷了。可以再試一次，或先看別章。
          </ReadFailed>
        ) : !chapter ? (
          <p className='ui-empty ui-dim' role='status'>
            <LoaderCircle className='ui-ic ui-spin' aria-hidden />
            正在打開這一章
          </p>
        ) : !content.trim() ? (
          <ReadFailed title='這一章沒有內容' onRetry={retry}>
            書庫傳回來是空的，可能還沒上架。可以再試一次，或先看別章。
          </ReadFailed>
        ) : (
          <>
            <div
              ref={scrollRef}
              className={pictures ? 'ui-bk-tx ui-bk-pic' : 'ui-bk-tx'}
            >
              {!pictures && <h2>{chapter.title}</h2>}
              {body}
            </div>
            {flow && (
              <ChapterEnd
                onPrev={onPrev}
                onNext={onNext}
                nextTitle={chapters[currentIndex + 1]?.title}
              />
            )}
          </>
        )}
      </ReaderFrame>
      <TocSheet
        ui={ui}
        bookTitle={book.title}
        items={toc}
        current={toc[currentIndex]}
        onOpen={(item) => openChapter(toc.indexOf(item))}
      />
      <SettingsSheet ui={ui} settings={settings} onChange={changeSettings} />
      <VoiceSheet ui={ui} tts={tts} />
    </>
  );
}

function getRenditionOptions(mode: ReaderMode) {
  return mode === 'scrolled'
    ? {
        width: '100%',
        height: '100%',
        spread: 'none',
        manager: 'default',
        flow: 'scrolled-doc',
      }
    : {
        width: '100%',
        height: '100%',
        spread: 'none',
        manager: 'default',
        flow: 'paginated',
      };
}

const PAGE_STYLE_ID = 'reader-page-style';

/** 套進書頁的樣式。iframe 裡讀不到網站的 css 變數，所以帶量好的顏色和字級進去 */
function buildPageStyle(paper: Element, settings: ReaderSettings) {
  const { backgroundColor, color, fontFamily, fontSize } =
    getComputedStyle(paper);
  const link = getComputedStyle(paper).getPropertyValue('--pa');
  const darkPaper =
    settings.theme === 'dark' ||
    (settings.theme === 'site' &&
      document.documentElement.classList.contains('dark'));
  return `
html { font-family: ${fontFamily}; }
body {
  background: ${backgroundColor} !important;
  color: ${color} !important;
  font-size: ${fontSize} !important;
  line-height: ${settings.lineHeight} !important;
  ${
    settings.mode === 'scrolled'
      ? 'padding-inline: max(20px, calc(50% - 19em)) !important;'
      : 'padding-block: 24px 8px !important;'
  }
}
p, li { line-height: inherit !important; }
:where(p) { margin: 0; text-indent: 2em; text-align: justify; }
a[href] {
  color: ${link} !important;
  text-decoration: underline;
}
${
  // 書自己指定的黑字、白底，在深色的紙上會看不見
  darkPaper
    ? 'body * { color: inherit !important; background-color: transparent !important; }'
    : ''
}
@media (hover: none) {
  body { cursor: pointer; -webkit-tap-highlight-color: transparent; }
}`;
}

/**
 * epub.js 用空白分字，中文整段沒有空白，記下來的是段落開頭，重開會退回前一頁。
 * 這裡改成畫面上真正的第一個字。
 */
function firstVisibleCfi(rendition: EpubRendition, cfi: string) {
  const text = rendition.getRange?.(cfi)?.startContainer;
  const page = rendition
    .getContents?.()
    .find((item) => item.document === text?.ownerDocument);
  const frame = page?.document.defaultView?.frameElement;
  const box = frame?.closest('.epub-container')?.getBoundingClientRect();
  if (text?.nodeType !== Node.TEXT_NODE || !page || !frame || !box) return cfi;

  const { left, top } = frame.getBoundingClientRect();
  const range = page.document.createRange();
  const isPast = (index: number) => {
    range.setStart(text, index);
    range.setEnd(text, index + 1);
    const char = range.getBoundingClientRect();
    return left + char.left < box.left - 1 || top + char.bottom <= box.top;
  };
  let low = 0;
  let high = (text.textContent || '').length - 1;
  if (high < 1 || !isPast(low)) return cfi;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (isPast(middle)) low = middle + 1;
    else high = middle;
  }
  if (isPast(low)) return cfi;
  range.collapse(true);
  return page.cfiFromRange(range);
}

export default function BookReadPage() {
  const searchParams = useSearchParams();
  const sourceId = searchParams.get('sourceId') || '';
  const bookId = searchParams.get('bookId') || '';
  const [known, setKnown] = useState<BookRouteCacheItem | null>(null);
  const [manifest, setManifest] = useState<BookReadManifest | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!sourceId || !bookId) return;
    let cancelled = false;
    const cached = getBookRouteCache(sourceId, bookId);
    setKnown(cached);
    setManifest(null);
    setFailed(false);
    fetch('/api/books/read/manifest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId,
        bookId,
        href: cached?.detailHref,
        acquisitionHref: cached?.acquisitionHref,
        format: cached?.format || null,
        title: cached?.title,
        author: cached?.author,
        cover: cached?.cover,
        summary: cached?.summary,
      }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        if (cancelled) return;
        setManifest(json);
        cacheBookDetail(json.book);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId, bookId, attempt]);

  if (manifest?.format === 'chapters')
    return <ChapterReader manifest={manifest} />;
  if (manifest?.format === 'pdf') return <PdfReader manifest={manifest} />;
  if (manifest) return <EpubReader manifest={manifest} />;

  if (!sourceId || !bookId) {
    return (
      <ReaderFrame title='打不開' backHref='/books'>
        <Empty
          icon={BookX}
          title='不知道要打開哪一本書'
          acts={
            <Btn kind='p' href='/books'>
              去書庫找書
            </Btn>
          }
        >
          這個網址少了書的資料，從書庫重新點一次就好。
        </Empty>
      </ReaderFrame>
    );
  }
  const title = known?.title || '電子書';
  return (
    <ReaderFrame
      title={title}
      sub={failed ? '打不開' : '正在打開'}
      backHref={buildBookDetailPath(sourceId, bookId)}
    >
      {failed ? (
        <BookFailed onRetry={() => setAttempt((count) => count + 1)} />
      ) : (
        <Opening title={title} cover={known?.cover} heading='正在打開' />
      )}
    </ReaderFrame>
  );
}

function BookFailed({
  noReader,
  onRetry,
}: {
  /** 看書用的程式沒載到，還沒跟書庫要檔案 */
  noReader?: boolean;
  onRetry: () => void;
}) {
  return (
    <ReadFailed title='這本書打不開' onRetry={onRetry}>
      {noReader
        ? '看書用的程式沒有載入完成，可能是網路剛好斷了。'
        : '書庫沒有把檔案傳過來，可能是檔案移走了，或網路剛好斷了。'}
      你讀到哪裡都還留著。
    </ReadFailed>
  );
}

function PdfReader({ manifest }: { manifest: BookReadManifest }) {
  const { book } = manifest;
  const [url, setUrl] = useState('');
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let objectUrl = '';
    let cancelled = false;
    setUrl('');
    setFailed(false);
    setReceived(0);
    setTotal(null);
    downloadBookWithProgress(manifest, (nextReceived, nextTotal) => {
      if (cancelled) return;
      setReceived(nextReceived);
      setTotal(nextTotal);
    })
      .then((blob) => {
        if (cancelled) return;
        // 書庫說是網頁的話，照原本的類型打開會在網站裡跑它的程式
        objectUrl = URL.createObjectURL(
          blob.slice(0, blob.size, 'application/pdf')
        );
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [manifest, attempt]);

  return (
    <ReaderFrame
      title={book.title}
      sub={failed ? '打不開' : url ? 'PDF 檔' : '正在打開'}
      backHref={buildBookDetailPath(book.sourceId, book.id)}
      tools={
        url && (
          <Btn sm icon={ExternalLink} href={url} newTab>
            <span className='ui-bk-w'>在</span>新分頁
            <span className='ui-bk-w'>打開</span>
          </Btn>
        )
      }
    >
      {failed ? (
        <BookFailed onRetry={() => setAttempt((count) => count + 1)} />
      ) : !url ? (
        <Opening
          title={book.title}
          cover={book.cover}
          heading='正在下載這本書'
          received={received}
          total={total}
        >
          PDF 不會存在這台裝置，每次打開都要下載。
        </Opening>
      ) : navigator.pdfViewerEnabled === false ? (
        <Empty
          icon={FileText}
          title='這個瀏覽器不能直接看 PDF'
          acts={
            <Btn kind='p' icon={ExternalLink} href={url} newTab>
              在新分頁打開
            </Btn>
          }
        >
          書已經下載好了，用新分頁打開，交給手機裡看 PDF 的 App。
        </Empty>
      ) : (
        <>
          <p className='ui-dim ui-bk-pn'>
            PDF 照原本的版面顯示
            <span className='ui-bk-m'>，字太小可以用兩指放大</span>
            。這裡不會記住讀到哪一頁。
          </p>
          <iframe className='ui-bk-pdf' src={url} title={book.title} />
        </>
      )}
    </ReaderFrame>
  );
}

function EpubReader({ manifest }: { manifest: BookReadManifest }) {
  const [failed, setFailed] = useState<false | 'book' | 'reader'>(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  /** 整本書已經存在這台裝置 */
  const [stored, setStored] = useState(false);
  const [settings, changeSettings] = useReaderSettings();
  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [currentHref, setCurrentHref] = useState('');
  /** 前後的檔案；目錄沒列到的（封面、拆成好幾個檔的長章）也接得下去 */
  const [around, setAround] = useState<{ prev?: string; next?: string }>({});
  const [progressPercent, setProgressPercent] = useState(0);
  /** 上下捲動時已經到這一章的最底下 */
  const [atEnd, setAtEnd] = useState(false);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const pendingScrolledRestoreRef = useRef<ScrolledReadingPosition | null>(
    null
  );
  const scrollListenerCleanupRef = useRef<(() => void) | null>(null);
  const bindScrolledIframeListenerRef = useRef<() => void>(() => undefined);
  const applyPendingScrolledRestoreRef = useRef<() => void>(() => undefined);
  const tapRef = useRef<(event: MouseEvent) => void>(() => undefined);
  const hintedRef = useRef(false);
  const bookRef = useRef<EpubBookInstance | null>(null);
  const renditionRef = useRef<EpubRendition | null>(null);
  const pendingRecordRef = useRef<BookReadRecord | null>(null);
  const pendingRecordDirtyRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const lastLocationRef = useRef<EpubLocation | null>(null);
  /** 打開設定時讀到哪；連調好幾次都回到這裡，才不會越調越前面 */
  const placeRef = useRef('');
  const settingsRef = useRef<ReaderSettings>(settings);
  const lastProgressRef = useRef(0);
  const lastChapterRef = useRef('');
  const locationsReadyRef = useRef(false);
  const tocItemsRef = useRef<TocItem[]>([]);
  const currentHrefRef = useRef('');
  const flow = settings.mode === 'scrolled';

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    currentHrefRef.current = currentHref;
  }, [currentHref]);

  const buildReadRecord = useCallback(
    (
      location: EpubLocation,
      nextProgress = 0,
      chapterTitle?: string
    ): BookReadRecord | null => {
      const locatorValue = location?.start?.cfi || location?.end?.cfi || '';
      if (!locatorValue) return null;
      return {
        sourceId: manifest.book.sourceId,
        sourceName: manifest.book.sourceName,
        bookId: manifest.book.id,
        title: manifest.book.title,
        author: manifest.book.author,
        cover: manifest.book.cover,
        detailHref: manifest.book.detailHref,
        acquisitionHref: manifest.acquisitionHref,
        format: manifest.format,
        locator: {
          type: 'epub-cfi',
          value: locatorValue,
          href: location?.start?.href,
          chapterTitle,
        },
        chapterTitle,
        chapterHref: location?.start?.href,
        progressPercent: nextProgress,
        saveTime: Date.now(),
      };
    },
    [manifest]
  );

  const queueReadRecord = useCallback(
    (location: EpubLocation, nextProgress = 0, chapterTitle?: string) => {
      const record = buildReadRecord(location, nextProgress, chapterTitle);
      if (!record) return;
      pendingRecordRef.current = record;
      pendingRecordDirtyRef.current = true;
    },
    [buildReadRecord]
  );

  const flushPendingReadRecord = useCallback(async () => {
    const record = pendingRecordRef.current;
    if (!record || !pendingRecordDirtyRef.current || saveInFlightRef.current)
      return;

    saveInFlightRef.current = true;
    try {
      await saveBookReadRecord(record.sourceId, record.bookId, {
        ...record,
        saveTime: Date.now(),
      });
      // 存的時候又翻了頁，那一筆還沒存
      if (pendingRecordRef.current === record)
        pendingRecordDirtyRef.current = false;
    } catch {
      // ignore
    } finally {
      saveInFlightRef.current = false;
    }
  }, []);

  const persistScrolledPosition = useCallback(
    (fallbackHref?: string) => {
      if (settingsRef.current.mode !== 'scrolled') return;
      const metrics = getIframeScrollMetrics(viewerRef.current);
      const href =
        fallbackHref ||
        currentHrefRef.current ||
        lastLocationRef.current?.start?.href ||
        '';
      if (!metrics || !href) return;
      saveScrolledPosition(manifest.book.sourceId, manifest.book.id, {
        href,
        scrollTop: metrics.scrollTop,
        scrollHeight: metrics.scrollHeight,
        clientHeight: metrics.clientHeight,
        updatedAt: Date.now(),
      });
      // 章节标题走 ref：这个回调挂在阅读器初始化 effect 的依赖里，
      // 一旦它随当前章节变动，每翻一章都会把整本 EPUB 拆了重开。
      const chapterTitle = lastChapterRef.current || manifest.book.title;
      pendingRecordRef.current = {
        sourceId: manifest.book.sourceId,
        sourceName: manifest.book.sourceName,
        bookId: manifest.book.id,
        title: manifest.book.title,
        author: manifest.book.author,
        cover: manifest.book.cover,
        detailHref: manifest.book.detailHref,
        acquisitionHref: manifest.acquisitionHref,
        format: manifest.format,
        locator: {
          type: 'href',
          value: encodeChapterScrollLocator(
            href,
            metrics.scrollTop,
            metrics.scrollHeight,
            metrics.clientHeight
          ),
          href,
          chapterTitle,
        },
        chapterTitle,
        chapterHref: href,
        progressPercent:
          lastProgressRef.current ?? manifest.lastRecord?.progressPercent ?? 0,
        saveTime: Date.now(),
      };
      pendingRecordDirtyRef.current = true;
    },
    [manifest]
  );

  const applyPendingScrolledRestore = useCallback(() => {
    if (settingsRef.current.mode !== 'scrolled') return;
    const pending = pendingScrolledRestoreRef.current;
    if (!pending) return;
    const metrics = getIframeScrollMetrics(viewerRef.current);
    if (!metrics) return;
    const currentHrefValue =
      lastLocationRef.current?.start?.href || currentHrefRef.current;
    if (!currentHrefValue || !isSameTocTarget(currentHrefValue, pending.href))
      return;
    const targetScrollTop = computeScrolledTargetScrollTop(
      pending,
      metrics.scrollHeight,
      metrics.clientHeight
    );
    metrics.setScrollTop(targetScrollTop);
    pendingScrolledRestoreRef.current = null;
    // 剛開好的第一次捲動 epub.js 不會回報，百分比要自己叫它重算
    renditionRef.current?.reportLocation?.();
  }, []);

  useEffect(() => {
    applyPendingScrolledRestoreRef.current = applyPendingScrolledRestore;
  }, [applyPendingScrolledRestore]);

  const persistCurrentProgress = useCallback(() => {
    if (lastLocationRef.current) {
      queueReadRecord(
        lastLocationRef.current,
        lastProgressRef.current,
        lastChapterRef.current
      );
    }
    persistScrolledPosition();
    void flushPendingReadRecord();
  }, [queueReadRecord, persistScrolledPosition, flushPendingReadRecord]);

  const dressPages = useCallback((pages: Document[]) => {
    const paper = viewerRef.current?.parentElement;
    if (!paper) return;
    const css = buildPageStyle(paper, settingsRef.current);
    pages.forEach((page) => {
      let style = page.getElementById(PAGE_STYLE_ID);
      if (!style) {
        style = page.createElement('style');
        style.id = PAGE_STYLE_ID;
        page.querySelector('head')?.append(style);
      }
      if (style.textContent !== css) style.textContent = css;
    });
  }, []);

  useEffect(() => {
    const dress = () => {
      const shown = renditionRef.current?.getContents?.() ?? [];
      // epub.js 會留著讀過的章節，翻回去時直接拿來排版
      const kept = bookRef.current?.spine?.spineItems ?? [];
      dressPages([...shown, ...kept].flatMap((item) => item.document ?? []));
    };
    dress();
    const rendition = renditionRef.current;
    if (rendition && placeRef.current) {
      rendition.views?.().forEach((view) => view.expand());
      rendition.display(placeRef.current).catch(() => undefined);
    }
    // 網站切換深淺、配色、字級時，書頁跟著換
    const watch = new MutationObserver(dress);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-t', 'data-size'],
    });
    return () => watch.disconnect();
  }, [settings, dressPages]);

  const navigateToTarget = useCallback(async (target?: string) => {
    if (!renditionRef.current) return;
    await renditionRef.current.display(target);
  }, []);

  useEffect(() => {
    if (!viewerRef.current) return;
    let destroyed = false;
    const currentSessionCfi =
      placeRef.current || lastLocationRef.current?.start?.cfi || undefined;
    const currentSessionHref =
      currentHrefRef.current ||
      lastLocationRef.current?.start?.href ||
      undefined;

    setReady(false);
    setFailed(false);
    locationsReadyRef.current = false;
    lastLocationRef.current = null;
    // 位置還沒算好之前先用上次的，不然會被存成 0%
    lastProgressRef.current =
      lastProgressRef.current || manifest.lastRecord?.progressPercent || 0;
    setProgressPercent(lastProgressRef.current);
    setDownloading(false);
    setReceived(0);
    setTotal(null);

    const initialScrolledHref =
      currentSessionHref ||
      manifest.lastRecord?.chapterHref ||
      manifest.lastRecord?.locator?.href ||
      getHrefFromScrollLocator(manifest.lastRecord?.locator?.value) ||
      undefined;
    const historyScrolledPosition = getScrolledPositionFromRecord(
      manifest.lastRecord
    );
    const cachedScrolledPosition = initialScrolledHref
      ? getScrolledPosition(
          manifest.book.sourceId,
          manifest.book.id,
          initialScrolledHref
        )
      : null;
    // 關掉分頁時最後一次存檔可能沒送出去，這台裝置記的比較新就用它
    const newestScrolledPosition =
      (cachedScrolledPosition?.updatedAt ?? 0) >
      (historyScrolledPosition?.updatedAt ?? 0)
        ? cachedScrolledPosition
        : historyScrolledPosition;
    pendingScrolledRestoreRef.current =
      settings.mode === 'scrolled' && !currentSessionCfi
        ? newestScrolledPosition
        : null;
    const restoreTarget =
      settings.mode === 'scrolled'
        ? currentSessionCfi ||
          initialScrolledHref ||
          newestScrolledPosition?.href ||
          undefined
        : currentSessionCfi || manifest.lastRecord?.locator?.value || undefined;

    let hasReader = false;
    loadEpubScript()
      .then(async () => {
        hasReader = true;
        if (!window.ePub || destroyed || !viewerRef.current) return;

        const cacheKey =
          manifest.cacheKey ||
          buildBookCacheKey(
            manifest.book.sourceId,
            manifest.book.id,
            manifest.acquisitionHref ||
              `${manifest.book.sourceId}:${manifest.book.id}:${manifest.format}`
          );

        let fileBuffer: ArrayBuffer;
        const cached = await getCachedBookFile(cacheKey).catch(() => null);
        if (cached) {
          setStored(true);
          await touchCachedBookFile(cacheKey).catch(() => undefined);
          fileBuffer = await cached.blob.arrayBuffer();
        } else {
          setDownloading(true);
          const blob = await downloadBookWithProgress(
            manifest,
            (nextReceived, nextTotal) => {
              if (!destroyed) {
                setReceived(nextReceived);
                setTotal(nextTotal);
              }
            }
          );
          fileBuffer = await blob.arrayBuffer();
          await putCachedBookFile({
            key: cacheKey,
            sourceId: manifest.book.sourceId,
            bookId: manifest.book.id,
            title: manifest.book.title,
            format: 'epub',
            acquisitionHref:
              manifest.acquisitionHref ||
              `${manifest.book.sourceId}:${manifest.book.id}:${manifest.format}`,
            blob,
            size: blob.size,
            mimeType: blob.type || 'application/epub+zip',
            updatedAt: Date.now(),
            lastOpenTime: Date.now(),
          })
            .then(() => setStored(true))
            .catch(() => undefined);
          await enforceBookCacheLimit().catch(() => undefined);
        }

        if (destroyed) return;
        const book = window.ePub(fileBuffer);
        book.on?.('openFailed', () => {
          // 檔案是壞的就不要留著，再試一次才會重新下載
          void deleteCachedBookFile(cacheKey).catch(() => undefined);
          if (!destroyed) setFailed('book');
        });
        const readyFallbackTimer = window.setTimeout(() => {
          if (!destroyed) setReady(true);
        }, 4000);

        const rendition = book.renderTo(
          viewerRef.current,
          getRenditionOptions(settings.mode)
        );
        bookRef.current = book;
        renditionRef.current = rendition;
        // 排版前就先套好，否則翻到上次那一頁時算的是另一種字級的位置
        book.spine?.hooks?.content.register((page) => dressPages([page]));
        rendition.on('click', (event) => tapRef.current(event));

        rendition.on('relocated', ({ start, end }: EpubLocation) => {
          if (destroyed) return;
          const location = {
            start: start && {
              ...start,
              cfi: start.cfi && firstVisibleCfi(rendition, start.cfi),
            },
            end,
          };
          window.clearTimeout(readyFallbackTimer);
          setReady(true);
          if (!hintedRef.current) {
            hintedRef.current = true;
            openHint(!!restoreTarget);
          }
          lastLocationRef.current = location;
          window.requestAnimationFrame(() => {
            bindScrolledIframeListenerRef.current();
            applyPendingScrolledRestoreRef.current();
          });
          const chapterTitle =
            stopAt(
              chapterStops(tocItemsRef.current),
              book.spine?.spineItems ?? [],
              location?.start?.href
            )?.label || manifest.book.title;
          const cfi = location?.start?.cfi || '';
          const computedProgress =
            locationsReadyRef.current && cfi
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    (book.locations?.percentageFromCfi?.(cfi) || 0) * 100
                  )
                )
              : null;
          const normalizedProgress =
            computedProgress ??
            lastProgressRef.current ??
            manifest.lastRecord?.progressPercent ??
            0;
          setProgressPercent(normalizedProgress);
          setCurrentHref(location?.start?.href || '');
          const file = book.spine?.get(location?.start?.index);
          setAround({ prev: file?.prev?.()?.href, next: file?.next?.()?.href });
          lastProgressRef.current = normalizedProgress;
          lastChapterRef.current = chapterTitle;
          queueReadRecord(location, normalizedProgress, chapterTitle);
        });

        void navigateToTarget(restoreTarget)
          // 書換過版本，上次的位置可能已經不在了，從頭開始
          .catch(() => navigateToTarget())
          .catch(() => {
            if (!destroyed) setFailed('book');
          });

        void (async () => {
          const navigation =
            (await book.loaded?.navigation?.catch(() => null)) ||
            book.navigation;
          if (destroyed) return;
          tocItemsRef.current = navigation?.toc || [];
          setTocItems(tocItemsRef.current);
        })();

        void (async () => {
          try {
            await book.ready;
            await book.locations?.generate?.(480);
            if (destroyed) return;
            locationsReadyRef.current = true;
            if (lastLocationRef.current?.start?.cfi) {
              const recomputed =
                book.locations?.percentageFromCfi?.(
                  lastLocationRef.current.start.cfi
                ) || 0;
              const nextProgress = Math.max(0, Math.min(100, recomputed * 100));
              setProgressPercent(nextProgress);
              lastProgressRef.current = nextProgress;
            }
          } catch {
            // ignore
          }
        })();
      })
      .catch(() => {
        if (!destroyed) setFailed(hasReader ? 'book' : 'reader');
      });

    return () => {
      destroyed = true;
      scrollListenerCleanupRef.current?.();
      scrollListenerCleanupRef.current = null;
      persistCurrentProgress();
      renditionRef.current?.destroy?.();
      bookRef.current?.destroy?.();
      renditionRef.current = null;
      bookRef.current = null;
    };
  }, [
    manifest,
    settings.mode,
    attempt,
    dressPages,
    persistCurrentProgress,
    queueReadRecord,
    navigateToTarget,
  ]);

  useEffect(() => {
    const flushPendingReadRecordOnLeave = () => {
      if (!pendingRecordDirtyRef.current || saveInFlightRef.current) return;
      persistCurrentProgress();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingReadRecordOnLeave();
      }
    };

    const intervalId = window.setInterval(() => {
      void flushPendingReadRecord();
    }, SAVE_INTERVAL_MS);
    window.addEventListener('pagehide', flushPendingReadRecordOnLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', flushPendingReadRecordOnLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushPendingReadRecord, persistCurrentProgress]);

  // 聽書列打開、轉螢幕都會改變書頁大小，要重新排版
  useEffect(() => {
    if (!ready || !viewerRef.current) return;
    const watch = new ResizeObserver(() => {
      if (renditionRef.current?.manager) renditionRef.current.resize?.();
    });
    watch.observe(viewerRef.current);
    return () => watch.disconnect();
  }, [ready]);

  /** 從開頭打開某一章 */
  const openHref = useCallback(
    (href: string) => {
      persistScrolledPosition();
      pendingScrolledRestoreRef.current = null;
      // 目錄檔和內文放在不同資料夾時，目錄寫的路徑要先對回書裡的檔案
      const file = bookRef.current?.spine?.spineItems?.find((item) =>
        isSameTocTarget(item.href, href)
      );
      const target = file ? file.href + (href.match(/#.*/)?.[0] ?? '') : href;
      navigateToTarget(target).catch(() =>
        toast('這一章打不開，換一章看看', { bad: true })
      );
    },
    [navigateToTarget, persistScrolledPosition]
  );

  const bindScrolledIframeListener = useCallback(() => {
    scrollListenerCleanupRef.current?.();
    scrollListenerCleanupRef.current = null;
    const viewer = viewerRef.current;
    const metrics = getIframeScrollMetrics(viewer);
    if (settingsRef.current.mode !== 'scrolled' || !viewer || !metrics) return;

    let rafId = 0;
    const isAtEnd = () => {
      const latest = getIframeScrollMetrics(viewer);
      return (
        !!latest &&
        latest.scrollHeight - latest.clientHeight - latest.scrollTop <= 36
      );
    };
    const handleScroll = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        persistScrolledPosition();
        setAtEnd(isAtEnd());
      });
    };
    metrics.addScrollListener(handleScroll);
    handleScroll();
    const page = metrics.iframe?.contentDocument;
    const stopWatching = watchPastEnd(
      page ? [viewer, page] : [viewer],
      isAtEnd,
      () => {
        // 剛換章就綁上來時畫面還沒更新，around 還是上一章的
        const next = bookRef.current?.spine
          ?.get(lastLocationRef.current?.start?.index)
          ?.next?.()?.href;
        if (next) openHref(next);
      }
    );
    scrollListenerCleanupRef.current = () => {
      window.cancelAnimationFrame(rafId);
      metrics.removeScrollListener(handleScroll);
      stopWatching();
    };
  }, [openHref, persistScrolledPosition]);

  useEffect(() => {
    bindScrolledIframeListenerRef.current = bindScrolledIframeListener;
  }, [bindScrolledIframeListener]);

  const stops = useMemo(() => chapterStops(tocItems), [tocItems]);
  const chapters = useMemo(() => tocChapters(tocItems), [tocItems]);
  const current = stopAt(
    stops,
    bookRef.current?.spine?.spineItems ?? [],
    currentHref
  );
  const here = current ? stops.indexOf(current) : -1;
  const prevHref = stops[here - 1]?.href || around.prev;
  const nextHref = (here >= 0 && stops[here + 1]?.href) || around.next;

  const turnPage = (step: 1 | -1) => {
    if (step > 0) renditionRef.current?.next?.();
    else renditionRef.current?.prev?.();
  };
  const ui = useReaderPanel(flow, turnPage);
  useEffect(() => {
    tapRef.current = ui.tap;
  });
  useEffect(() => {
    placeRef.current =
      ui.panel === 'settings' ? lastLocationRef.current?.start?.cfi || '' : '';
  }, [ui.panel]);
  const { book } = manifest;
  const tts = useBookTts({
    sourceId: book.sourceId,
    bookId: book.id,
    chapterHref: currentHref,
    chapterTitle: current?.label || book.title,
    getText: () => {
      const page = viewerRef.current?.querySelector('iframe')?.contentDocument;
      if (!page?.body) return null;
      return page.body.innerText || page.documentElement.textContent || '';
    },
  });

  return (
    <>
      <ReaderFrame
        title={book.title}
        sub={failed ? '打不開' : ready ? current?.label : '正在打開'}
        backHref={buildBookDetailPath(book.sourceId, book.id)}
        settings={settings}
        reading={
          ready && !failed
            ? {
                ui,
                percent: progressPercent,
                chapterNo:
                  (current && chapters.indexOf(current) + 1) || undefined,
                chapterCount: chapters.length,
                turnPage,
                onPrev: prevHref ? () => openHref(prevHref) : undefined,
                onNext: nextHref ? () => openHref(nextHref) : undefined,
                tts,
              }
            : undefined
        }
      >
        <div className='ui-bk-ep'>
          <div ref={viewerRef} className='ui-bk-ev' />
          {flow && (
            <div
              className={atEnd ? 'ui-bk-eb ui-on' : 'ui-bk-eb'}
              // 用鍵盤走到這兩顆時，把蓋在上面的書頁捲到底
              onFocus={() => {
                const metrics = getIframeScrollMetrics(viewerRef.current);
                metrics?.setScrollTop(metrics.scrollHeight);
              }}
            >
              <ChapterEnd
                onPrev={
                  around.prev ? () => openHref(around.prev || '') : undefined
                }
                onNext={
                  around.next ? () => openHref(around.next || '') : undefined
                }
                nextTitle={
                  stops.find((item) => isSameTocTarget(around.next, item.href))
                    ?.label
                }
              />
            </div>
          )}
        </div>
        {failed ? (
          <BookFailed
            noReader={failed === 'reader'}
            onRetry={() => setAttempt((count) => count + 1)}
          />
        ) : (
          !ready && (
            <Opening
              title={book.title}
              cover={book.cover}
              heading={downloading ? '正在下載這本書' : '正在打開'}
              received={received}
              total={total}
            >
              {downloading && '第一次打開要先下載，之後就能直接打開。'}
            </Opening>
          )
        )}
      </ReaderFrame>
      <TocSheet
        ui={ui}
        bookTitle={book.title}
        items={tocItems}
        current={current}
        onOpen={(item) => openHref(item.href)}
      />
      <SettingsSheet
        ui={ui}
        settings={settings}
        onChange={changeSettings}
        stored={stored}
      />
      <VoiceSheet ui={ui} tts={tts} />
    </>
  );
}
