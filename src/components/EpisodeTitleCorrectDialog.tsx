'use client';

import { RefreshCw, Search } from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  type EpisodeTitleCorrection,
  getEpisodeTitleCorrection,
  setEpisodeTitleCorrection,
} from '@/lib/episode-title-correction';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import { processImageUrl } from '@/lib/utils';

import { Wait } from '@/components/EpisodeCells';
import {
  Btn,
  Chip,
  Empty,
  Field,
  Kv,
  Li,
  List,
  Note,
  Opts,
  Pic,
  Sheet,
} from '@/components/ui';

interface TMDBShow {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  first_air_date?: string;
  media_type: 'movie' | 'tv';
}

interface TMDBSeason {
  season_number: number;
  episode_count: number;
}

interface EpisodeTitleCorrectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  videoTitle: string;
  totalEpisodes: number;
  /** 目前找到的集名，改完當場看得到有沒有對 */
  names?: (string | undefined)[];
}

type Mode = 'auto' | 'danmaku' | 'tmdb' | 'none';

const getJson = async (url: string) => {
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(
      /API Key/i.test(data.error || '')
        ? '這個網站還沒設定 TMDB，要請站長到後台填好才能用劇名找。'
        : '可能是網路斷了，或 TMDB 暫時沒回應。'
    );
  }
  return data;
};

const seasonsOf = async (showId: number): Promise<TMDBSeason[]> => {
  const data = await getJson(`/api/tmdb/seasons?tvId=${showId}`);
  // 特別篇（第 0 季）不列
  return ((data.seasons ?? []) as TMDBSeason[]).filter(
    (season) => season.season_number >= 1
  );
};

export default function EpisodeTitleCorrectDialog({
  isOpen,
  onClose,
  videoTitle,
  totalEpisodes,
  names,
}: EpisodeTitleCorrectDialogProps) {
  const [correction, setCorrection] = useState<EpisodeTitleCorrection>({});
  /** 選了「自己指定」但還沒選到劇 */
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [start, setStart] = useState('');
  const [busy, setBusy] = useState(false);
  const [shows, setShows] = useState<TMDBShow[] | null>(null);
  const [show, setShow] = useState<TMDBShow | null>(null);
  const [seasons, setSeasons] = useState<TMDBSeason[]>([]);
  /** 出錯時寫原因，並記住要重做的事 */
  const [failure, setFailure] = useState<{
    title: string;
    text: string;
    retry: () => void;
  } | null>(null);
  /** 連按兩次時只認最後一次 */
  const turn = useRef(0);

  const run = useCallback(async (title: string, work: () => Promise<() => void>) => {
    const mine = ++turn.current;
    setBusy(true);
    setFailure(null);
    try {
      const apply = await work();
      if (mine === turn.current) apply();
    } catch (error) {
      if (mine === turn.current) {
        setFailure({
          title,
          text: (error as Error).message,
          retry: () => run(title, work),
        });
      }
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const saved = getEpisodeTitleCorrection(videoTitle);
    turn.current += 1;
    setCorrection(saved);
    setPicking(false);
    setQuery(videoTitle);
    setStart(saved.startEpisode ? String(saved.startEpisode) : '');
    setBusy(false);
    setShows(null);
    setShow(null);
    setSeasons([]);
    setFailure(null);
    const { tmdbId } = saved;
    // 只存了編號，季別要再問一次才列得出來
    if (tmdbId) {
      run('讀不到這部劇有幾季', async () => {
        const list = await seasonsOf(tmdbId);
        return () => setSeasons(list);
      });
    }
  }, [isOpen, videoTitle, run]);

  const update = (patch: Partial<EpisodeTitleCorrection>) => {
    setEpisodeTitleCorrection(videoTitle, patch);
    setCorrection(getEpisodeTitleCorrection(videoTitle));
  };

  const search = (event?: FormEvent) => {
    event?.preventDefault();
    const text = query.trim();
    if (!text) return;
    run('找不了劇名', async () => {
      const data = await getJson(
        `/api/tmdb/search?query=${encodeURIComponent(text)}`
      );
      return () =>
        setShows(
          ((data.results ?? []) as TMDBShow[]).filter(
            (item) => item.media_type === 'tv'
          )
        );
    });
  };

  // 讀到有幾季才套用；讀不到就不動，不猜第 1 季
  const choose = (next: TMDBShow) =>
    run('讀不到這部劇有幾季', async () => {
      const list = await seasonsOf(next.id);
      return () => {
        setShow(next);
        setSeasons(list);
        setPicking(false);
        update({
          disabled: undefined,
          preferDanmaku: undefined,
          tmdbId: next.id,
          season: list[0]?.season_number ?? 1,
        });
      };
    });

  const clearShow = () => {
    turn.current += 1;
    setBusy(false);
    setFailure(null);
    setShow(null);
    setSeasons([]);
    setPicking(true);
    update({ tmdbId: undefined, season: undefined });
  };

  const { tmdbId } = correction;
  let mode: Mode = 'auto';
  if (correction.disabled) mode = 'none';
  else if (correction.preferDanmaku) mode = 'danmaku';
  else if (tmdbId || picking) mode = 'tmdb';

  const setMode = (next: Mode) => {
    if (next === 'tmdb') {
      setPicking(true);
      update({ disabled: undefined, preferDanmaku: undefined });
      return;
    }
    clearShow();
    setPicking(false);
    update({
      disabled: next === 'none' || undefined,
      preferDanmaku: next === 'danmaku' || undefined,
    });
  };

  const poster = (item: TMDBShow) => (
    <Pic
      kind='p'
      alt=''
      src={
        item.poster_path
          ? processImageUrl(getTMDBImageUrl(item.poster_path))
          : undefined
      }
    />
  );
  const preview = (names ?? [])
    .map((name, index) => ({ name: name?.trim(), no: index + 1 }))
    .filter(({ name }) => name)
    .slice(0, 3);

  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title='修正集名'
      sub='改了馬上生效，只對這部片有效'
    >
      <h3 className='ui-lt'>集名從哪裡來</h3>
      <Opts<Mode>
        label='集名從哪裡來'
        value={mode}
        onChange={setMode}
        options={[
          { value: 'auto', label: '自動', sub: '網站自己找集名' },
          {
            value: 'danmaku',
            label: '用彈幕的集名',
            sub: '自動找的對不上時試試',
          },
          {
            value: 'tmdb',
            label: '自己指定是哪部劇',
            sub: '從 TMDB 找出正確的那一季',
          },
          { value: 'none', label: '不要集名', sub: '只顯示第幾集' },
        ]}
      />

      <div className='ui-pa-add'>
        {mode === 'tmdb' && !tmdbId && (
          <form onSubmit={search} role='search'>
            <Field
              label='找劇名'
              icon={Search}
              value={query}
              enterKeyHint='search'
              autoComplete='off'
              onChange={(event) => setQuery(event.target.value)}
              right={
                <Btn
                  kind='q'
                  type='submit'
                  className='ui-pa-fb'
                  disabled={!query.trim() || busy}
                >
                  搜尋
                </Btn>
              }
            />
          </form>
        )}
        {mode === 'tmdb' && busy && <Wait>正在問 TMDB…</Wait>}
        {mode === 'tmdb' && failure && (
          <Note
            kind='bad'
            title={failure.title}
            acts={
              <Btn icon={RefreshCw} onClick={failure.retry}>
                再試一次
              </Btn>
            }
          >
            {failure.text}
          </Note>
        )}
        {mode === 'tmdb' && !tmdbId && !busy && !failure && shows && (
          <>
            {shows.length === 0 ? (
              <Empty icon={Search} title='找不到這部劇'>
                換個寫法找找看，例如拿掉「第二季」，或用原文劇名。
              </Empty>
            ) : (
              <List>
                {shows.map((item) => (
                  <Li
                    key={item.id}
                    thumb={poster(item)}
                    name={item.name || item.title}
                    sub={item.first_air_date?.slice(0, 4)}
                    right={<span className='ui-btn ui-sm'>用這部</span>}
                    onClick={() => choose(item)}
                  />
                ))}
              </List>
            )}
          </>
        )}
        {mode === 'tmdb' && !!tmdbId && (
          <>
            <List>
              <Li
                plain
                on
                thumb={show ? poster(show) : undefined}
                name={show ? show.name || show.title : '已經指定一部劇'}
                sub={[
                  show
                    ? show.first_air_date?.slice(0, 4)
                    : `TMDB 編號 ${tmdbId}`,
                  seasons.length
                    ? `共 ${seasons.length} 季`
                    : `第 ${correction.season ?? 1} 季`,
                ]
                  .filter(Boolean)
                  .join('　')}
                right={
                  <Btn kind='q' className='ui-pa-fb' onClick={clearShow}>
                    取消指定
                  </Btn>
                }
              />
            </List>
            {seasons.length > 1 && (
              <div className='ui-row' role='group' aria-label='第幾季'>
                {seasons.map((season) => (
                  <Chip
                    key={season.season_number}
                    on={season.season_number === correction.season}
                    onClick={() => update({ season: season.season_number })}
                  >
                    {[
                      `第 ${season.season_number} 季`,
                      `${season.episode_count} 集`,
                    ].join('　')}
                  </Chip>
                ))}
              </div>
            )}
          </>
        )}

        {(mode === 'auto' || (mode === 'tmdb' && !!tmdbId)) && (
          <Field
            label='這裡的第 1 集，是那一季的第幾集'
            type='number'
            inputMode='numeric'
            min={1}
            placeholder='1'
            value={start}
            hint={
              <>
                兩季連著編號時才要改，例如填 13。
                {totalEpisodes > 0 && `這部片共 ${totalEpisodes} 集。`}
              </>
            }
            onChange={(event) => {
              setStart(event.target.value);
              const value = parseInt(event.target.value, 10);
              update({ startEpisode: value > 1 ? value : undefined });
            }}
          />
        )}
      </div>

      {mode !== 'none' && (
        <div role='status' className='ui-pa-mo'>
          <h3 className='ui-lt'>現在的集名</h3>
          {preview.length > 0 ? (
            <Kv rows={preview.map(({ no, name }) => [`第 ${no} 集`, name])} />
          ) : (
            <p className='ui-dim'>目前沒有集名，只顯示第幾集。</p>
          )}
        </div>
      )}
    </Sheet>
  );
}
