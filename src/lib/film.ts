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
export const spaced = (name: string) => (/^\w/.test(name) ? ` ${name} ` : name);

export const isInfoSource = (source?: string) =>
  !!source && source in INFO_SOURCES;

/** 把那種收藏換回打開詳情要用的編號；一般來源原樣留著 */
export const savedFilm = (
  key: string,
  saved: { title: string; year: string; total_episodes: number }
): Film => {
  const { source, id } = splitKey(key);
  const film = {
    title: saved.title,
    year: saved.year,
    type: saved.total_episodes === 1 ? 'movie' : 'tv',
  };
  if (!isInfoSource(source)) return { ...film, source, id };
  if (source === 'tmdb') return { ...film, tmdbId: Number(id) };
  return { ...film, doubanId: Number(id), isBangumi: source === 'bangumi' };
};

/** 紀錄和收藏的 key 是「來源+代號」，代號裡可能也有加號 */
export const splitKey = (key: string): FilmRef => {
  const at = key.indexOf('+');
  return { source: key.slice(0, at), id: key.slice(at + 1) };
};

/** 這部片在收藏、更正資料裡用的代號；什麼編號都沒有就是 null */
export const filmRef = (film: Film): FilmRef | null => {
  const { source, id, doubanId, tmdbId, isBangumi } = film;
  if (source && id) return { source, id };
  if (doubanId) {
    return { source: isBangumi ? 'bangumi' : 'douban', id: String(doubanId) };
  }
  return tmdbId ? { source: 'tmdb', id: String(tmdbId) } : null;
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
const yearOf = (year = '') => Number(year.match(/\d{4}/)?.[0]) || 0;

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
  const titles = film.titles.filter(Boolean).map(plain);
  const year = yearOf(film.year);
  return hits.find((hit) => {
    if (film.type && hit.media_type !== film.type) return false;
    const names = [hit.title, hit.name, hit.original_title, hit.original_name];
    if (!names.some((name) => name && titles.includes(plain(name)))) {
      return false;
    }
    const first = yearOf(hit.release_date || hit.first_air_date);
    if (!year || !first) return true;
    // 第二季以後的年份是那一季的，會比整部劇第一次播的晚
    return (film.season ?? 1) > 1 ? first <= year : Math.abs(year - first) <= 1;
  });
};

/**
 * 從紀錄或收藏裡找這部片。
 * 有來源的只認同一個來源，使用者挑了別的來源就是想換；沒有來源的照片名找，
 * 年份差超過一年是翻拍。
 */
export const findSaved = <
  T extends { key: string; title: string; year: string; search_title?: string }
>(
  saved: T[] | null,
  film: Film
): T | undefined => {
  const ref = filmRef(film);
  const key = ref && `${ref.source}+${ref.id}`;
  const same = saved?.find((item) => item.key === key);
  if (same || (film.source && !isInfoSource(film.source))) return same;
  const title = plain(film.title);
  const year = yearOf(film.year);
  return saved?.find((item) => {
    if (plain(item.title) !== title && plain(item.search_title) !== title) {
      return false;
    }
    const other = yearOf(item.year);
    return !year || !other || Math.abs(year - other) <= 1;
  });
};
