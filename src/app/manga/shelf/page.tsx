'use client';

import { Ban, BookOpen, Search, Star } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  deleteMangaShelf,
  fetchMangaVersions,
  fetchStaleMangaShelf,
  getAllMangaShelf,
  saveMangaShelf,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { MangaSearchItem, MangaShelfItem } from '@/lib/manga.types';
import {
  findMangaAlternative,
  MangaAlternativeResult,
  searchMangaAlternative,
  shortSourceName,
} from '@/lib/manga-alternative';
import {
  buildMangaAlternateSearchHref,
  buildMangaDetailHref,
} from '@/lib/manga-reader';
import { mangaVersionKey } from '@/lib/manga-search-view';
import {
  selectShelfEntries,
  SHELF_TABS,
  shelfSubtitle,
  ShelfTab,
  staleSubtitle,
  toMangaShelfItem,
} from '@/lib/manga-shelf';

import { MangaSafeModeNotice } from '@/components/manga/MangaSafeMode';
import MangaVersionSheet, {
  MangaVersionButton,
} from '@/components/manga/MangaVersionSheet';
import MangaCard from '@/components/MangaCard';

/** 開著來源清單的那本書 */
interface OpenShelfWork {
  key: string;
  title: string;
  versions: MangaSearchItem[];
  /** 列出的其他版本只是書名相近 */
  similar?: boolean;
  status: 'loading' | 'ready' | 'failed';
  /** 打開當下的書架：在清單裡取消又收藏回來時，最愛與閱讀進度不能不見 */
  shelfAtOpen: Record<string, MangaShelfItem>;
}

/**
 * staleKey＝從哪一本失效的書過去，詳情頁據此提供「换掉失效的那本」。
 * 放在 returnTo 裡，先試讀再返回詳情頁也還在。
 */
function shelfDetailHref(version: MangaSearchItem, staleKey?: string) {
  return buildMangaDetailHref({
    mangaId: version.id,
    sourceId: version.sourceId,
    title: version.title,
    cover: version.cover,
    sourceName: version.sourceName,
    returnTo: staleKey
      ? `/manga/shelf?${new URLSearchParams({ replace: staleKey })}`
      : '/manga/shelf',
  });
}

type ShelfAlternative = MangaAlternativeResult | 'searching';

/** 蓋在失效書的封面上。卡片整張是連結，推薦的連結不能放進去，所以疊在外面 */
function StaleCover({
  staleKey,
  title,
  result,
}: {
  staleKey: string;
  title: string;
  result?: ShelfAlternative;
}) {
  const alternative = typeof result === 'object' ? result : null;
  return (
    <div
      // 有推薦時上下各讓開：未讀標籤與右下角的「看各来源」
      className={`pointer-events-none absolute inset-x-0 top-0 flex aspect-[3/4] flex-col items-center justify-center gap-2 px-2 text-white ${
        alternative ? 'pb-12 pt-8' : ''
      }`}
    >
      <Ban
        className={alternative ? 'h-8 w-8 [@media(max-width:359px)]:hidden' : 'h-10 w-10'}
        strokeWidth={1.5}
        aria-hidden='true'
      />
      <span className='text-sm font-medium'>已失效</span>
      {(result === 'searching' || result === 'none') && (
        <span className='text-center text-[11px] leading-4'>
          {result === 'searching' ? '正在其他来源找…' : '其他来源也没有'}
        </span>
      )}
      {alternative && (
        <Link
          href={shelfDetailHref(alternative.version, staleKey)}
          aria-label={`${alternative.similar ? '可能是同一部，' : ''}改看 ${
            alternative.version.sourceName
          } · ${alternative.count} 话：《${title}》`}
          className='group/alt pointer-events-auto flex max-w-full flex-col items-center gap-1 outline-none'
        >
          {alternative.similar && (
            <span className='text-[11px] leading-4'>可能是同一部</span>
          )}
          <span className='flex min-h-9 max-w-full items-center rounded-full bg-sky-700 px-3 text-xs font-medium transition-colors group-focus-visible/alt:ring-2 group-focus-visible/alt:ring-white [@media(hover:hover)]:group-hover/alt:bg-sky-800'>
            <span className='shrink-0'>改看&nbsp;</span>
            <span className='truncate'>
              {shortSourceName(alternative.version.sourceName)}
            </span>
            <span className='shrink-0'>&nbsp;· {alternative.count} 话</span>
          </span>
        </Link>
      )}
    </div>
  );
}

function MangaShelfSkeleton() {
  return (
    <div className='grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6'>
      {Array.from({ length: 12 }).map((_, index) => (
        <div key={index} className='space-y-2'>
          <div className='overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-950'>
            <div className='aspect-[3/4] w-full animate-pulse bg-gray-200 dark:bg-gray-800' />
            <div className='space-y-3 p-3'>
              <div className='h-4 w-3/4 animate-pulse rounded bg-gray-200 dark:bg-gray-800' />
              <div className='h-3 w-1/2 animate-pulse rounded bg-gray-200 dark:bg-gray-800' />
            </div>
          </div>
          <div className='h-9 w-full animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800' />
        </div>
      ))}
    </div>
  );
}

export default function MangaShelfPage() {
  const [shelf, setShelf] = useState<Record<string, MangaShelfItem>>({});
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState<Record<string, number>>({});
  const [alternatives, setAlternatives] = useState<
    Record<string, ShelfAlternative>
  >({});
  const searchedRef = useRef<string[]>([]);
  const lookedUpRef = useRef(new Set<string>());
  const lookupQueueRef = useRef(Promise.resolve());
  const searchQueueRef = useRef(Promise.resolve());
  const shelfRef = useRef(shelf);
  const leftRef = useRef(false);
  const [selectedTab, setTab] = useState<ShelfTab>('all');
  const [openWork, setOpenWork] = useState<OpenShelfWork | null>(null);
  const versionTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates<Record<string, MangaShelfItem>>(
      'mangaShelfUpdated',
      setShelf
    );

    getAllMangaShelf()
      .then(setShelf)
      .catch(() => undefined)
      .finally(() => setLoading(false));

    // 查不到就不標，書架照常顯示
    fetchStaleMangaShelf()
      .then((result) => {
        searchedRef.current = result.searched;
        setStale(result.stale);
      })
      .catch(() => undefined);

    return unsubscribe;
  }, []);

  // 失效的書一次只找一本：整個來源倒掉時可能有幾十本。
  // 書架可能先給舊快取、稍後才補齊，所以書架一變就把還沒找過的排進去；找過的不重找。
  useEffect(() => {
    leftRef.current = false;
    shelfRef.current = shelf;
    for (const key of Object.keys(stale)) {
      const item = shelf[key];
      if (!item || lookedUpRef.current.has(key)) continue;
      lookedUpRef.current.add(key);
      const stopped = () => leftRef.current || !shelfRef.current[key];
      const show = (result: ShelfAlternative) =>
        setAlternatives((prev) => ({ ...prev, [key]: result }));

      lookupQueueRef.current = lookupQueueRef.current
        .then(async () => {
          if (stopped()) return;
          const found = await findMangaAlternative(item, stale);
          if (typeof found === 'object' || searchedRef.current.includes(key)) {
            show(found);
            return;
          }
          // 去各來源搜尋要十幾秒，另外排，不擋其他書的推薦
          searchQueueRef.current = searchQueueRef.current
            .then(async () => {
              if (stopped()) return;
              // 排隊時可能已經搜到了：同一部有兩個版本失效，或在別的分頁搜過
              const known = await findMangaAlternative(item, stale);
              if (typeof known === 'object') {
                show(known);
                return;
              }
              show('searching');
              show(await searchMangaAlternative(item, stale, stopped));
            })
            .catch(() => show('unconfirmed'));
        })
        // 查不到就不推薦，換源照常可用
        .catch(() => undefined);
    }
    return () => {
      leftRef.current = true;
    };
  }, [shelf, stale]);

  const staleCount = useMemo(
    () => selectShelfEntries(shelf, 'stale', stale).length,
    [shelf, stale]
  );
  // 最後一本失效的書移走後，分頁跟著消失，回到全部
  const tab = selectedTab === 'stale' && !staleCount ? 'all' : selectedTab;
  const tabs: { key: ShelfTab; label: string }[] = staleCount
    ? [...SHELF_TABS, { key: 'stale', label: `已失效（${staleCount}）` }]
    : SHELF_TABS;

  const shelfList = useMemo(
    () => selectShelfEntries(shelf, tab, stale),
    [shelf, tab, stale]
  );

  const removeItem = async (sourceId: string, mangaId: string) => {
    const key = `${sourceId}+${mangaId}`;
    await deleteMangaShelf(sourceId, mangaId);
    setShelf((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  /** 先列出書架這一版，其他來源查到再接在後面 */
  const openVersions = (
    key: string,
    item: MangaShelfItem,
    trigger: HTMLButtonElement
  ) => {
    versionTriggerRef.current = trigger;
    const current: MangaSearchItem = {
      id: item.mangaId,
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      title: item.title,
      cover: item.cover,
      author: item.author,
      status: item.status,
      // 不帶書架存的話數：那是上次檢查時的，和其他來源的最新話數擺在一起會比錯
    };
    const opened: OpenShelfWork = {
      key,
      title: item.title,
      versions: [current],
      status: 'loading',
      shelfAtOpen: shelf,
    };
    setOpenWork(opened);
    // 比對是不是同一次打開：關掉再開同一本時，前一次晚到的結果不能蓋掉這次的
    fetchMangaVersions(item.title, key).then(
      (found) =>
        setOpenWork((prev) =>
          prev === opened
            ? {
                ...prev,
                versions: [current, ...found.versions],
                similar: found.similar,
                status: 'ready',
              }
            : prev
        ),
      () =>
        setOpenWork((prev) =>
          prev === opened ? { ...prev, status: 'failed' } : prev
        )
    );
  };

  const toggleVersion = (version: MangaSearchItem) => {
    const key = mangaVersionKey(version);
    if (shelf[key]) {
      void removeItem(version.sourceId, version.id);
      return;
    }
    const item = openWork?.shelfAtOpen[key] ?? toMangaShelfItem(version);
    setShelf((prev) => ({ ...prev, [key]: item }));
    // db.client 已顯示錯誤並用伺服器狀態回復 optimistic cache。
    saveMangaShelf(version.sourceId, version.id, item).catch(() => undefined);
  };

  // ponytail: 整包 upsert，與 cron 同時寫入時 last-write-wins；若實際出現丟標記再改 field-level PATCH
  const toggleFavorite = (item: MangaShelfItem) => {
    const key = `${item.sourceId}+${item.mangaId}`;
    const nextItem: MangaShelfItem = { ...item, favorite: !item.favorite };
    setShelf((prev) => ({ ...prev, [key]: nextItem }));
    // db.client 已顯示錯誤並用伺服器狀態回復 optimistic cache。
    saveMangaShelf(item.sourceId, item.mangaId, nextItem).catch(() => undefined);
  };

  return (
    <section className='mx-auto max-w-6xl'>
      <MangaSafeModeNotice />
      <div className='mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-500'>
        <span className='inline-flex items-center gap-2'>
          <BookOpen className='h-4 w-4 text-emerald-500' /> 共{' '}
          {shelfList.length} 本漫画
        </span>
        {/* 手機自成一列、放不下就橫捲：「已失效」晚一步出現時，下面的書不會被推動 */}
        <div className='scrollbar-hide -mx-3 flex w-[calc(100%+1.5rem)] gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:w-auto sm:px-0'>
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${
                tab === key
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <MangaShelfSkeleton />
      ) : shelfList.length === 0 ? (
        <div className='rounded-2xl bg-gray-50 p-10 text-center text-sm text-gray-500 dark:bg-gray-900/50'>
          {Object.keys(shelf).length === 0 ? '暂无书架内容' : '该分类暂无漫画'}
        </div>
      ) : (
        <div className='grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6'>
          {shelfList.map(([key, item]) => (
            <div key={key} className='relative flex h-full flex-col gap-2'>
              <button
                onClick={() => toggleFavorite(item)}
                aria-label={item.favorite ? '取消最爱' : '加入最爱'}
                className='absolute left-2 top-2 z-30 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white'
              >
                <Star
                  className={`h-4 w-4 ${
                    item.favorite ? 'fill-current text-amber-400' : ''
                  }`}
                />
              </button>
              <MangaCard
                className='flex-1'
                item={item}
                href={buildMangaDetailHref({
                  mangaId: item.mangaId,
                  sourceId: item.sourceId,
                  title: item.title,
                  cover: item.cover,
                  sourceName: item.sourceName,
                  returnTo: '/manga/shelf',
                })}
                subtitle={
                  key in stale ? staleSubtitle(stale[key]) : shelfSubtitle(item)
                }
                invalid={key in stale}
                updateCount={item.unreadChapterCount}
              />
              {key in stale && (
                <StaleCover
                  staleKey={key}
                  title={item.title}
                  result={alternatives[key]}
                />
              )}
              <MangaVersionButton
                label='看各来源'
                ariaLabel={`查看《${item.title}》各来源的话数`}
                expanded={openWork?.key === key}
                onOpen={(trigger) => openVersions(key, item, trigger)}
              />
              <div className='mt-auto grid grid-cols-2 gap-2'>
                <Link
                  href={buildMangaAlternateSearchHref(item.title)}
                  className='inline-flex h-9 items-center justify-center gap-1 whitespace-nowrap rounded-2xl border border-gray-200 px-2 text-xs font-medium text-sky-700 transition hover:border-sky-400 dark:border-gray-700 dark:text-sky-300'
                >
                  <Search className='h-3.5 w-3.5 shrink-0' />
                  换源
                </Link>
                <button
                  onClick={() => removeItem(item.sourceId, item.mangaId)}
                  className='inline-flex h-9 items-center justify-center whitespace-nowrap rounded-2xl border border-gray-200 px-2 text-xs font-medium text-gray-700 transition hover:border-red-300 hover:text-red-600 dark:border-gray-700 dark:text-gray-200'
                >
                  移出书架
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {openWork && (
        <MangaVersionSheet
          title={openWork.title}
          versions={openWork.versions}
          loading={openWork.status === 'loading'}
          currentKey={openWork.key}
          detailHref={(version) =>
            shelfDetailHref(
              version,
              // 換成另一本也失效的沒有意義
              openWork.key in stale && !(mangaVersionKey(version) in stale)
                ? openWork.key
                : undefined
            )
          }
          statusOf={(version) =>
            openWork.similar && mangaVersionKey(version) !== openWork.key
              ? { label: '可能是同一部', tone: 'slow' }
              : null
          }
          shelf={shelf}
          onToggleShelf={toggleVersion}
          onClose={() => setOpenWork(null)}
          triggerRef={versionTriggerRef}
          footer={
            <p className='pt-3 text-xs text-gray-500 dark:text-gray-400'>
              {openWork.status === 'failed'
                ? '暂时查不到其他来源。'
                : '这里只列出以前搜到过的来源。'}
              <Link
                href={buildMangaAlternateSearchHref(openWork.title)}
                className='ml-1 inline-flex min-h-11 items-center font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-300'
              >
                重新搜索全部来源
              </Link>
            </p>
          }
        />
      )}
    </section>
  );
}
