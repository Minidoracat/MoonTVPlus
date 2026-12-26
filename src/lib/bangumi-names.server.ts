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

/** 日文片名拆成本名、第幾季、是不是迷你動畫。AniList 會在片尾加 (2005) 這種年份 */
const parse = (title: string) => {
  let season: number | undefined;
  let mini = false;
  const name = title
    .normalize('NFKC')
    .replace(/\s*\(\d{4}\)\s*$/, '')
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
  return { name, key: titleKey(name), season, mini };
};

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
 * 搜到的裡面哪一部是它。寧可留著日文也不要配錯：編號會拿去開介紹、認收藏，
 * 所以要同一年、名字對得上，而且只有一部。
 * 只有別季或本篇對得上時，借它的中文名再補上第幾季，不給編號。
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
      (!year || Number(row.date?.slice(0, 4)) === year)
  );
  const same = now.filter(({ key }) => key === film.key);
  const [found, ...more] = same.length
    ? same
    : now.filter(({ name }) => onlySubtitle(name, film.name));
  if (found) {
    return more.length
      ? null
      : { id: found.id, name_cn: found.name_cn?.trim() ?? '' };
  }

  const bases = new Set(
    rows
      .filter(({ key, name_cn }) => key === film.key && name_cn)
      .map(({ name_cn = '' }) => name_cn.replace(/\s*第.季\s*$/, '').trim())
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

const lookUp = async (film: NamedFilm): Promise<BangumiName | null> => {
  const key = `${film.title}|${film.year ?? ''}`;
  const known = saved.get(key);
  if (known && known.until > Date.now()) return known.name;

  const pending =
    asking.get(key) ?? ask(film).finally(() => asking.delete(key));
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
export const findBangumiNames = async (films: NamedFilm[]) => {
  const names: (BangumiName | null)[] = films.map(() => null);
  let next = 0;
  const worker = async () => {
    while (next < films.length) {
      const at = next;
      next += 1;
      try {
        names[at] = await lookUp(films[at]);
      } catch (error) {
        console.warn('查 Bangumi 中文名失敗:', films[at].title, error);
      }
    }
  };
  // 一次最多問三個，免得被 Bangumi 擋
  await Promise.all([worker(), worker(), worker()]);
  return names;
};
