/* eslint-disable no-console */
import type { BangumiName } from '@/lib/bangumi.client';
import { fetchBangumiFromServer } from '@/lib/bangumi.server';
import { getConfig } from '@/lib/config';
import { titleKey } from '@/lib/film-title-match';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SAVED = 1000;
const CHINESE_NUMBERS = '一二三四五六七八九十';

export interface NamedFilm {
  title: string;
  year?: number;
}

export interface BangumiHit {
  id: number;
  name: string;
  name_cn?: string;
  date?: string;
}

/** 日文片名拆成本名、第幾季、是不是迷你動畫、片尾的年份（AniList 會寫成「ドラえもん (2005)」） */
const parse = (title: string) => {
  let season: number | undefined;
  let mini = false;
  let made: number | undefined;
  const name = title
    .normalize('NFKC')
    .replace(/\s*\((\d{4})\)\s*$/, (_, year: string) => {
      made = Number(year);
      return '';
    })
    .replace(
      /(?:シーズン|season)\s*(\d+)|第?(\d+)\s*期/i,
      (_, one?: string, other?: string) => {
        season = Number(one ?? other);
        return ' ';
      }
    )
    .replace(/ミニアニメ(?:劇場)?/, () => {
      mini = true;
      return ' ';
    })
    // 「第2クール」和「2クール」一樣
    .replace(/第(?=\d)/g, '')
    .trim();
  return { name, key: titleKey(name), season, mini, made };
};

/** 中文名後面的第幾季 */
const SEASON_END = /\s*第[\d一二三四五六七八九十]+季\s*$/;

/** 多出來的這段是第幾集、第幾幕或別的版本，就不是同一部的副標 */
const OTHER_PART =
  /^[\s\p{P}\p{S}]*(?:\d|[ivx]+\b|ミニ|劇場|映画|ova|oad|総集|特別|番外|外伝|続)/iu;

/** 除了前面那段，後面還多寫了什麼；前面不一樣就沒有 */
const restOf = (long: string, short: string) =>
  short && long.toLowerCase().startsWith(short.toLowerCase())
    ? long.slice(short.length)
    : '';

/**
 * 只差副標：Bangumi 多寫的，前面要有空格或標點，才不會把「…ミニ」當成本篇；
 * AniList 多寫的，只認「~…~」，其他的多半是另一部（「… ちょいたし」是迷你動畫）。
 */
const onlySubtitle = (bangumi: string, anilist: string) => {
  const extra = restOf(bangumi, anilist);
  return (
    (/^[\s\p{P}\p{S}]/u.test(extra) && !OTHER_PART.test(extra)) ||
    /^\s*~.+~$/.test(restOf(anilist, bangumi))
  );
};

/**
 * 搜到的裡面哪一部是它。編號會拿去開介紹、認收藏，寧可不給也不能給錯：
 * 要同一年、名字整個一樣，而且只有一部。
 * 只差副標的可能是另一版（「… 完全版」），只借中文名；
 * 只有別季或本篇對得上時，借它的中文名再補上第幾季。
 */
export const pickBangumiName = (
  { title, year }: NamedFilm,
  hits: BangumiHit[]
): BangumiName | null => {
  const film = parse(title);
  if (!film.key) return null;
  const rows = hits.map((hit) => ({ ...hit, ...parse(hit.name) }));
  const now = rows.filter(
    (row) =>
      row.season === film.season &&
      row.mini === film.mini &&
      Number(row.date?.slice(0, 4)) === (year ?? film.made)
  );
  const same = now.filter(({ key }) => key === film.key);
  const [found, ...more] = same.length
    ? same
    : now.filter(({ name }) => onlySubtitle(name, film.name));
  if (more.length) return null;
  if (found) {
    const name_cn = found.name_cn?.trim() ?? '';
    return same.length ? { id: found.id, name_cn } : { name_cn };
  }

  const bases = new Set(
    rows
      .filter(
        ({ key, name_cn = '', season }) =>
          key === film.key &&
          name_cn &&
          // 別季的中文名看不出哪一段是季數，就借不了
          (season === undefined || SEASON_END.test(name_cn))
      )
      .map(({ name_cn = '' }) => name_cn.replace(SEASON_END, '').trim())
  );
  if (bases.size !== 1) return null;
  const [base] = Array.from(bases);
  return {
    name_cn: [
      base,
      film.season &&
        `第${CHINESE_NUMBERS[film.season - 1] ?? film.season}季`,
      film.mini && !base.includes('迷你') && '迷你动画',
    ]
      .filter(Boolean)
      .join(' '),
  };
};

const saved = new Map<string, { name: BangumiName | null; until: number }>();
const asking = new Map<string, Promise<BangumiName | null>>();

const ask = async (film: NamedFilm) => {
  const { SiteConfig } = await getConfig();
  const response = await fetchBangumiFromServer(
    '/v0/search/subjects?limit=10',
    {
      baseUrl: SiteConfig.BangumiApiBaseUrl,
      proxy: SiteConfig.BangumiProxy,
      body: { keyword: parse(film.title).name, filter: { type: [2] } },
    }
  );
  if (!response.ok) throw new Error(`Bangumi 搜尋失敗: ${response.status}`);
  const { data } = (await response.json()) as { data: BangumiHit[] };
  return pickBangumiName(film, data);
};

/** 整個網站加起來一次最多問三部，免得被 Bangumi 擋；其他的分三排等 */
const lanes = Array.from({ length: 3 }, (): Promise<unknown> =>
  Promise.resolve()
);
let turn = 0;
const inLine = <T>(run: () => Promise<T>) => {
  turn = (turn + 1) % lanes.length;
  const result = lanes[turn].then(run);
  lanes[turn] = result.catch(() => undefined);
  return result;
};

const lookUp = async (film: NamedFilm): Promise<BangumiName | null> => {
  const key = `${film.title}|${film.year ?? ''}`;
  const known = saved.get(key);
  if (known && known.until > Date.now()) return known.name;

  const pending =
    asking.get(key) ??
    inLine(() => ask(film)).finally(() => asking.delete(key));
  asking.set(key, pending);
  const name = await pending;
  // 中文名常常是開播後才有人補上，沒有的過幾天再問
  const days = name?.name_cn ? 30 : 3;
  saved.delete(key);
  saved.set(key, { name, until: Date.now() + days * DAY_MS });
  if (saved.size > MAX_SAVED) saved.delete(saved.keys().next().value);
  return name;
};

/** 照給的順序回；查不到或連不上的是 null。連不上的不記，下次再問 */
export const findBangumiNames = (films: NamedFilm[]) =>
  Promise.all(
    films.map((film) =>
      lookUp(film).catch((error) => {
        console.warn('查 Bangumi 中文名失敗:', film.title, error);
        return null;
      })
    )
  );
