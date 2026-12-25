import { getBangumiSubject } from '@/lib/bangumi.client';
import { type TmdbHit, likelyHits } from '@/lib/film';
import { appendSpecialSourceParam } from '@/lib/special-source.client';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import type { TitleFix } from '@/hooks/useTitleFix';

export type Site = 'douban' | 'bangumi' | 'cms' | 'tmdb' | 'own';

/** 要查的那部片。使用者換過正確的片時，這裡放的是換過的 */
export interface Subject {
  title: string;
  poster?: string;
  doubanId?: number;
  bangumiId?: number;
  tmdbId?: number;
  type?: 'movie' | 'tv';
  year?: string;
  seasonNumber?: number;
  cmsData?: {
    desc?: string;
    episodes?: string[];
    episodes_titles?: string[];
  };
  sourceId?: string;
  source?: string;
  /** 使用者自己填、沒有編號可以查的資料 */
  own?: TitleFix;
}

export interface DetailData {
  title: string;
  originalTitle?: string;
  year?: string;
  poster?: string;
  rating?: { value: number; count: number };
  intro?: string;
  genres?: string[];
  directors?: { name: string }[];
  actors?: { name: string }[];
  countries?: string[];
  languages?: string[];
  duration?: string;
  episodesCount?: number;
  releaseDate?: string;
  status?: string;
  tagline?: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  seriesTitle?: string;
}

export interface Loaded {
  site: Site;
  data: DetailData;
  doubanId?: number;
}

interface DoubanDetailResult {
  title?: string;
  original_title?: string;
  year?: string;
  pic?: { large?: string; normal?: string };
  rating?: { value: number; count: number };
  intro?: string;
  genres?: string[];
  directors?: { name: string }[];
  actors?: { name: string }[];
  countries?: string[];
  languages?: string[];
  durations?: string[];
  episodes_count?: number;
  pubdate?: string[];
  is_tv?: boolean;
}

/** 資料站有回應，只是沒有這部片 */
export const NOT_FOUND = '資料站沒有這部片';

export const getJson = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('資料站沒有回應');
  return response.json();
};

// 从多个 TMDB 搜索结果中挑选最匹配的一个
// 依据媒体类型（单集大概率是电影）与年份辅助打分，无有效线索时降级到第一个
const pickBestTmdbResult = (
  results: TmdbHit[],
  hints: { mediaTypeHint?: 'movie' | 'tv'; year?: string }
): TmdbHit => {
  const { mediaTypeHint, year } = hints;
  const targetYear = year ? parseInt(year, 10) : NaN;

  const getResultYear = (result: TmdbHit): number => {
    const date =
      result.media_type === 'movie'
        ? result.release_date
        : result.first_air_date;
    return date ? parseInt(date.substring(0, 4), 10) : NaN;
  };

  let best = results[0];
  let bestScore = -Infinity;

  results.forEach((result) => {
    let score = 0;

    // 媒体类型匹配（权重最高）
    if (mediaTypeHint && result.media_type === mediaTypeHint) {
      score += 10;
    }

    // 年份匹配：完全一致加分最高，相差 1 年次之
    const diff = Math.abs(getResultYear(result) - targetYear);
    if (diff === 0) score += 8;
    else if (diff === 1) score += 4;
    else if (diff <= 2) score += 1;

    // 严格大于才更新，保证同分时保留靠前（更相关）的结果
    if (score > bestScore) {
      bestScore = score;
      best = result;
    }
  });

  return best;
};

const CHINESE_NUMBERS = '一二三四五六七八九十';

/** 從片名拆出搜尋用的名字和第幾季 */
export const parseTmdbSearchInfo = ({ title, seasonNumber }: Subject) => {
  // 匹配各种季度格式: 第一季、第1季、第 1 季、第一部、Season 1、S1等
  const seasonPatterns = [
    /第\s*([一二三四五六七八九十\d]+)\s*[季部]/,
    /Season\s*(\d+)/i,
    /S(\d+)/i,
  ];
  for (const pattern of seasonPatterns) {
    const match = title.match(pattern);
    if (match) {
      return {
        searchTitle: title.replace(pattern, '').trim(),
        season:
          seasonNumber ||
          CHINESE_NUMBERS.indexOf(match[1]) + 1 ||
          parseInt(match[1]) ||
          undefined,
      };
    }
  }
  return { searchTitle: title, season: seasonNumber };
};

/** 第二季以後的片名，找得到那一季的來源 */
export const seasonTitle = (series: string, season: number) =>
  season > 1
    ? `${series} 第${CHINESE_NUMBERS[season - 1] ?? season}季`
    : series;

// 推断媒体类型：集数是更强的线索（单集大概率是电影，多集为剧集），
// 无集数信息时降级用调用方传入的 type
export const getMediaTypeHint = ({
  cmsData,
  type,
}: Subject): 'movie' | 'tv' | undefined => {
  const episodesCount = cmsData?.episodes?.length;
  if (episodesCount) return episodesCount === 1 ? 'movie' : 'tv';
  // 片單分不清是哪一種時會給空字串
  return type || undefined;
};

/** TMDB 的地區和語言只有英文名字，用代碼換成中文 */
const localName = (type: 'region' | 'language', code: string, name: string) => {
  try {
    const local = new Intl.DisplayNames('zh-TW', { type }).of(code);
    return local && local !== code ? local : name;
  } catch {
    return name;
  }
};

// 根据指定的搜索结果加载 TMDB 详情
const applyTmdbResult = async (
  result: Pick<TmdbHit, 'id' | 'media_type'>,
  subject: Subject,
  season?: number
): Promise<Loaded> => {
  const mediaType =
    (result.media_type as 'movie' | 'tv') || subject.type || 'movie';
  const detail = await getJson(
    `/api/tmdb/detail?id=${result.id}&type=${mediaType}`
  );
  const tv = mediaType === 'tv';

  // 如果有季度信息,尝试获取季度详情
  const seasonDetail =
    season && tv
      ? await getJson(
          `/api/tmdb/episodes?id=${result.id}&season=${season}`
        ).catch(() => null)
      : null;
  const posterPath = seasonDetail?.poster_path || detail.poster_path;
  const releaseDate: string | undefined = tv
    ? seasonDetail?.air_date || detail.first_air_date
    : detail.release_date;
  let title = detail.title;
  if (tv) {
    title = seasonDetail?.name
      ? `${detail.name} ${seasonDetail.name}`
      : detail.name;
  }
  return {
    site: 'tmdb',
    data: {
      title,
      originalTitle: tv ? detail.original_name : detail.original_title,
      year: releaseDate?.substring(0, 4),
      poster: posterPath ? getTMDBImageUrl(posterPath, 'w500') : subject.poster,
      rating: detail.vote_average
        ? { value: detail.vote_average, count: detail.vote_count }
        : undefined,
      intro: seasonDetail?.overview || detail.overview,
      genres: detail.genres?.map((item: { name: string }) => item.name),
      countries: detail.production_countries?.map(
        (item: { iso_3166_1: string; name: string }) =>
          localName('region', item.iso_3166_1, item.name)
      ),
      languages: detail.spoken_languages?.map(
        (item: { iso_639_1: string; name: string }) =>
          localName('language', item.iso_639_1, item.name)
      ),
      duration: detail.runtime ? `${detail.runtime}分钟` : undefined,
      episodesCount: tv
        ? seasonDetail?.episodes?.length || detail.number_of_episodes
        : undefined,
      releaseDate,
      status: detail.status,
      tagline: detail.tagline,
      tmdbId: result.id,
      mediaType,
      seasonNumber: season,
      seriesTitle: tv ? detail.name : undefined,
    },
  };
};

export const fetchTmdbData = async (subject: Subject): Promise<Loaded> => {
  const { searchTitle, season } = parseTmdbSearchInfo(subject);
  const { tmdbId, type, year } = subject;

  // 已带精确 TMDB id 且媒体类型明确时直接查详情，
  // 避免同名条目/重拍版经片名搜索误命中
  if (tmdbId && type) {
    return applyTmdbResult({ id: tmdbId, media_type: type }, subject, season);
  }

  const { results } = await getJson(
    `/api/tmdb/search?query=${encodeURIComponent(searchTitle)}`
  );
  const likely = likelyHits<TmdbHit>(results ?? [], searchTitle, year, season);
  if (!likely.length) throw new Error(NOT_FOUND);
  const best = pickBestTmdbResult(likely, {
    mediaTypeHint: getMediaTypeHint(subject),
    year,
  });
  return applyTmdbResult(best, subject, season);
};

const fetchDoubanDetail = async (
  doubanId: number,
  subject: Subject
): Promise<Loaded> => {
  const data: DoubanDetailResult = await getJson(
    `/api/douban/detail?id=${doubanId}`
  );
  return {
    site: 'douban',
    doubanId,
    data: {
      title: data.title || subject.title,
      originalTitle: data.original_title,
      year: data.year,
      poster: data.pic?.large || data.pic?.normal || subject.poster,
      rating: data.rating,
      intro: data.intro,
      genres: data.genres,
      directors: data.directors,
      actors: data.actors,
      countries: data.countries,
      languages: data.languages,
      duration: data.durations?.[0],
      episodesCount: data.episodes_count,
      mediaType:
        data.is_tv === undefined ? undefined : data.is_tv ? 'tv' : 'movie',
      // 每個地區各有一天，最早的那天算上映
      releaseDate: data.pubdate?.slice().sort()[0],
    },
  };
};

const fetchDoubanDataByTitle = async (
  subject: Subject
): Promise<Loaded | null> => {
  const { data } = await getJson(
    `/api/douban/search?q=${encodeURIComponent(subject.title)}`
  );
  const title = subject.title.trim().toLowerCase();
  const matched = (Array.isArray(data) ? data : []).find(
    (item: { id: string; title?: string }) =>
      item.title?.trim().toLowerCase() === title
  );
  return matched?.id ? fetchDoubanDetail(Number(matched.id), subject) : null;
};

const fetchCmsDetail = async (subject: Subject): Promise<Loaded | null> => {
  const { title, poster, cmsData, source, sourceId, year } = subject;
  if (!cmsData) return null;
  // 优先使用苹果CMS数据（短剧等）
  if (cmsData.desc) {
    return {
      site: 'cms',
      data: {
        title,
        intro: cmsData.desc,
        episodesCount: cmsData.episodes?.length,
        poster,
        year,
      },
    };
  }
  if (!sourceId || !source) return null;
  try {
    // cmsData 存在但 desc 为空，尝试通过 API 获取详情
    const data = await getJson(
      appendSpecialSourceParam(
        `/api/source-detail?id=${encodeURIComponent(
          sourceId
        )}&source=${encodeURIComponent(source)}&title=${encodeURIComponent(
          title
        )}`
      )
    );
    return {
      site: 'cms',
      data: {
        title: data.title || title,
        intro: data.desc || '',
        episodesCount: data.episodes?.length || cmsData.episodes?.length,
        poster: data.poster || poster,
        year: data.year || year,
      },
    };
  } catch {
    // 來源沒回應就往下找豆瓣、TMDB
    return null;
  }
};

/** 沒有來源簡介時，第一個問哪個資料站 */
export const firstSite = ({ bangumiId, doubanId }: Subject): Site => {
  if (bangumiId) return 'bangumi';
  return doubanId ? 'douban' : 'tmdb';
};

export const fetchDetail = async (subject: Subject): Promise<Loaded> => {
  const { own, bangumiId, doubanId } = subject;
  if (own) {
    return {
      site: 'own',
      data: {
        title: subject.title,
        poster: subject.poster,
        year: subject.year,
        intro: own.overview,
        rating: own.voteAverage
          ? { value: own.voteAverage, count: 0 }
          : undefined,
        releaseDate: own.releaseDate,
      },
    };
  }

  const cms = await fetchCmsDetail(subject);
  if (cms) return cms;

  if (bangumiId) {
    const data = await getBangumiSubject(bangumiId);
    return {
      site: 'bangumi',
      data: {
        title: data.name_cn || data.name,
        originalTitle: data.name,
        year: data.date?.substring(0, 4),
        poster: data.images?.large || subject.poster,
        rating: data.rating && {
          value: data.rating.score,
          count: data.rating.total,
        },
        intro: data.summary,
        // 標籤裡混著「2026年10月」這種日期，上映日已經另外寫了
        genres: data.tags
          ?.map((tag: { name: string }) => tag.name)
          .filter((name: string) => !/\d{4}/.test(name))
          .slice(0, 5),
        episodesCount: data.eps,
        releaseDate: data.date,
      },
    };
  }

  if (doubanId) return fetchDoubanDetail(doubanId, subject);

  try {
    return await fetchTmdbData(subject);
  } catch (tmdbError) {
    const found = await fetchDoubanDataByTitle(subject).catch(() => null);
    if (!found) throw tmdbError;
    return found;
  }
};
