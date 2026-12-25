import type { MangaSearchItem, MangaShelfItem } from '@/lib/manga.types';
import { getMangaChapterLabel } from '@/lib/manga-reader';

export type ShelfTab = 'all' | 'favorite' | 'ongoing' | 'completed' | 'stale';

export const SHELF_TABS: { key: ShelfTab; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'favorite', label: '最愛' },
  { key: 'ongoing', label: '連載中' },
  { key: 'completed', label: '已完結' },
];

/** 從搜尋結果或來源清單直接收藏；章節進度等欄位由詳情頁與更新排程補上 */
export function toMangaShelfItem(item: MangaSearchItem): MangaShelfItem {
  return {
    title: item.title,
    cover: item.cover,
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    mangaId: item.id,
    saveTime: Date.now(),
    description: item.description,
    author: item.author,
    status: item.status,
  };
}

const isCompleted = (item: Pick<MangaShelfItem, 'status'>) => {
  const status = (item.status ?? '').trim().toUpperCase();
  // 否定前缀优先：未完结 / UNFINISHED / NOT_COMPLETED 都是连载中。
  if (/^(NOT_|UN)/.test(status) || status.includes('未完')) return false;
  return /完结|完結|COMPLETED|FINISHED/.test(status);
};

/** 書名下面那幾行：看到哪、最新到哪；兩個都不知道就寫作者 */
export function shelfLines(
  item: MangaShelfItem,
  readChapterName = item.lastChapterName
): string[] {
  const lines = [
    readChapterName && `看到${getMangaChapterLabel(readChapterName)}`,
    item.latestChapterName &&
      `${isCompleted(item) ? '全部到' : '最新'}${getMangaChapterLabel(
        item.latestChapterName
      )}`,
  ].filter((line): line is string => Boolean(line));
  return lines.length > 0 || !item.author ? lines : [item.author];
}

/** 連續這麼久讀不到章節才算失效；來源常有幾小時的暫時故障 */
const STALE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * 找出已失效的書：key → 最後一次讀到章節的時間（毫秒，從沒讀到過是 0）。
 *
 * fetchedAt 是漫畫伺服器記下的最後成功時間，每小時的更新排程會推進它；沒有記錄的書不判斷。
 * 和書架上最近一次成功比，不和現在比：排程停擺時大家一起停住，才不會整架誤標。
 * 剛收藏的書可能很久沒人讀過，從收藏時間起算。
 */
export function findStaleShelf(
  shelf: Record<string, MangaShelfItem>,
  fetchedAt: Record<string, number>,
  now = Date.now()
): Record<string, number> {
  const newest = Math.max(
    0,
    ...Object.keys(shelf).map((key) => fetchedAt[key] ?? 0)
  );
  // 整個書架都讀不到，多半是漫畫伺服器自己的問題
  if (now - newest >= STALE_AFTER_MS) return {};
  return Object.fromEntries(
    Object.entries(shelf)
      .filter(
        ([key, item]) =>
          key in fetchedAt &&
          newest - Math.max(fetchedAt[key], item.saveTime) >= STALE_AFTER_MS
      )
      .map(([key]) => [key, fetchedAt[key]])
  );
}

export function staleSubtitle(lastReadAt: number): string {
  if (!lastReadAt) return '一直讀不到章節';
  const date = new Date(lastReadAt);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} 後讀不到`;
}

/** 依分页筛选书架，并把有未读更新的固定置顶；其内按更新时间新→旧，其余按 updateTime ?? saveTime。 */
export function selectShelfEntries(
  shelf: Record<string, MangaShelfItem>,
  tab: ShelfTab,
  stale: Record<string, number> = {}
): [string, MangaShelfItem][] {
  const entries = Object.entries(shelf).filter(([key, item]) => {
    if (tab === 'stale') return key in stale;
    if (tab === 'favorite') return item.favorite === true;
    if (tab === 'completed') return isCompleted(item);
    if (tab === 'ongoing') return !isCompleted(item);
    return true;
  });
  return entries.sort(([, a], [, b]) => {
    const aUnread = (a.unreadChapterCount ?? 0) > 0;
    const bUnread = (b.unreadChapterCount ?? 0) > 0;
    if (aUnread !== bUnread) return aUnread ? -1 : 1;
    if (aUnread) return (b.updateTime ?? 0) - (a.updateTime ?? 0);
    return (b.updateTime ?? b.saveTime) - (a.updateTime ?? a.saveTime);
  });
}
