import { API_CONFIG, ApiSite } from '@/lib/config';
import { listCategoryPage } from '@/lib/downstream';
import { parseJsonLosslessIntegers } from '@/lib/json';
import { SearchResult } from '@/lib/types';

/** 來源放成人動畫的分類 */
const SHELF = '里番动漫';
// shortcut: 只翻最新的 100 部，約兩年份；要找更早的片時再往後翻
const PAGES = [1, 2, 3, 4, 5];
/** 2025、2026 年的 77 部實測：六成以上的 68 部全對，再低就會配錯 */
const ALIKE = 0.6;
const MINUTE = 60 * 1000;

const shelfIds = new Map<string, { id: string | null; expires: number }>();

async function shelfOf(api: string): Promise<string | null> {
  const known = shelfIds.get(api);
  if (known && known.expires > Date.now()) return known.id;
  let id: string | null = null;
  // 沒回應的過幾分鐘再問
  let keepFor = 5 * MINUTE;
  try {
    const response = await fetch(`${api}?ac=list`, {
      headers: API_CONFIG.search.headers,
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      const data = parseJsonLosslessIntegers<{
        class?: { type_id: string | number; type_name: string }[];
      }>(await response.text());
      const shelf = data.class?.find((one) => one.type_name.includes(SHELF));
      id = shelf ? String(shelf.type_id) : null;
      keepFor = 24 * 60 * MINUTE;
    }
  } catch {
    // 這個來源先當作沒有
  }
  shelfIds.set(api, { id, expires: Date.now() + keepFor });
  return id;
}

/**
 * 里番分類的第 page 頁，新的在前面，給動漫頁的「里番」分頁用。
 * 好幾個來源都有時用片子最新的那個：有的早就不更新了。
 * 沒有來源有這個分類、或已經翻完，是空的；來源沒回應就丟錯
 */
export async function listAdultShelf(
  sites: ApiSite[],
  page: number
): Promise<SearchResult[]> {
  const shelves = await Promise.all(
    sites.map(async (site) => {
      const id = await shelfOf(site.api);
      if (!id) return null;
      const { results, pageCount = 1 } = await listCategoryPage(site, id, 1);
      const newest = Math.max(
        0,
        ...results.map((film) => Number(film.year) || 0)
      );
      return { site, id, results, pageCount, newest };
    })
  );
  const best = shelves.reduce(
    (one, other) =>
      other && (!one || other.newest > one.newest) ? other : one,
    null
  );
  if (!best) return [];
  if (page > 1 && page > best.pageCount) return [];
  const { results } =
    page === 1 ? best : await listCategoryPage(best.site, best.id, page);
  if (!results.length) throw new Error(`${best.site.name} 沒有回應`);
  return results;
}

const hanOf = (title: string) =>
  new Set(title.normalize('NFKC').match(/[\u4e00-\u9fff]/g) ?? []);

/** 兩個譯名用的字有幾成一樣，不管順序。只有一個字一樣的不算 */
const alike = (one: Set<string>, other: Set<string>) => {
  let shared = 0;
  one.forEach((char) => {
    if (other.has(char)) shared += 1;
  });
  return shared > 1 ? (2 * shared) / (one.size + other.size) : 0;
};

/** 來源會在片名後面包一段副標：《孤独人妻～……～》就是《孤独人妻》 */
const withoutSubtitle = (title: string) =>
  title.normalize('NFKC').replace(/^(.+?)\s*[~〜][^~〜]+[~〜]\s*$/, '$1');

/**
 * 成人動畫的譯名各取各的，《樱裂·散落花瓣》在來源叫《樱花绽裂 飘落的花瓣》，用名字搜碰不到。
 * 一年只有幾十部、都放在同一個分類，直接翻那一份來比用字。
 * 找到的會直接播：只能拿確定是成人動畫的來找，不然會拿一般片配到成人片。
 */
export async function findOnAdultShelf(
  names: string[],
  year: string,
  sites: ApiSite[]
): Promise<SearchResult[]> {
  const wanted = names.map(hanOf);
  const found = await Promise.all(
    sites.map(async (site) => {
      const id = await shelfOf(site.api);
      if (!id) return [];
      const pages = await Promise.all(
        PAGES.map((page) => listCategoryPage(site, id, page))
      );
      const films = new Map<string, SearchResult>();
      pages
        .flatMap(({ results }) => results)
        .forEach((film) => {
          const titles = [film.title, withoutSubtitle(film.title)].map(hanOf);
          if (
            film.year === year &&
            wanted.some((name) =>
              titles.some((own) => alike(name, own) >= ALIKE)
            )
          ) {
            films.set(film.id, film);
          }
        });
      // 同一年有兩部都像，分不出是哪一部就不給
      return films.size === 1 ? Array.from(films.values()) : [];
    })
  );
  return found.flat();
}
