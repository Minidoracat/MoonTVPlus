import { mangaTitleKey } from '@/lib/manga-title-key';
import type { PlayTarget } from '@/lib/play-link';
import type { MovieRequest, SearchResult } from '@/lib/types';

/** 片庫（TMDB）找到的一部片 */
export interface Found {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string;
  overview?: string;
  media_type: 'movie' | 'tv';
}

/** 電影和劇集的欄位名字不一樣，統一成片名和年份 */
export const describe = (item: Found) => ({
  title: item.title || item.name || '',
  year: (item.release_date || item.first_air_date || '').slice(0, 4),
});

/**
 * 站上有沒有這部片：片名一樣（不管繁簡、空白、標點），年份差一年以內。
 * 有的來源會把年份接在片名後面（沙丘2021）。來源沒寫年份就只看片名；
 * 劇集的「第二季」年份比較晚，不早於第一季就算。
 */
export const findOnSite = (
  item: Found,
  results: SearchResult[],
  toSimplified: (text: string) => string
) => {
  const { title, year } = describe(item);
  const key = mangaTitleKey(title, toSimplified);
  if (!key) return undefined;
  const rows = results.map((result) => ({
    result,
    name: mangaTitleKey(result.title, toSimplified),
    /** 任何一邊沒有年份就是 NaN，下面的比較都不成立 */
    gap: /^\d{4}$/.test(year) ? parseInt(result.year, 10) - Number(year) : NaN,
  }));
  return (
    rows.find(
      ({ name, gap }) =>
        (name === key || name === key + year) && !(Math.abs(gap) > 1)
    ) ??
    rows.find(
      ({ name, gap }) =>
        item.media_type === 'tv' &&
        name.startsWith(key) &&
        /^第.{1,3}季$/.test(name.slice(key.length)) &&
        !(gap < 0)
    )
  )?.result;
};

const SEASON = /\s*第\s*(\d+)\s*季$/;

/** 清單上片名和季分開寫；季有自己名字的（例：鍛刀村篇）片名就留著 */
export const requestName = (request: MovieRequest) =>
  request.season ? request.title.replace(SEASON, '') : request.title;

/**
 * 已加入的求片要去哪裡看。後台沒有記來源時照片名找，寫法要跟來源一樣：
 * 第一季通常不寫，第二季以後寫中文數字，年份也不是第一季的年份。
 */
export const watchTarget = (request: MovieRequest): PlayTarget => {
  const { fulfilledSource, fulfilledId, title, year, mediaType } = request;
  if (fulfilledSource && fulfilledId) {
    return {
      source: fulfilledSource,
      id: fulfilledId,
      title,
      year,
      type: mediaType,
    };
  }
  const season = Number(title.match(SEASON)?.[1] ?? 1);
  const name = title.replace(SEASON, '');
  return {
    title:
      season > 1
        ? `${name} 第${'一二三四五六七八九十'[season - 1] ?? season}季`
        : name,
    year: season > 1 ? undefined : year,
    type: mediaType,
    prefer: true,
  };
};
