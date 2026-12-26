import { seasonKey } from './film-title-match';
import type { SearchResult } from './types';

/** 最多多等這麼久，時間到就用已經找到的 */
const LIMIT_MS = 12_000;

/** 有假名的是日文原名，來源只有中文名，不算 */
const chineseCount = (text: string) =>
  /[\u3040-\u30ff]/.test(text)
    ? 0
    : (text.match(/[\u4e00-\u9fff]/g) ?? []).length;

/**
 * 片名裡最好認的那一段，就是中文字最多的：《迪士尼 扭曲仙境 EPISODE of SAVANACLAW 第二季》是「扭曲仙境」。
 * 來源是逐字比對，多一個標點、季數寫法不同就找不到。
 */
export const mainPart = (title: string) =>
  title
    .normalize('NFKC')
    .replace(/第\s*[\d一二三四五六七八九十]+\s*(?:季|部分)/g, ' ')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .map((part) => part.replace(/\d+$/, ''))
    .reduce(
      (best, part) =>
        chineseCount(part) > Math.max(1, chineseCount(best)) ? part : best,
      ''
    );

interface OtherNames {
  names?: string[];
  /** 伺服器已經在來源找到的同一部，片名也在 names 裡 */
  films?: SearchResult[];
}

const askNames = async (title: string, year: string): Promise<OtherNames> => {
  const response = await fetch(
    `/api/search/names?${new URLSearchParams({ title, year })}`
  );
  return response.ok ? response.json() : {};
};

interface Asked {
  title: string;
  year?: string | null;
  /** 第一次搜到的。伺服器會順便問別的譯名，要的那部常常已經在裡面，只是名字對不上 */
  first: SearchResult[];
  /** 片型對不對：同一年可能有同名的電影和劇集 */
  fits: (item: SearchResult) => boolean;
}

interface FoundAgain {
  /** 同一部，可以直接播：片名或它別的名字整個一樣，又寫明同一年 */
  same: SearchResult[];
  /** 兩次搜到的全部，拿去挑「名字很像」的 */
  found: SearchResult[];
  /** 這部片別的中文名 */
  names: string[];
  /** 用來源寫的那個名字再問一次的結果。一開始常只有一兩個來源，補齊了才有得換 */
  more: Promise<SearchResult[]>;
}

/**
 * 每個來源都問過、沒有同名的，拿別的譯名再對一次；還是沒有才換個寫法重找：
 * 先問片名裡最好認的那一段，再一個一個問這部片別的名字，找到就停。
 */
export const searchAgain = async (
  { title, year, first, fits }: Asked,
  search: (query: string) => Promise<SearchResult[]>
): Promise<FoundAgain> => {
  if (!title || !year || !/^\d{4}$/.test(year)) {
    return { same: [], found: first, names: [], more: Promise.resolve([]) };
  }
  const found = new Map<string, SearchResult>();
  const keep = (items: SearchResult[]) =>
    items.forEach((item) => {
      const key = `${item.source}+${item.id}`;
      if (!found.has(key)) found.set(key, item);
    });
  keep(first);
  let names: string[] = [];
  let timeUp = false;
  const asked = new Set([title.trim()]);

  const same = () => {
    const keys = new Set([title, ...names].map(seasonKey));
    return Array.from(found.values()).filter(
      (item) =>
        item.year === year && keys.has(seasonKey(item.title)) && fits(item)
    );
  };
  const ask = async (query: string) => {
    if (!query || asked.has(query)) return;
    asked.add(query);
    // 這次沒問到就算了，還有別的名字可以問
    keep(await search(query).catch(() => []));
  };
  const main = ask(mainPart(title));
  const run = async () => {
    const other = await askNames(title, year).catch((): OtherNames => ({}));
    names = other.names ?? [];
    keep(other.films ?? []);
    if (same().length) return;
    await main;
    for (const name of names) {
      // 別的名字最多問三個，問太多會被來源擋
      if (timeUp || asked.size > 4 || same().length) return;
      await ask(mainPart(name));
    }
  };

  let timer: number | undefined;
  await Promise.race([
    run(),
    new Promise<void>((done) => {
      timer = window.setTimeout(done, LIMIT_MS);
    }),
  ]);
  window.clearTimeout(timer);
  timeUp = true;
  const list = same();
  return {
    same: list,
    found: Array.from(found.values()),
    names,
    more: list.length
      ? Promise.all([main, ask(mainPart(list[0].title))]).then(same)
      : Promise.resolve([]),
  };
};
