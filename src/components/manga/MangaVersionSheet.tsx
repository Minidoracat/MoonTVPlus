'use client';

import { Check, RefreshCw } from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { fetchMangaChapterSummaries } from '@/lib/db.client';
import type {
  MangaChapterSummary,
  MangaSearchItem,
  MangaShelfItem,
} from '@/lib/manga.types';
import { shortSourceName } from '@/lib/manga-alternative';
import {
  formatMangaChapterLine,
  mangaVersionKey,
} from '@/lib/manga-search-view';
import type { MangaSourceStatusLabel } from '@/lib/manga-source-health';

import MangaParts from '@/components/manga/MangaParts';
import { MangaSourceSpeed } from '@/components/manga/MangaSourceFinder';
import { Act, Btn, Note, Pic, Sheet, toast } from '@/components/ui';

/** 對齊伺服器抓章節的並發數；一次全送的話，排在後面的會在輪到之前就逾時 */
const SUMMARY_CONCURRENCY = 4;

/**
 * 同一部漫畫的各來源版本。開啟時才掛載；打開後才補查還沒有話數的版本，
 * 查到就填上，列的順序不動。
 */
export default function MangaVersionSheet({
  title,
  versions,
  loading = false,
  similar = false,
  currentKey,
  here = false,
  hrefFor,
  shelf,
  onReloadShelf,
  onToggleShelf,
  onSummary,
  statusOf,
  foot,
  onClose,
  children,
}: {
  title: string;
  versions: MangaSearchItem[];
  /** 還在找其他版本 */
  loading?: boolean;
  /** 除了目前這個，其他的只是書名相近 */
  similar?: boolean;
  /** 現在看的是哪一個；從搜尋結果打開時還沒有 */
  currentKey?: string;
  /** 已經在目前那個版本的介紹頁：按它只要關掉面板 */
  here?: boolean;
  hrefFor: (item: MangaSearchItem) => string;
  /** null 是還沒讀到，這時候不能加入 */
  shelf: Record<string, MangaShelfItem> | null;
  /** 書架讀不到時才給：再讀一次 */
  onReloadShelf?: () => void;
  onToggleShelf: (item: MangaSearchItem) => void;
  /** 補查到的話數，讓外面的卡片一起更新 */
  onSummary?: (key: string, summary: MangaChapterSummary) => void;
  statusOf: (item: MangaSearchItem) => MangaSourceStatusLabel | null;
  foot?: ReactNode;
  onClose: () => void;
  /** 清單下面的說明 */
  children?: ReactNode;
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
      fetchMangaChapterSummaries([
        { sourceId: item.sourceId, mangaId: item.id },
      ])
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
      if (
        item.latestChapterCount !== undefined ||
        requestedRef.current.has(key)
      )
        continue;
      requestedRef.current.add(key);
      queueRef.current.push(item);
    }
    pump();
  }, [pump, versions]);

  return (
    <Sheet
      open
      onClose={onClose}
      title={currentKey ? '換來源' : '看各來源'}
      sub={[
        title,
        currentKey ? '按一列就改看那個來源' : '按一列就看那個來源的',
      ].join('　')}
      foot={foot}
    >
      {!shelf && onReloadShelf && (
        <div className='ui-mg-gap'>
          <Note
            kind='warn'
            title='書架讀不到，先不能加入'
            acts={
              <Btn sm icon={RefreshCw} onClick={onReloadShelf}>
                重新讀取書架
              </Btn>
            }
          />
        </div>
      )}
      <div className='ui-list'>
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
            item.latestChapterCount !== undefined
              ? formatMangaChapterLine(item, { total: true }) || '還沒有章節'
              : summary === null
              ? '暫時讀不到話數'
              : '正在讀話數…';
          const current = key === currentKey;
          const shelved = Boolean(shelf?.[key]);
          const name = shortSourceName(item.sourceName);
          // 同一個來源有好幾個版本、或書名不一樣時，要分得出是哪一本
          const note = [
            versions.some(
              (other) => other !== version && other.sourceId === item.sourceId
            ) && item.author,
            item.title !== title && item.title,
          ]
            .filter(Boolean)
            .join('　');
          return (
            <div
              key={key}
              className={`ui-li ui-mg-row${current ? ' ui-on' : ''}`}
            >
              <Act
                href={current && here ? undefined : hrefFor(item)}
                aria-current={current || undefined}
                onClick={() => {
                  onClose();
                  if (currentKey && !current) toast(`已改看${name}`);
                }}
              >
                <Pic src={item.cover} />
                <span className='ui-li-t'>
                  <b>{name}</b>
                  {current && <small>目前看這個</small>}
                  {similar && !current && (
                    <small className='ui-warn-t'>可能是同一部</small>
                  )}
                  <small>
                    <MangaParts text={chapterLine} />
                  </small>
                  {note && <small>{note}</small>}
                  <MangaSourceSpeed status={statusOf(item)} />
                </span>
              </Act>
              <Btn
                sm
                icon={shelved ? Check : undefined}
                on={shelved}
                disabled={!shelf}
                aria-label={`${name}：${shelved ? '已在書架' : '加入書架'}`}
                onClick={() => onToggleShelf(item)}
              >
                {shelved ? '已在書架' : '加入書架'}
              </Btn>
            </div>
          );
        })}
      </div>
      {loading && (
        <p role='status' className='ui-dim ui-mg-gap'>
          正在找其他來源…
        </p>
      )}
      {children}
    </Sheet>
  );
}
