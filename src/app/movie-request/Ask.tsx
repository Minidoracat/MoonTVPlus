'use client';

import { Play, SearchX, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { getInterfaceConverter } from '@/lib/opencc-client';
import { playHref } from '@/lib/play-link';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import type { MovieRequest, SearchResult } from '@/lib/types';
import { processImageUrl } from '@/lib/utils';

import {
  Btn,
  Empty,
  Opts,
  SearchBox,
  Sheet,
  Tabs,
  toast,
} from '@/components/ui';

import { type Found, describe, findOnSite, watchTarget } from './match';
import { KIND, Line, Row, since } from './parts';
import {
  type ApiError,
  getJson,
  isLoggedOut,
  LoadError,
  loginHref,
  RowSkel,
  useJson,
} from '../private-library/load';

interface Season {
  season_number: number;
  name: string;
  air_date?: string | null;
  episode_count?: number;
  poster_path?: string | null;
}

const poster = (path?: string | null) =>
  path ? processImageUrl(getTMDBImageUrl(path, 'w500')) : undefined;

/** 再按一次有沒有用：斷線或伺服器出錯才有 */
const canRetry = ({ status }: ApiError) => !status || status >= 500;

/** 後端回的原因換成看得懂的話 */
const explain = (error: ApiError) => {
  const { message, status } = error;
  const minutes = message.match(/请(\d+)分钟后/)?.[1];
  if (minutes) return `剛剛才求過，再等 ${minutes} 分鐘就可以求下一部`;
  if (message.includes('已上架')) return '這部已經加進來了，搜尋就找得到';
  if (message.includes('已经求过')) return '你已經求過這一部了';
  if (message.includes('已关闭')) return '站長暫時不收新的求片';
  if (status === 403) return '這個帳號不能求片，可以請站長打開';
  if (canRetry(error)) return '沒有送出去，請再按一次';
  return '沒有送出去，請換個片名找找看，還是不行就跟站長說';
};

const warn = (error: ApiError, text: string) =>
  isLoggedOut(error)
    ? toast('登入過期了，重新登入後再求一次', {
        bad: true,
        act: '重新登入',
        href: loginHref(),
      })
    : toast(text, { bad: true });

/** 例：60 分鐘、2 小時 */
const duration = (seconds: number) =>
  seconds >= 7200 && seconds % 3600 === 0
    ? `${seconds / 3600} 小時`
    : `${Math.ceil(seconds / 60)} 分鐘`;

/** 片庫找到的每一部，站上有沒有。同一個字只搜尋一次，不一部一部問 */
const useOnSite = (keyword: string, found: Found[]) => {
  const [convert, setConvert] = useState<(text: string) => string>();
  useEffect(() => {
    // 來源的片名多半是簡體；詞典載不到就直接比
    getInterfaceConverter('simplified').then((converter) =>
      setConvert(() => converter ?? ((text: string) => text))
    );
  }, []);
  const { data, error } = useJson<{ results: SearchResult[] }>(
    convert && found.length
      ? `/api/search?q=${encodeURIComponent(convert(keyword))}`
      : null
  );
  const here = useMemo(
    () =>
      new Map(
        found.map((item) => [
          item,
          convert && data && findOnSite(item, data.results, convert),
        ])
      ),
    [found, data, convert]
  );
  return { here, loading: found.length > 0 && !data && !error, error };
};

const NONE: Found[] = [];

/** 我要求片：找片庫、看站上有沒有、選哪一季、送出 */
export default function Ask({
  keyword,
  mine,
  cooldown,
  onChange,
  onSent,
}: {
  keyword: string;
  mine: MovieRequest[];
  cooldown: number;
  /** 求片的資料變了，但還留在這一頁 */
  onChange: () => void;
  onSent: (text: string) => void;
}) {
  const router = useRouter();
  const [text, setText] = useState(keyword);
  useEffect(() => setText(keyword), [keyword]);

  const library = useJson<{ results: Found[] }>(
    keyword ? `/api/tmdb/search?query=${encodeURIComponent(keyword)}` : null
  );
  const all = useJson<{ requests: MovieRequest[] }>(
    '/api/movie-requests?detail=false'
  );
  const found = useMemo(
    () => library.data?.results.slice(0, 20) ?? NONE,
    [library.data]
  );
  const site = useOnSite(keyword, found);

  const [busy, setBusy] = useState<number | 'title'>();
  const [kind, setKind] = useState<'movie' | 'tv'>('movie');
  const [picking, setPicking] = useState<{
    item: Found;
    seasons: Season[];
    season: number;
  }>();

  const isMine = (request: MovieRequest) =>
    mine.some(({ id }) => id === request.id);
  const requestsOf = (item: Found, season?: number) =>
    (all.data?.requests ?? []).filter(
      (request) =>
        request.tmdbId === item.id &&
        request.mediaType === item.media_type &&
        (season === undefined || request.season === season)
    );

  const send = async (
    key: number | 'title',
    body: Partial<MovieRequest>,
    done: () => void
  ) => {
    setBusy(key);
    try {
      await getJson('/api/movie-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setPicking(undefined);
      done();
    } catch (error) {
      warn(error as ApiError, explain(error as ApiError));
      onChange();
      all.retry();
    } finally {
      setBusy(undefined);
    }
  };

  const request = (item: Found, season?: Season) => {
    const { title, year } = describe(item);
    const joining = requestsOf(item, season?.season_number).some(
      ({ status }) => status === 'pending'
    );
    return send(
      item.id,
      {
        tmdbId: item.id,
        title: season ? `${title} ${season.name}` : title,
        year: season?.air_date?.slice(0, 4) || year || undefined,
        mediaType: item.media_type,
        season: season?.season_number,
        poster: poster(season?.poster_path || item.poster_path),
        overview: item.overview,
      },
      () => {
        if (!joining) {
          onSent('已經送出，加進來時會通知你');
          return;
        }
        toast('算你一份了，加進來時會通知你');
        onChange();
        all.retry();
      }
    );
  };

  /** 這一季不能再求的原因 */
  const taken = (item: Found, season: number) => {
    const [known] = requestsOf(item, season);
    if (known?.status === 'fulfilled') return '站上已經有了';
    return known && isMine(known) ? '你求過了' : '';
  };

  const pickSeason = async (item: Found) => {
    setBusy(item.id);
    try {
      const data = await getJson<{ seasons: Season[] }>(
        `/api/tmdb/seasons?tvId=${item.id}`
      );
      const seasons = data.seasons.filter(
        ({ season_number }) => season_number > 0
      );
      setBusy(undefined);
      if (seasons.length > 1) {
        const free = seasons.find(
          ({ season_number }) => !taken(item, season_number)
        );
        setPicking({ item, seasons, season: free?.season_number ?? 0 });
        return;
      }
      const reason = seasons[0] && taken(item, seasons[0].season_number);
      if (reason) toast(`只有這一季，${reason}`);
      else await request(item, seasons[0]);
    } catch (error) {
      setBusy(undefined);
      warn(
        error as ApiError,
        canRetry(error as ApiError)
          ? '沒有讀到這部有哪幾季，請再按一次'
          : '片庫查不到這部有哪幾季，現在沒辦法求，可以跟站長說'
      );
    }
  };

  const row = (item: Found) => {
    const { title, year } = describe(item);
    const known = requestsOf(item);
    const added = known.find(({ status }) => status === 'fulfilled');
    const waiting = known.filter(({ status }) => status === 'pending');
    const own = waiting.filter(isMine);
    const [other] = waiting.filter((request) => !isMine(request));
    const here = site.here.get(item);
    const tv = item.media_type === 'tv';

    let state = site.loading ? '正在看站上有沒有' : '還沒有人求';
    if (here || added) state = '站上已經有了';
    else if (own[0] && tv) {
      state = `你求過第 ${own.map(({ season }) => season).join('、')} 季`;
    } else if (own[0]) {
      const { createdAt, requestCount } = own[0];
      state = `你${since(createdAt)}求的，${
        requestCount > 1 ? `${requestCount} 個人在等` : '目前只有你在等'
      }`;
    } else if (other) {
      state = `${other.season ? `第 ${other.season} 季` : ''}已經有 ${
        other.requestCount
      } 個人在等`;
    }

    let watch = '';
    if (here) {
      watch = playHref({
        title: here.title,
        source: here.source,
        id: here.id,
        year: here.year,
        query: keyword,
      });
    } else if (added) watch = playHref(watchTarget(added));

    let label = '求這部';
    if (tv && (watch || own.length)) label = '求別季';
    else if (own.length) label = '求過了';
    else if (other) label = '我也想看';

    return (
      <Row
        key={`${item.media_type}-${item.id}`}
        name={title}
        poster={item.poster_path && getTMDBImageUrl(item.poster_path, 'w342')}
        acts={
          <span className='ui-fb-as'>
            {watch && (
              <Btn sm icon={Play} href={watch}>
                去看
              </Btn>
            )}
            {(tv || !watch) && (
              <Btn
                sm
                kind={watch ? 'q' : undefined}
                busy={busy === item.id}
                disabled={busy !== undefined || label === '求過了'}
                onClick={() => (tv ? pickSeason(item) : request(item))}
              >
                {label}
              </Btn>
            )}
          </span>
        }
      >
        <Line parts={[KIND[item.media_type], year]} />
        <Line parts={[state]} />
      </Row>
    );
  };

  const limit = cooldown > 0 && (
    <>
      每 <span className='ui-num'>{duration(cooldown)}</span>可以求一部。
    </>
  );
  const byTitle = (
    <>
      <Tabs
        seg
        label='電影還是劇集'
        value={kind}
        items={[
          { value: 'movie', label: '電影' },
          { value: 'tv', label: '劇集' },
        ]}
        onChange={setKind}
      />
      <Btn
        kind='p'
        icon={Send}
        busy={busy === 'title'}
        onClick={() =>
          send('title', { title: keyword, mediaType: kind }, () =>
            onSent('已經送給站長，加進來時會通知你')
          )
        }
      >
        求這個片名
      </Btn>
    </>
  );

  let body: ReactNode;
  // 片庫找不到、連不上時，畫面上的主要按鈕是「求這個片名」
  let titleOnly = false;
  if (!keyword) {
    body = <p className='ui-dim'>中文片名、原文片名都可以。{limit}</p>;
  } else if (library.error) {
    titleOnly = true;
    body = (
      <>
        <LoadError title='片庫現在連不上' onRetry={library.retry}>
          可以再試一次，或選一下是電影還是劇集，直接照你打的片名求。
        </LoadError>
        <div className='ui-acts ui-fb-by'>{byTitle}</div>
        <p className='ui-dim ui-fb-ct'>{limit}</p>
      </>
    );
  } else if (!library.data) {
    body = <RowSkel pic count={5} />;
  } else if (!found.length) {
    titleOnly = true;
    body = (
      <>
        <Empty
          icon={SearchX}
          title={`片庫裡沒有對到「${keyword}」`}
          acts={byTitle}
        >
          可能片子太新，或片名寫法不一樣。選一下是電影還是劇集，就能直接求，站長會照你打的字去找。
        </Empty>
        <p className='ui-dim ui-fb-ct'>
          也可以換個寫法再找，例如原文片名。{limit}
        </p>
      </>
    );
  } else {
    body = (
      <>
        <p className='ui-dim' role='status'>
          找到 <span className='ui-num'>{found.length}</span> 部。{limit}
        </p>
        {site.error && (
          <p className='ui-dim'>
            這次沒有查到站上有沒有，送出前可以先搜尋一下。
          </p>
        )}
        <div className='ui-fb-l ui-one'>{found.map(row)}</div>
        <p className='ui-dim'>不是這些？打完整片名、原文片名都可以再找一次。</p>
      </>
    );
  }

  const chosen = picking?.seasons.find(
    ({ season_number }) => season_number === picking.season
  );

  return (
    <div className='ui-stack ui-fb-w'>
      <div className={titleOnly ? 'ui-fb-sq' : undefined}>
        <SearchBox
          value={text}
          placeholder='輸入片名'
          autoFocus={!keyword}
          onChange={setText}
          onSubmit={(next) =>
            next === keyword
              ? library.retry()
              : router.replace(
                  `/movie-request?${new URLSearchParams({ q: next })}`
                )
          }
        />
      </div>
      {body}
      <Sheet
        open={!!picking}
        onClose={() => setPicking(undefined)}
        title='想看哪一季？'
        sub={picking && describe(picking.item).title}
        foot={
          <Btn
            kind='p'
            icon={Send}
            busy={busy !== undefined}
            disabled={!chosen}
            onClick={() => picking && request(picking.item, chosen)}
          >
            {picking && chosen
              ? `${
                  requestsOf(picking.item, chosen.season_number).length
                    ? '我也想看'
                    : '求'
                }第 ${chosen.season_number} 季`
              : '每一季都求過了'}
          </Btn>
        }
      >
        {picking && (
          <Opts
            label='季'
            value={String(picking.season)}
            onChange={(value) =>
              setPicking({ ...picking, season: Number(value) })
            }
            options={picking.seasons.map((season) => {
              const reason = taken(picking.item, season.season_number);
              const [waiting] = requestsOf(picking.item, season.season_number);
              return {
                value: String(season.season_number),
                label: (
                  <>
                    第 <span className='ui-num'>{season.season_number}</span> 季
                  </>
                ),
                sub: [
                  season.air_date && `${season.air_date.slice(0, 4)} 年`,
                  season.episode_count && `${season.episode_count} 集`,
                  reason || (waiting && `${waiting.requestCount} 個人在等`),
                ]
                  .filter(Boolean)
                  .join('　'),
                disabled: !!reason,
              };
            })}
          />
        )}
      </Sheet>
    </div>
  );
}
