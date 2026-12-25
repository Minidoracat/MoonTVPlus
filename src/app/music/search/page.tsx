'use client';

import { CloudOff, Play, RefreshCw, SearchX } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/music.css';

import { spaced } from '@/lib/film';
import { playMusicList } from '@/lib/music/actions';
import {
  addPage,
  canFindAll,
  getMusic,
  nextSource,
  sourceName,
} from '@/lib/music/browse';
import { mapSong, normalizeSource } from '@/lib/music/shared';
import type { MusicSource } from '@/lib/music/types';
import { useMusicData } from '@/lib/music/use-music-data';

import CoverCard, { CoverSkel } from '@/components/music/CoverCard';
import SongList, { SongSkel } from '@/components/music/SongList';
import SourcePicker from '@/components/music/SourcePicker';
import PageLayout from '@/components/PageLayout';
import ProxyImage from '@/components/ProxyImage';
import {
  Act,
  Avatar,
  Btn,
  Empty,
  Li,
  List,
  SearchBox,
  Sec,
  Tabs,
  toast,
} from '@/components/ui';

type Kind = 'song' | 'singer' | 'album';

/** 歌曲、歌手、專輯共用的欄位；歌曲另外交給 mapSong 整理 */
interface Found {
  id: string | number;
  songId?: string;
  name: string;
  picUrl?: string;
  source?: string;
  alias?: string[];
  albumSize?: number;
  artistName?: string;
  publishTime?: string | number;
}

const KINDS: { value: Kind; label: string; unit: string }[] = [
  { value: 'song', label: '歌曲', unit: '首' },
  { value: 'singer', label: '歌手', unit: '位歌手' },
  { value: 'album', label: '專輯', unit: '張專輯' },
];

const HOT_COUNT = 20;
const pickHot = (data: { list?: { keyword: string }[] }) => {
  const list = (data.list ?? []).slice(0, HOT_COUNT);
  // 來源讀不到時 API 回的是空清單，不要把它存起來
  if (!list.length) throw new Error('讀不到熱門搜尋');
  return list;
};

const searchHref = (source: MusicSource, kind: Kind, text: string) =>
  `/music/search?${new URLSearchParams({
    source,
    type: kind,
    ...(text && { q: text }),
  })}`;

const detailHref = (
  kind: 'singers' | 'albums',
  source: MusicSource,
  item: Found,
  more: Record<string, string> = {}
) => {
  const query = new URLSearchParams({ name: item.name, ...more });
  if (item.picUrl) query.set('pic', item.picUrl);
  const from = item.source ? normalizeSource(item.source) : source;
  return `/music/${kind}/${from}/${encodeURIComponent(item.id)}?${query}`;
};

interface Results {
  path: string;
  items: Found[];
  page: number;
  more: boolean;
  busy?: boolean;
  /** 來源連不上；和「真的沒有」分開 */
  error?: boolean;
}

/** 一頁一頁讀結果，換了關鍵字、找法、來源就從頭來 */
function useResults(source: MusicSource, kind: Kind, q: string) {
  const path = q
    ? `search?source=${source}&q=${encodeURIComponent(q)}&type=${kind}&limit=20`
    : '';
  const [state, setState] = useState<Results | null>(null);
  const turn = useRef(0);

  const load = useCallback(
    async (page: number) => {
      const mine = (turn.current += 1);
      if (!path) return;
      setState((old) => ({
        path,
        items: page > 1 && old ? old.items : [],
        page: page - 1,
        more: page > 1,
        busy: true,
      }));
      try {
        const data = await getMusic<{ list: Found[]; hasMore: boolean }>(
          `${path}&page=${page}`
        );
        if (turn.current !== mine) return;
        setState((old) => ({
          path,
          page,
          ...addPage(old?.items ?? [], data.list ?? [], data.hasMore),
        }));
      } catch {
        if (turn.current !== mine) return;
        setState((old) => old && { ...old, busy: false, error: true });
      }
    },
    [path]
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  return { results: state?.path === path ? state : null, load };
}

function HotWords({ source, kind }: { source: MusicSource; kind: Kind }) {
  const { data, error, busy, reload } = useMusicData(
    `discovery/hot-search?source=${source}`,
    pickHot,
    { cache: `music_hot_search_${source}` }
  );
  const refresh = async () => {
    if (!(await reload()) && data) toast('大家在搜暫時讀不到', { bad: true });
  };
  const count = data?.length ?? HOT_COUNT;
  return (
    <Sec
      title='大家在搜'
      extra={
        <Btn kind='q' icon={RefreshCw} busy={busy} onClick={() => void refresh()}>
          重新整理
        </Btn>
      }
    >
      {error ? (
        <p className='ui-dim' role='status'>
          {sourceName(source)}沒有給大家在搜什麼，直接輸入就能找。
        </p>
      ) : (
        <div
          className='ui-mu-hot'
          aria-busy={!data}
          style={
            {
              '--rm': Math.ceil(count / 2),
              '--rd': Math.ceil(count / 4),
            } as CSSProperties
          }
        >
          {data
            ? data.map(({ keyword }, index) => (
                <Act
                  key={`${keyword}-${index}`}
                  href={searchHref(source, kind, keyword)}
                >
                  <i className={index < 3 ? 'ui-num ui-mu-1' : 'ui-num'}>
                    {index + 1}
                  </i>
                  <span>{keyword}</span>
                </Act>
              ))
            : Array.from({ length: HOT_COUNT }, (_, index) => (
                <div key={index} className='ui-sk'>
                  <span className='ui-tx'>
                    <i />
                  </span>
                </div>
              ))}
        </div>
      )}
    </Sec>
  );
}

const Singers = ({ items, source }: { items: Found[]; source: MusicSource }) => (
  <List className='ui-mu-3'>
    {items.map((item, index) => (
      <Li
        key={`${item.id}-${index}`}
        thumb={
          item.picUrl ? (
            <span className='ui-av'>
              <ProxyImage
                originalSrc={item.picUrl}
                alt=''
                referrerPolicy='no-referrer'
              />
            </span>
          ) : (
            <Avatar name={item.name} />
          )
        }
        name={item.name}
        sub={
          <>
            {item.alias?.[0] && item.alias[0] + '　'}
            <span className='ui-num'>{item.albumSize || 0}</span> 張專輯
          </>
        }
        href={detailHref('singers', source, item)}
      />
    ))}
  </List>
);

const Albums = ({ items, source }: { items: Found[]; source: MusicSource }) => (
  <div className='ui-grid ui-mu-g'>
    {items.map((item, index) => {
      const by = item.artistName || '未知歌手';
      const day = new Date(item.publishTime || NaN);
      const known = !Number.isNaN(day.getTime());
      return (
        <CoverCard
          key={`${item.id}-${index}`}
          name={item.name}
          src={item.picUrl}
          by={by}
          note={known ? day.getFullYear() : undefined}
          href={detailHref('albums', source, item, {
            by,
            ...(known && { date: day.toLocaleDateString('zh-TW') }),
          })}
        />
      );
    })}
  </div>
);

export default function MusicSearchPage() {
  const router = useRouter();
  const query = useSearchParams();
  const q = query.get('q') || '';
  const kind =
    KINDS.find((item) => item.value === query.get('type'))?.value ?? 'song';
  const asked = normalizeSource(query.get('source'));
  // 只有兩個來源能找歌手和專輯，其他的換回第一個
  const source = kind === 'song' || canFindAll(asked) ? asked : 'wy';
  const [text, setText] = useState(q);
  const [picking, setPicking] = useState(false);
  const { results, load } = useResults(source, kind, q);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => setText(q), [q]);

  const waiting = !!results?.more && !results.busy && !results.error;
  const page = results?.page ?? 0;
  // 有捲動才接著讀：大螢幕一頁放得下時，不要沒人動就一直跟來源要
  useEffect(() => {
    if (!waiting) return;
    const moves = ['scroll', 'wheel', 'touchmove'];
    const more = () => {
      const top = end.current?.getBoundingClientRect().top ?? Infinity;
      if (top > window.innerHeight + 80) return;
      stop();
      void load(page + 1);
    };
    // 捲動的是 body，scroll 不會往上傳，要用 capture 才收得到
    const how = { capture: true, passive: true };
    const stop = () =>
      moves.forEach((name) => window.removeEventListener(name, more, how));
    moves.forEach((name) => window.addEventListener(name, more, how));
    return stop;
  }, [waiting, page, load]);

  // 打了字還沒按搜尋就換找法、換來源，也照新打的字找
  const open = (next: MusicSource, nextKind: Kind) =>
    router.push(searchHref(next, nextKind, text.trim() || q));
  const changeKind = (next: Kind) =>
    open(next === 'song' || canFindAll(source) ? source : 'wy', next);
  const changeSource = (next: MusicSource) => {
    if (kind !== 'song' && !canFindAll(next)) {
      toast(`${sourceName(next)}只能找歌曲，已經改成找歌曲`);
      open(next, 'song');
    } else {
      open(next, kind);
    }
  };

  const items = results?.items ?? [];
  const songs = kind === 'song' ? items.map(mapSong) : [];
  const other = nextSource(source, kind !== 'song');
  const label = sourceName(source);
  const { unit } = KINDS.find((item) => item.value === kind) ?? KINDS[0];

  let body;
  if (!q) {
    body = <HotWords source={source} kind={kind} />;
  } else if (items.length) {
    body = (
      <>
        <div className='ui-sec-h ui-mu-rh'>
          <h2 role='status'>
            {results?.more ? '先列出' : '找到'}{' '}
            <span className='ui-num'>{items.length}</span> {unit}
          </h2>
          {kind === 'song' && (
            <Btn
              icon={Play}
              className='ui-mu-pa'
              onClick={() => playMusicList(songs, `搜尋「${q}」`)}
            >
              播放全部
            </Btn>
          )}
        </div>
        {kind === 'song' ? (
          <SongList songs={songs} extra='album' />
        ) : kind === 'singer' ? (
          <Singers items={items} source={source} />
        ) : (
          <Albums items={items} source={source} />
        )}
        <div ref={end} className='ui-mu-end'>
          <p className='ui-dim' role='status'>
            {results?.error
              ? `${label}暫時連不上，後面的讀不到。`
              : results?.busy
                ? '正在載入…'
                : results?.more
                  ? '往下滑會繼續載入'
                  : '都列出來了'}
          </p>
          {results?.more && (
            <Btn
              icon={results.error ? RefreshCw : undefined}
              busy={results.busy}
              onClick={() => void load(page + 1)}
            >
              {results.error ? '再試一次' : '載入更多'}
            </Btn>
          )}
        </div>
      </>
    );
  } else if (results?.error) {
    body = (
      <Empty
        icon={CloudOff}
        title={`${label}暫時連不上`}
        acts={
          <>
            <Btn onClick={() => changeSource(other)}>
              換成{spaced(sourceName(other))}
            </Btn>
            <Btn onClick={() => setPicking(true)}>選別的來源</Btn>
            <Btn icon={RefreshCw} onClick={() => void load(1)}>
              再試一次
            </Btn>
          </>
        }
      >
        這個來源現在沒有回應，不是沒有「{q}」。換一個試試。
      </Empty>
    );
  } else if (results && !results.busy) {
    const swap = kind === 'song' ? KINDS[1] : KINDS[0];
    body = (
      <Empty
        icon={SearchX}
        title={`${label}沒有「${q}」`}
        acts={
          <>
            <Btn onClick={() => setPicking(true)}>換來源</Btn>
            <Btn onClick={() => changeKind(swap.value)}>改找{swap.label}</Btn>
          </>
        }
      >
        少打幾個字、換一個來源，或改找{swap.label}。
      </Empty>
    );
  } else {
    body = (
      <div className='ui-mu-gap'>
        {kind === 'album' ? <CoverSkel /> : <SongSkel />}
      </div>
    );
  }

  return (
    <PageLayout
      className='ui-mu'
      title='搜尋音樂'
      back='/music'
      find={null}
    >
      <div className='ui-mu-f'>
        <SearchBox
          value={text}
          onChange={setText}
          onSubmit={(next) => router.push(searchHref(source, kind, next))}
          placeholder='輸入歌名、歌手或專輯'
          autoFocus={!q}
        />
        <Tabs
          seg
          label='找什麼'
          value={kind}
          items={KINDS}
          onChange={changeKind}
        />
        <SourcePicker
          source={source}
          open={picking}
          setOpen={setPicking}
          onChange={changeSource}
        />
      </div>
      {body}
    </PageLayout>
  );
}
