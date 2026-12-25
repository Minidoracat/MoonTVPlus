import { parseSeasonFromTitle } from './season-parser';

/** 一部片。還沒有來源時只有資料站的編號，甚至只有片名 */
export interface Film {
  title: string;
  source?: string;
  id?: string;
  year?: string;
  type?: string;
  doubanId?: number;
  tmdbId?: number;
  isBangumi?: boolean;
  /** 片單指定的那一季；沒給就看片名有沒有寫 */
  season?: number;
}

interface FilmRef {
  source: string;
  id: string;
}

/** 收藏時還沒有來源的片：來源寫資料站、代號寫那邊的編號，播放要照片名去找 */
export const INFO_SOURCES: Record<string, string> = {
  douban: '豆瓣',
  tmdb: 'TMDB',
  bangumi: 'Bangumi',
};

/** 英文站名放進中文句子，前後要空一格 */
export const spaced = (name: string) =>
  `${/^\w/.test(name) ? ' ' : ''}${name}${/\w$/.test(name) ? ' ' : ''}`;

export const isInfoSource = (source?: string) =>
  !!source && source in INFO_SOURCES;

/** 資料站的代號拆回編號；一般來源是 null */
const infoIds = ({ source, id }: FilmRef): Partial<Film> | null => {
  if (source === 'tmdb') {
    const [type, no, season] = id.split('-');
    return {
      type,
      tmdbId: Number(no),
      season: season ? Number(season) : undefined,
    };
  }
  return isInfoSource(source)
    ? { doubanId: Number(id), isBangumi: source === 'bangumi' }
    : null;
};

/** 把那種收藏換回打開詳情要用的編號；一般來源原樣留著 */
export const savedFilm = (
  key: string,
  saved: { title: string; year: string; total_episodes: number }
): Film => {
  const ref = splitKey(key);
  return {
    title: saved.title,
    year: saved.year,
    type: saved.total_episodes === 1 ? 'movie' : 'tv',
    ...(infoIds(ref) ?? ref),
  };
};

/** 紀錄和收藏的 key 是「來源+代號」，代號裡可能也有加號 */
export const splitKey = (key: string): FilmRef => {
  const [source, ...id] = key.split('+');
  return { source, id: id.join('+') };
};

/** 這部片在收藏、更正資料裡用的代號；什麼編號都沒有就是 null */
export const filmRef = (film: Film): FilmRef | null => {
  const { source, id, doubanId, tmdbId, isBangumi, type } = film;
  if (source && id) return { source, id };
  if (doubanId) {
    return { source: isBangumi ? 'bangumi' : 'douban', id: String(doubanId) };
  }
  // TMDB 的電影和劇集各編各的號碼，每一季又共用一個，不寫清楚會認成別部
  if (!tmdbId || (type !== 'movie' && type !== 'tv')) return null;
  const season = type === 'tv' ? nameParts(film).season : undefined;
  return {
    source: 'tmdb',
    id: [type, tmdbId, season].filter((part) => part !== undefined).join('-'),
  };
};

/** 「12 月 28 日」，不是今年的才寫年份。資料站的日期後面可能還跟著地區 */
export const dayText = (date = '', withYear = false) => {
  const day = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!day) return date;
  const text = `${Number(day[2])} 月 ${Number(day[3])} 日`;
  return !withYear && Number(day[1]) === new Date().getFullYear()
    ? text
    : `${day[1]} 年 ${text}`;
};

/** 離上映還有幾天，照這台裝置的日期算；今天是 0，過了是負的 */
export const daysUntil = (date = '') => {
  const day = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!day) return null;
  const release = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
  // 換日光節約時間那天不是剛好 24 小時，用四捨五入
  return Math.round(
    (release.getTime() - new Date().setHours(0, 0, 0, 0)) / 864e5
  );
};

const plain = (title = '') => title.replace(/\s+/g, '').toLowerCase();
/** 只看字：各個網站的空格和標點寫法不一樣，TMDB 是「你的名字。」 */
export const letters = (title = '') =>
  plain(title).replace(/\p{P}/gu, '') || plain(title);
const yearOf = (year?: string | null) => Number(year?.match(/\d{4}/)?.[0]) || 0;
/** 同名但年份差超過一年是另一部（翻拍）；有一邊不知道就不下結論 */
export const isRemake = (one?: string | null, other?: string | null) => {
  const years = [yearOf(one), yearOf(other)];
  return !years.includes(0) && Math.abs(years[0] - years[1]) > 1;
};

const SEASON =
  /\[?(?:第[一二三四五六七八九十\d]+[季部]|\bs(?:eason\s+)?\d{1,2}\b)\]?/i;
/** 電影也會分國語、粵語、畫質好幾個檔；比這個多的是劇集 */
const MOVIE_FILES = 6;
/** 各個來源加在片名後面的配音、字幕、畫質。劇場版、真人版是別部，不能拿掉 */
const VERSION =
  /[\s([（【]*(?:[国國粤粵英日韩韓][语語]|普通[话話]|[双雙][语語]|原[声聲]|中[英文]|中字|字幕|配音|[高超]清|[蓝藍]光|[卫衛][视視]版|完整版|未[删刪][减減]|\b(?:hd|bd|dvd|tc|ts|4k|1080p|720p))+版?[\s)\]）】]*$/i;

/** 片名拆成各個來源都一樣的那段、第幾季和年份 */
const nameParts = ({ title, year, season }: Film) => {
  const made =
    yearOf(year) || yearOf(title.match(/[([（【]\d{4}[)\]）】]/)?.[0]);
  let name = title.replace(
    /第\s*([一二三四五六七八九十\d]+)\s*([季部])/,
    '第$1$2'
  );
  const written = parseSeasonFromTitle(name).seasonNumber;
  if (written !== null) name = name.replace(SEASON, ' ');
  // 只拿掉這部片自己的年份，《銀翼殺手 2049》那種是片名
  if (made) name = name.replace(String(made), ' ');
  name = name.replace(/[([（【]\s*[)\]）】]/g, ' ');
  while (VERSION.test(name)) name = name.replace(VERSION, '');
  return {
    name: letters(name) || plain(title),
    season: season ?? written ?? undefined,
    year: made,
  };
};

export interface TmdbHit {
  id: number;
  media_type: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
}

const namesOf = (hit: TmdbHit) =>
  [hit.title, hit.name, hit.original_title, hit.original_name].filter(Boolean);
const lettersOf = (hit: TmdbHit) => namesOf(hit).map(letters);
const firstYear = (hit: TmdbHit) =>
  yearOf(hit.release_date || hit.first_air_date);
/** 第二季以後的年份是那一季的，會比整部劇第一次播的晚；電影沒有季 */
const yearFits = (hit: TmdbHit, made: number, season = 1) => {
  const first = firstYear(hit);
  return season > 1 && hit.media_type !== 'movie'
    ? first > 0 && first <= made
    : Math.abs(first - made) <= 1;
};

/**
 * 只知道片名時，TMDB 找到的哪幾部有可能是它：片名一樣的優先。
 * 都不一樣的話，要嘛名字是它的一段（多寫了哪一季、哪一版），要嘛年份差不多；
 * 搜「你的名字」找到的《你的名字我的姓氏》不是它，寧可說沒有這部片。
 */
export const likelyHits = <T extends TmdbHit>(
  hits: T[],
  title: string,
  year?: string,
  season?: number
): T[] => {
  const wanted = letters(title);
  const same = hits.filter((hit) => lettersOf(hit).includes(wanted));
  if (same.length) return same;
  const made = yearOf(year);
  return hits.filter(
    (hit) =>
      !made ||
      yearFits(hit, made, season) ||
      lettersOf(hit).some((name) => wanted.includes(name))
  );
};

/**
 * 別的資料站的片在 TMDB 上是哪一部，用來補集數、劇照和預告。
 * 寧可找不到也不要配錯：片名要一樣、類型不衝突、年份最多差一年。
 */
export const matchTmdb = <T extends TmdbHit>(
  hits: T[],
  film: {
    titles: (string | undefined)[];
    type?: string;
    year?: string;
    season?: number;
  }
): T | undefined => {
  const titles = film.titles.filter(Boolean);
  const spelled = titles.map(letters);
  const year = yearOf(film.year);
  const fits = hits.filter((hit) => {
    if (film.type && hit.media_type !== film.type) return false;
    if (!lettersOf(hit).some((name) => spelled.includes(name))) return false;
    return !year || !firstYear(hit) || yearFits(hit, year, film.season);
  });
  // 標點也一樣的優先：《It》和《I.T.》是兩部
  const exact = titles.map(plain);
  return (
    fits.find((hit) =>
      namesOf(hit).some((name) => exact.includes(plain(name)))
    ) ?? fits[0]
  );
};

/**
 * 從紀錄或收藏裡找這部片。刪除、取消收藏、接著看都照這裡找到的那一筆，
 * 寧可找不到也不要認錯。
 * 有來源的只認同一個來源，使用者挑了別的來源就是想換；沒有來源的照片名找，
 * 年份差超過一年是翻拍，季數、類型或編號對不上的是別部。
 * 搜尋時打的字不能當證據：搜「甲」去看「甲外傳」，記下來的也是「甲」。
 */
export const findSaved = <
  T extends { key: string; title: string; year: string; total_episodes: number }
>(
  saved: T[] | null,
  film: Film
): T | undefined => {
  const ref = filmRef(film);
  const key = ref && `${ref.source}+${ref.id}`;
  const same = saved?.find((item) => item.key === key);
  if (same || (film.source && !isInfoSource(film.source))) return same;
  const title = plain(film.title);
  const wanted = nameParts(film);
  const found = saved?.filter((item) => {
    // 收藏頁每一部都要找一次，先看第一個字，不用每筆都拆
    if (item.title.trim()[0]?.toLowerCase() !== title[0]) return false;
    const ids = infoIds(splitKey(item.key));
    const other = nameParts({ ...item, season: ids?.season });
    if (other.name !== wanted.name) return false;
    if ((other.season ?? 1) !== (wanted.season ?? 1)) return false;
    if (other.year && wanted.year && Math.abs(other.year - wanted.year) > 1) {
      return false;
    }
    const differs = (mine?: string | number, theirs?: string | number) =>
      !!mine && !!theirs && mine !== theirs;
    const type =
      ids?.type ?? (item.total_episodes > MOVIE_FILES ? 'tv' : undefined);
    return !(
      differs(film.type, type) ||
      differs(film.tmdbId, ids?.tmdbId) ||
      (!film.isBangumi === !ids?.isBangumi &&
        differs(film.doubanId, ids?.doubanId))
    );
  });
  return found?.find((item) => plain(item.title) === title) ?? found?.[0];
};
