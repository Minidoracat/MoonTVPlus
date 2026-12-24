import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  currentMangaAdultView,
  deleteMangaShelf,
  fetchMangaChapterSummaries,
  fetchMangaShelfItem,
  fetchMangaVersions,
  saveMangaShelf,
} from '@/lib/db.client';
import type {
  MangaSearchItem,
  MangaSearchResult,
  MangaShelfItem,
  MangaSource,
} from '@/lib/manga.types';
import {
  type MangaSearchSourceHints,
  mangaVersionKey,
  planMangaSearchBatches,
} from '@/lib/manga-search-view';
import { readMangaSourceHealth } from '@/lib/manga-source-health';
import { mangaBareTitle, mangaTitleKey } from '@/lib/manga-title-key';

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

/** none＝其他來源沒有；unconfirmed＝有，但這次問不到讀不讀得到 */
export type MangaAlternativeResult = MangaAlternative | 'none' | 'unconfirmed';

/** 在伺服器已知的作品裡，找其他來源話數最多、而且現在讀得到章節的版本 */
export async function findMangaAlternative(
  item: MangaShelfItem,
  stale: Record<string, number>
): Promise<MangaAlternativeResult> {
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
  const unconfirmed = candidates.filter(
    (version) => version.latestChapterCount === undefined
  );
  const summaries = unconfirmed.length
    ? await fetchMangaChapterSummaries(
        unconfirmed.slice(0, MAX_CONFIRM).map((version) => ({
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
  if (best) return best;
  // 沒有章節會明確回 0；整筆不見是逾時、來源出錯，或排在後面沒問到
  return unconfirmed.some((version) => !(mangaVersionKey(version) in summaries))
    ? 'unconfirmed'
    : 'none';
}

const SEARCHED_KEY = 'moontv_manga_alternative_searched';
const SEARCH_AGAIN_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** 安全模式開著時只查得到一部分來源，和關掉時分開記 */
const searchedKey = (item: MangaShelfItem) =>
  `${currentMangaAdultView()}:${item.sourceId}+${item.mangaId}`;

/** 7 天內去各來源找過的書 */
function readSearched(): Record<string, number> {
  try {
    const saved: Record<string, number> =
      JSON.parse(localStorage.getItem(SEARCHED_KEY) ?? '{}') ?? {};
    return Object.fromEntries(
      Object.entries(saved).filter(([, at]) => {
        const age = Date.now() - at;
        return age >= 0 && age < SEARCH_AGAIN_AFTER_MS;
      })
    );
  } catch {
    return {};
  }
}

export const wasMangaAlternativeSearched = (item: MangaShelfItem) =>
  searchedKey(item) in readSearched();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`请求 ${url} 失败: ${res.status}`);
  return res.json();
}

/**
 * 去各來源搜尋這本書；搜到的作品伺服器會記住，再照平常的方式挑版本。
 * 沒查完就丟錯（斷線、來源全部失敗、stopped），不能當成其他來源沒有。
 */
export async function searchMangaAlternative(
  item: MangaShelfItem,
  stale: Record<string, number>,
  stopped: () => boolean
): Promise<MangaAlternativeResult> {
  const key = searchedKey(item);
  const title = item.title.trim();
  const bareTitle = mangaBareTitle(title);
  const [titleKey, bareKey] = [title, bareTitle].map((name) =>
    mangaTitleKey(name, (text) => text)
  );
  if (!titleKey) throw new Error('沒有書名可以搜');
  const keywords =
    bareKey && bareKey !== titleKey ? [bareTitle, title] : [title];

  const { sources, maxSources, probe } = await getJson<{
    sources: MangaSource[];
    maxSources?: number;
    probe?: MangaSearchSourceHints['probe'];
  }>('/api/manga/sources');
  const batches = planMangaSearchBatches({
    requestedSourceIds: sources
      .map((source) => source.id)
      .filter((id) => id !== item.sourceId),
    defaultSourceIds: [],
    maxSources,
    hints: { probe, health: readMangaSourceHealth() },
  });

  let found: MangaAlternativeResult = 'none';
  for (const keyword of keywords) {
    let attempted = 0;
    let failed = 0;
    for (const { sourceIds, total } of batches) {
      // server＝沒有來源可查或不知道上限，送出去會變成伺服器自己挑、一次全查
      if (stopped() || total === 'server') throw new Error('沒有查完');
      const params = new URLSearchParams({
        q: keyword,
        sourceIds: sourceIds.join(','),
      });
      const result = await getJson<MangaSearchResult>(
        `/api/manga/search?${params}`
      );
      attempted += result.attemptedSources;
      failed += result.failedSources.length;
    }
    if (stopped()) throw new Error('沒有查完');
    if (!(attempted > failed)) throw new Error('所有来源都搜索失败');
    found = await findMangaAlternative(item, stale);
    if (typeof found === 'object') break;
  }

  try {
    localStorage.setItem(
      SEARCHED_KEY,
      JSON.stringify({ ...readSearched(), [key]: Date.now() })
    );
  } catch {
    // 存不了就下次再找一次
  }
  return found;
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
