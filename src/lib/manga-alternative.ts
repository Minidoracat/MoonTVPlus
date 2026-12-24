import { fetchMangaChapterSummaries, fetchMangaVersions } from '@/lib/db.client';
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
