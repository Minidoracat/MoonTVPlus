import { useCallback, useEffect, useMemo, useState } from 'react';

import { getTMDBImageUrl } from '@/lib/tmdb-image-base';

import { getJson } from './load';
import type { Season } from './season';

export interface Episode {
  id: number;
  name: string;
  episode_number: number;
  still_path: string | null;
  overview: string;
  air_date: string | null;
}

export interface Crew {
  name: string;
  role?: string;
  photo?: string;
}

interface Got<T> {
  url: string;
  data?: T;
  failed?: boolean;
}

/** 抓一個網址的 JSON。data 是 undefined 而且沒有 failed 就是還在抓；url 是 null 就不抓 */
export const useJson = <T>(url: string | null) => {
  const [got, setGot] = useState<Got<T> | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!url) return undefined;
    let stopped = false;
    setGot(null);
    getJson(url).then(
      (data) => !stopped && setGot({ url, data }),
      () => !stopped && setGot({ url, failed: true })
    );
    return () => {
      stopped = true;
    };
  }, [url, round]);
  const retry = useCallback(() => setRound((count) => count + 1), []);
  // 換了網址的那一刻，手上還是上一個網址的東西
  const now = got?.url === url ? got : null;
  return { data: now?.data, failed: !!now?.failed, retry };
};

export interface SeasonsState {
  /** null 是還在抓 */
  seasons: Season[] | null;
  /** 現在看的是第幾季，特別篇是 0 */
  selected?: number;
  pick: (season: number) => void;
  /** null 是還在抓 */
  episodes: Episode[] | null;
  failed: boolean;
  retry: () => void;
}

/** 一部劇的每一季，和選到那一季的集數。home 是這部片本來是第幾季 */
export const useSeasons = (tvId?: number, home?: number): SeasonsState => {
  const list = useJson<{ seasons?: Season[] }>(
    tvId ? `/api/tmdb/seasons?tvId=${tvId}` : null
  );
  const [picked, setPicked] = useState<number | null>(null);
  // 特別篇是第 0 季，排到最後
  const seasons = useMemo(
    () =>
      list.data?.seasons
        ?.slice()
        .sort((a, b) => (a.season_number || 999) - (b.season_number || 999)) ??
      null,
    [list.data]
  );
  const has = (season: number) =>
    seasons?.some((item) => item.season_number === season);
  let selected = seasons?.[0]?.season_number;
  if (has(home || 1)) selected = home || 1;
  if (picked !== null && has(picked)) selected = picked;

  const detail = useJson<{ episodes?: Episode[] }>(
    tvId && selected !== undefined
      ? `/api/tmdb/episodes?id=${tvId}&season=${selected}`
      : null
  );
  return {
    seasons,
    selected,
    pick: setPicked,
    episodes: detail.data ? detail.data.episodes ?? [] : null,
    failed: list.failed || detail.failed,
    retry: list.failed ? list.retry : detail.retry,
  };
};

interface CreditPerson {
  name: string;
  character?: string;
  job?: string;
  profile_path?: string | null;
}

const person = ({ name, profile_path }: CreditPerson, role?: string): Crew => ({
  name,
  role,
  photo: profile_path ? getTMDBImageUrl(profile_path, 'w185') : undefined,
});
const byName = <T extends { name: string }>(people: T[]) =>
  Array.from(new Map(people.map((item) => [item.name, item])).values());

/** 演員、導演、編劇。資料站自己有名單就用它的，照片和角色從 TMDB 補 */
export const useCrew = (
  tmdb: { id: number; type: 'movie' | 'tv' } | null,
  own?: { actors?: { name: string }[]; directors?: { name: string }[] }
) => {
  const { data, failed } = useJson<{
    cast?: CreditPerson[];
    crew?: CreditPerson[];
  }>(tmdb ? `/api/tmdb/credits?id=${tmdb.id}&type=${tmdb.type}` : null);

  return useMemo(() => {
    const cast = data?.cast ?? [];
    const crew = data?.crew ?? [];
    const known = new Map(
      [...crew, ...cast].map((item) => [item.name, item] as const)
    );
    const actors: CreditPerson[] = own?.actors?.length ? own.actors : cast;
    const directors: CreditPerson[] = own?.directors?.length
      ? own.directors
      : crew.filter(({ job }) => job === 'Director');
    const writers = crew.filter(({ job }) =>
      ['Writer', 'Screenplay'].includes(job ?? '')
    );
    const full = (item: CreditPerson) => ({ ...known.get(item.name), ...item });
    return {
      waiting: !!tmdb && !data && !failed && !own?.actors?.length,
      actors: byName(actors)
        .slice(0, 15)
        .map(full)
        .map((item) => person(item, playing(item.character))),
      directors: byName(directors)
        .slice(0, 5)
        .map(full)
        .map((item) => person(item, '導演')),
      writers: byName(writers)
        .slice(0, 3)
        .map((item) => person(item, '編劇')),
    };
  }, [tmdb, data, failed, own]);
};

/** TMDB 的角色名：「Red (voice)」是配音，「(uncredited)」是片尾沒列名 */
const playing = (character?: string) => {
  if (!character) return '演員';
  // 華語片常寫成「Wang Xiang (王响)」，只留中文名
  const name =
    character.match(/\(([一-鿿·\s]+)\)/)?.[1] ??
    character.replace(/\s*\((voice|uncredited)\)/g, '');
  return `${character.includes('(voice)') ? '配音' : '飾'} ${name}`;
};

interface TmdbImage {
  file_path: string;
  imageType?: 'backdrop' | 'poster';
}

/** 網址只有檔名，大小用的時候再決定 */
export interface Stills {
  backdrops: string[];
  posters: string[];
}

/** 這部片全部的劇照和海報 */
export const useStills = (
  tmdb: { id: number; type: 'movie' | 'tv' } | null,
  seasons: Season[] | null
): Stills => {
  const { data } = useJson<{ list?: TmdbImage[] }>(
    tmdb ? `/api/tmdb/images?id=${tmdb.id}&type=${tmdb.type}` : null
  );
  return useMemo(() => {
    const paths = (type: string) =>
      data?.list
        ?.filter((image) => image.imageType === type)
        .map((image) => image.file_path) ?? [];
    // 每一季自己的海報排在整部片的後面
    const ofSeasons = seasons?.flatMap((item) => item.poster_path || []) ?? [];
    return {
      backdrops: paths('backdrop'),
      posters: Array.from(new Set([...paths('poster'), ...ofSeasons])),
    };
  }, [data, seasons]);
};

/** 某一集自己的劇照；TMDB 沒有的話至少有那一集的封面 */
export const useEpisodeStills = (
  tvId: number,
  season: number,
  episode?: Episode
) => {
  const { data, failed, retry } = useJson<{ list?: TmdbImage[] }>(
    episode
      ? `/api/tmdb/episode-images?id=${tvId}&season=${season}&episode=${episode.episode_number}`
      : null
  );
  let paths = data ? data.list?.map((image) => image.file_path) ?? [] : null;
  if (paths && !paths.length && episode?.still_path) {
    paths = [episode.still_path];
  }
  return { paths, failed, retry };
};
