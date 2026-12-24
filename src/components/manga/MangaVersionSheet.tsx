'use client';

import { Bookmark, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchMangaChapterSummaries } from '@/lib/db.client';
import type {
  MangaChapterSummary,
  MangaSearchItem,
  MangaShelfItem,
} from '@/lib/manga.types';
import {
  formatMangaChapterLine,
  mangaVersionKey,
} from '@/lib/manga-search-view';
import type { MangaSourceStatusLabel } from '@/lib/manga-source-health';

import MangaSourceSheet from '@/components/manga/MangaSourceSheet';
import ProxyImage from '@/components/ProxyImage';

/** 對齊伺服器抓章節的並發數；一次全送的話，排在後面的會在輪到之前就逾時 */
const SUMMARY_CONCURRENCY = 4;

/**
 * 封面右下角開清單的按鈕。蓋在 `MangaCard` 的連結外面，所以放進卡片外層
 * （要有 `relative`、且卡片在最上面）就好，不會變成連結裡包按鈕。
 */
export function MangaVersionButton({
  label,
  ariaLabel,
  expanded,
  onOpen,
}: {
  label: string;
  ariaLabel: string;
  expanded: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  return (
    <div className='pointer-events-none absolute inset-x-0 top-0 aspect-[3/4]'>
      <button
        type='button'
        aria-label={ariaLabel}
        aria-haspopup='dialog'
        aria-expanded={expanded}
        onClick={(event) => onOpen(event.currentTarget)}
        // after：看起來 36px 高，點得到的範圍補到 44px
        className={`pointer-events-auto absolute bottom-2 right-2 inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-white outline-none transition-colors after:absolute after:-inset-1 focus-visible:ring-2 focus-visible:ring-sky-400 ${
          expanded ? 'bg-sky-600' : 'bg-black/70 hover:bg-black/85'
        }`}
      >
        {label}
        <ChevronDown aria-hidden='true' className='h-3.5 w-3.5' />
      </button>
    </div>
  );
}

/**
 * 同一部作品的各來源版本。開啟時才掛載；打開後才補查還沒有話數的版本，
 * 查到就填上，列的順序不動。
 */
export default function MangaVersionSheet({
  title,
  versions,
  loading = false,
  currentKey,
  detailHref,
  shelf,
  onToggleShelf,
  onSummary,
  statusOf,
  footer,
  onClose,
  triggerRef,
}: {
  title: string;
  versions: MangaSearchItem[];
  /** 還在找其他版本 */
  loading?: boolean;
  /** 卡片目前連到的版本 */
  currentKey: string;
  detailHref: (item: MangaSearchItem) => string;
  shelf: Record<string, MangaShelfItem>;
  onToggleShelf: (item: MangaSearchItem) => void;
  /** 補查到的話數，讓外面的卡片一起更新 */
  onSummary?: (key: string, summary: MangaChapterSummary) => void;
  statusOf?: (
    item: MangaSearchItem
  ) => Pick<MangaSourceStatusLabel, 'label' | 'tone'> | null;
  footer?: React.ReactNode;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement>;
}) {
  /** null＝查過但拿不到 */
  const [summaries, setSummaries] = useState<
    Record<string, MangaChapterSummary | null>
  >({});
  const requestedRef = useRef(new Set<string>());
  const queueRef = useRef<MangaSearchItem[]>([]);
  const activeRef = useRef(0);
  const closedRef = useRef(false);
  const onSummaryRef = useRef(onSummary);
  onSummaryRef.current = onSummary;

  const pump = useCallback(() => {
    while (!closedRef.current && activeRef.current < SUMMARY_CONCURRENCY) {
      const item = queueRef.current.shift();
      if (!item) return;
      const key = mangaVersionKey(item);
      activeRef.current += 1;
      fetchMangaChapterSummaries([{ sourceId: item.sourceId, mangaId: item.id }])
        .then(
          (result) => result[key] ?? null,
          () => null
        )
        .then((summary) => {
          activeRef.current -= 1;
          if (summary) onSummaryRef.current?.(key, summary);
          if (closedRef.current) return;
          setSummaries((prev) => ({ ...prev, [key]: summary }));
          pump();
        });
    }
  }, []);

  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
    };
  }, []);

  useEffect(() => {
    for (const item of versions) {
      const key = mangaVersionKey(item);
      if (item.latestChapterCount !== undefined || requestedRef.current.has(key))
        continue;
      requestedRef.current.add(key);
      queueRef.current.push(item);
    }
    pump();
  }, [pump, versions]);

  const sourceCount = new Set(versions.map((item) => item.sourceId)).size;

  return (
    <MangaSourceSheet
      open
      onClose={onClose}
      title={title}
      subtitle={
        loading
          ? '正在找其他来源…'
          : `${sourceCount} 个来源${
              versions.length > sourceCount ? ` · ${versions.length} 个版本` : ''
            }，点一列就开那个来源`
      }
      triggerRef={triggerRef}
    >
      <ul>
        {versions.map((version) => {
          const key = mangaVersionKey(version);
          const summary = summaries[key];
          const item: MangaSearchItem =
            summary && version.latestChapterCount === undefined
              ? {
                  ...version,
                  latestChapterCount: summary.count,
                  latestChapterName: summary.latestName,
                  singleChapter: summary.single,
                }
              : version;
          const chapterLine =
            item.latestChapterCount === undefined
              ? null
              : formatMangaChapterLine(item) || '还没有章节';
          const status = statusOf?.(item);
          const shelved = Boolean(shelf[key]);
          return (
            <li
              key={key}
              className='flex items-center gap-1 border-b border-gray-100 last:border-b-0 dark:border-gray-800'
            >
              <Link
                href={detailHref(item)}
                className='flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 outline-none focus-visible:ring-2 focus-visible:ring-sky-500 [@media(hover:hover)]:hover:bg-gray-50 dark:[@media(hover:hover)]:hover:bg-gray-900'
              >
                <span className='block h-[60px] w-[45px] shrink-0 overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800'>
                  {item.cover && (
                    <ProxyImage
                      originalSrc={item.cover}
                      alt=''
                      className='h-full w-full object-cover'
                    />
                  )}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='flex items-center gap-1.5 text-sm font-medium text-gray-900 dark:text-gray-100'>
                    <span className='truncate'>{item.sourceName}</span>
                    {key === currentKey && (
                      <span className='shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'>
                        卡片目前用这个
                      </span>
                    )}
                    {status && (
                      <span
                        className={`ml-auto shrink-0 text-[11px] font-normal tabular-nums ${
                          status.tone === 'bad'
                            ? 'text-red-500 dark:text-red-400'
                            : status.tone === 'slow'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        {status.label}
                      </span>
                    )}
                  </span>
                  <span
                    className={`mt-0.5 line-clamp-2 text-xs ${
                      chapterLine
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {chapterLine ??
                      (summary === null ? '话数暂时读不到' : '读取话数中…')}
                  </span>
                  <span className='mt-0.5 block truncate text-[11px] text-gray-500 dark:text-gray-400'>
                    {/* 作者在前：書名太長被截掉時，仍分得出同名但不同的書 */}
                    {[item.author, item.title !== title && item.title]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </Link>
              <button
                type='button'
                onClick={() => onToggleShelf(item)}
                aria-pressed={shelved}
                aria-label={`${shelved ? '移出书架' : '加入书架'}：${
                  item.sourceName
                }`}
                className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-2xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sky-500 [@media(hover:hover)]:hover:bg-gray-100 dark:[@media(hover:hover)]:hover:bg-gray-900 ${
                  shelved
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-gray-400 dark:text-gray-500'
                }`}
              >
                <Bookmark
                  aria-hidden='true'
                  className={`h-5 w-5 ${shelved ? 'fill-current' : ''}`}
                />
              </button>
            </li>
          );
        })}
      </ul>
      {footer}
    </MangaSourceSheet>
  );
}
