import { API_CONFIG, ApiSite } from '@/lib/config';
import { listCategoryPage } from '@/lib/downstream';
import { parseJsonLosslessIntegers } from '@/lib/json';
import { SearchResult } from '@/lib/types';

/** 來源放成人動畫的分類 */
const SHELF = '里番动漫';
// shortcut: 找同一部時只比最新的 100 部，約兩年份；更早的沒量過準不準，要放寬先量
const LATEST = 100;
/** 2025、2026 年的 77 部實測：六成以上的 68 部全對，再低就會配錯 */
const ALIKE = 0.6;
const MINUTE = 60 * 1000;
/** 「里番」分頁一次給幾部 */
const SIZE = 30;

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

const shelves = new Map<string, { films: SearchResult[]; expires: number }>();

/** 整份抓回來記著：來源不能照點閱數排、也不能照題材篩，要自己來 */
async function loadShelf(site: ApiSite): Promise<SearchResult[]> {
  const id = await shelfOf(site.api);
  if (!id) return [];
  const { results, pageCount = 1 } = await listCategoryPage(site, id, 1);
  if (!results.length) throw new Error(`${site.name} 沒有回應`);
  const pages = [results];
  let missing = Array.from({ length: pageCount - 1 }, (_, index) => index + 2);
  // 來源偶爾會斷線，沒拿到的再問兩次
  for (let round = 0; round < 3 && missing.length; round += 1) {
    await Promise.all(
      missing.map(async (page) => {
        const more = await listCategoryPage(site, id, page);
        if (more.results.length) pages[page - 1] = more.results;
      })
    );
    missing = missing.filter((page) => !pages[page - 1]);
  }
  const films = Array.from(
    new Map(pages.flat().map((film) => [film.id, film])).values()
  );
  // 還是缺頁的先用著，過一會兒再抓一次
  const keepFor = missing.length ? MINUTE : 60 * MINUTE;
  shelves.set(site.api, { films, expires: Date.now() + keepFor });
  return films;
}

/** 這個來源的整份里番，新的在前面。舊了先給舊的，在背景換新 */
async function filmsOf(site: ApiSite): Promise<SearchResult[]> {
  const kept = shelves.get(site.api);
  if (!kept) return loadShelf(site);
  if (kept.expires <= Date.now()) {
    kept.expires = Date.now() + MINUTE;
    loadShelf(site).catch(() => undefined);
  }
  return kept.films;
}

export interface ShelfPicks {
  /** 片名或來源標籤裡有其中一個詞就算，用空白隔開 */
  genre?: string;
  /** 2026，或 2010年代 */
  year?: string;
  /** 1、2，或 3（三集以上） */
  episodes?: string;
  /** hits 最多人看、year 年份新到舊；沒有就是最近更新 */
  sort?: string;
}

const fits = (film: SearchResult, { genre, year, episodes }: ShelfPicks) => {
  const count = film.episodes.length;
  return (
    (!genre ||
      genre
        .split(' ')
        .some((word) => `${film.title} ${film.class}`.includes(word))) &&
    (!year ||
      film.year === year ||
      (year.endsWith('0年代') && film.year.slice(0, 3) === year.slice(0, 3))) &&
    (!episodes || (episodes === '3' ? count >= 3 : String(count) === episodes))
  );
};

const newestOf = (films: SearchResult[]) =>
  Math.max(0, ...films.map((film) => Number(film.year) || 0));

/**
 * 動漫頁「里番」分頁的第 page 頁。
 * 好幾個來源都有時用片子最新的那個：有的早就不更新了。
 * 沒有來源有這個分類、或已經翻完，是空的；來源沒回應就丟錯
 */
export async function listAdultShelf(
  sites: ApiSite[],
  page: number,
  picks: ShelfPicks = {}
): Promise<SearchResult[]> {
  let failed: unknown;
  const found = await Promise.all(
    sites.map((site) =>
      filmsOf(site).catch((error) => {
        failed = error;
        return [];
      })
    )
  );
  const best = found.reduce(
    (one, other) => (newestOf(other) > newestOf(one) ? other : one),
    []
  );
  if (!best.length && failed) throw failed;
  const films = best.filter((film) => fits(film, picks));
  if (picks.sort === 'hits') {
    films.sort((a, b) => (b.vod_hits ?? 0) - (a.vod_hits ?? 0));
  } else if (picks.sort === 'year') {
    films.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
  }
  return films.slice((page - 1) * SIZE, page * SIZE);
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
      const shelf = await filmsOf(site).catch(() => []);
      const films = shelf.slice(0, LATEST).filter((film) => {
        const titles = [film.title, withoutSubtitle(film.title)].map(hanOf);
        return (
          film.year === year &&
          wanted.some((name) => titles.some((own) => alike(name, own) >= ALIKE))
        );
      });
      // 同一年有兩部都像，分不出是哪一部就不給
      return films.length === 1 ? films : [];
    })
  );
  return found.flat();
}
