import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  deleteMangaShelf,
  fetchMangaChapterSummaries,
  fetchMangaShelfItem,
  fetchMangaVersions,
  saveMangaShelf,
} from '@/lib/db.client';
import type { MangaSearchItem, MangaShelfItem } from '@/lib/manga.types';
import { mangaVersionKey } from '@/lib/manga-search-view';

/** 已失效的書可以改看的版本 */
export interface MangaAlternative {
  version: MangaSearchItem;
  /** 剛確認讀得到的話數 */
  count: number;
  /** 書名只是相近，要請使用者自己確認 */
  similar: boolean;
}

/** 「Komiic (ZH)」→「Komiic」 */
export const shortSourceName = (name: string) =>
  name.replace(/ \([A-Z-]+\)$/, '');

/** 每本最多向幾個版本當場確認，避免一次敲太多來源網站 */
const MAX_CONFIRM = 3;

/** 在其他來源找話數最多、而且現在讀得到章節的版本；沒有就回 null */
export async function findMangaAlternative(
  item: MangaShelfItem,
  stale: Record<string, number>
): Promise<MangaAlternative | null> {
  const { versions, similar } = await fetchMangaVersions(
    item.title,
    `${item.sourceId}+${item.mangaId}`
  );
  const candidates = versions.filter(
    (version) =>
      version.sourceId !== item.sourceId &&
      !(mangaVersionKey(version) in stale)
  );
  // 伺服器只在 6 小時內讀到過章節時才帶話數；其餘照已知話數由多到少當場問
  const unconfirmed = candidates
    .filter((version) => version.latestChapterCount === undefined)
    .slice(0, MAX_CONFIRM);
  const summaries = unconfirmed.length
    ? await fetchMangaChapterSummaries(
        unconfirmed.map((version) => ({
          sourceId: version.sourceId,
          mangaId: version.id,
        }))
        // 問不到時，已確認過的版本仍可推薦
      ).catch(() => ({} as Awaited<ReturnType<typeof fetchMangaChapterSummaries>>))
    : {};

  let best: MangaAlternative | null = null;
  for (const version of candidates) {
    const count =
      version.latestChapterCount ??
      summaries[mangaVersionKey(version)]?.count ??
      0;
    if (count > (best?.count ?? 0)) best = { version, count, similar };
  }
  return best;
}

/** 把書架上失效的書換成另一個來源；換之前的樣子都留著，復原才回得去 */
export interface MangaShelfSwap {
  removed: MangaShelfItem;
  added: MangaShelfItem;
  /** 新的那本原本就在書架上時的樣子 */
  previous: MangaShelfItem | null;
  /** 誰的書架：在別的分頁換了帳號，不能復原到別人的書架上 */
  username?: string;
}

const currentUsername = () => getAuthInfoFromBrowserCookie()?.username;

function assertSameAccount(swap: MangaShelfSwap) {
  if (swap.username !== currentUsername()) throw new Error('帳號已切換');
}

/**
 * stale 是失效的那本，replacement 是新來源剛讀到的書架項目；兩本都以伺服器上最新的為準。
 * 只準備不寫入：失敗重試要沿用同一份，否則會把自己剛存的那本當成原本就有的。
 */
export async function planMangaShelfSwap(
  stale: MangaShelfItem,
  replacement: MangaShelfItem
): Promise<MangaShelfSwap> {
  const username = currentUsername();
  const [removed, previous] = await Promise.all([
    fetchMangaShelfItem(stale.sourceId, stale.mangaId),
    fetchMangaShelfItem(replacement.sourceId, replacement.mangaId),
  ]);
  if (!removed) throw new Error('失效的那本已不在書架上');
  if (previous) {
    // 進度是它自己的，只補最愛
    const added =
      removed.favorite && !previous.favorite
        ? { ...previous, favorite: true }
        : previous;
    return { removed, added, previous, username };
  }
  return {
    removed,
    previous,
    username,
    added: {
      ...replacement,
      // 收藏時間用現在的（失效從那天起算），書架位置靠 updateTime 留在原處
      updateTime: removed.updateTime ?? removed.saveTime,
      favorite: removed.favorite,
      // 只留文字：章節 ID 是舊來源的，各來源的分話也對不起來
      ...(removed.lastChapterName && {
        lastChapterId: undefined,
        lastChapterName: removed.lastChapterName,
      }),
    },
  };
}

/** 新的存好了才移出失效的，中途失敗書架也不會少一本。可以整個重跑 */
export async function applyMangaShelfSwap(swap: MangaShelfSwap): Promise<void> {
  assertSameAccount(swap);
  const { removed, added, previous } = swap;
  if (added !== previous) {
    await saveMangaShelf(added.sourceId, added.mangaId, added);
  }
  await deleteMangaShelf(removed.sourceId, removed.mangaId);
}

export async function undoMangaShelfSwap(swap: MangaShelfSwap): Promise<void> {
  assertSameAccount(swap);
  const { removed, added, previous } = swap;
  await saveMangaShelf(removed.sourceId, removed.mangaId, removed);
  if (!previous) {
    await deleteMangaShelf(added.sourceId, added.mangaId);
  } else if (added !== previous) {
    // 只還原最愛：換掉之後可能又讀了幾話
    const latest = await fetchMangaShelfItem(added.sourceId, added.mangaId);
    if (latest) {
      await saveMangaShelf(added.sourceId, added.mangaId, {
        ...latest,
        favorite: previous.favorite,
      });
    }
  }
}
