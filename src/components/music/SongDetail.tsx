'use client';

import { CloudOff, ListMusic, Play, RefreshCw } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';

import { goBack } from '@/lib/layers';
import { playMusicList } from '@/lib/music/actions';
import { linkedCover, sourceName, TONES } from '@/lib/music/browse';
import { mapSong, normalizeSource } from '@/lib/music/shared';
import type { Song } from '@/lib/music/types';
import { useMusicData } from '@/lib/music/use-music-data';

import ProxyImage from '@/components/ProxyImage';
import { Avatar, Btn, Empty } from '@/components/ui';

import MusicPage from './MusicPage';
import { ChartSleeve, Sleeve } from './Sleeve';
import SongList, { SongSkel } from './SongList';

/** 榜單、歌單、歌手、專輯共用的內頁：頁首（封面、名稱、播放全部）和下面的歌 */
export function SongDetail({
  art,
  name,
  meta,
  songs,
  act,
  children,
}: {
  art: ReactNode;
  name: string;
  meta: ReactNode;
  /** 有歌才有「播放全部」 */
  songs: Song[];
  act?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='ui-mu-dt'>
      <div className='ui-mu-hd'>
        {art}
        <div className='ui-mu-hi'>
          <h1>{name}</h1>
          <p className='ui-dim'>{meta}</p>
          {(songs.length > 0 || act) && (
            <div className='ui-mu-ha'>
              {songs.length > 0 && (
                <Btn
                  kind='p'
                  icon={Play}
                  className='ui-mu-pa'
                  onClick={() => playMusicList(songs, name)}
                >
                  播放全部
                </Btn>
              )}
              {act}
            </div>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

const KINDS = {
  board: {
    title: '排行榜',
    back: '/music/rankings',
    api: 'discovery/board-songs',
    key: 'boardId',
    what: '榜單',
  },
  songlist: {
    title: '歌單',
    back: '/music/songlists',
    api: 'discovery/songlist-detail',
    key: 'id',
    what: '歌單',
  },
  singer: {
    title: '歌手',
    back: '/music/search?type=singer',
    api: 'discovery/artist-songs',
    key: 'id',
    what: '歌手',
  },
  album: {
    title: '專輯',
    back: '/music/search?type=album',
    api: 'discovery/album-songs',
    key: 'id',
    what: '專輯',
  },
};

interface Detail {
  songs: Song[];
  total: number;
  info: { name?: string; img?: string; author?: string };
}

const pickDetail = (data: {
  list?: unknown[];
  total?: number;
  info?: Detail['info'];
}): Detail => ({
  songs: (data.list ?? []).map(mapSong),
  total: Number(data.total) || 0,
  info: data.info ?? {},
});

/**
 * 來源給的一整份歌。名稱、封面、作者以來源給的為準；
 * 還沒讀到、或來源沒給（歌手、專輯、榜單），才用上一頁放在網址帶過來的。
 */
export default function SourceSongs({ kind }: { kind: keyof typeof KINDS }) {
  const { title, back, api, key, what } = KINDS[kind];
  const params = useParams<{ source: string; playlistId: string }>();
  const query = useSearchParams();
  const router = useRouter();
  const source = normalizeSource(params.source);
  const id = encodeURIComponent(decodeURIComponent(params.playlistId));
  const { data, error, reload } = useMusicData(
    `${api}?source=${source}&${key}=${id}`,
    pickDetail
  );
  const songs = data?.songs ?? [];
  const name = data?.info.name || query.get('name') || what;
  const cover = data?.info.img || linkedCover(query.get('pic'));
  const by = data?.info.author || query.get('by');
  const date = query.get('date');
  const label = sourceName(source);
  // 有的來源一次只給前面幾十首，咪咕的總數 99999 是假的
  const more =
    kind === 'songlist' &&
    !!data &&
    data.total > songs.length &&
    data.total !== 99999;

  const count = data ? (
    more ? (
      <>
        先列出 <span className='ui-num'>{songs.length}</span> 首，共{' '}
        <span className='ui-num'>{data.total}</span> 首
      </>
    ) : (
      <>
        {kind === 'singer' && '熱門歌曲 '}
        <span className='ui-num'>{songs.length}</span> 首
      </>
    )
  ) : error ? null : (
    <span role='status'>讀取中…</span>
  );

  let art = <Sleeve className='ui-mu-hc' src={cover} />;
  if (kind === 'board') {
    const tone = Number(query.get('tone')) || 0;
    art = (
      <ChartSleeve
        className='ui-mu-hc'
        name={name}
        tone={Math.abs(Math.trunc(tone)) % TONES}
      />
    );
  } else if (kind === 'singer') {
    art = cover ? (
      <span className='ui-av'>
        <ProxyImage originalSrc={cover} alt='' referrerPolicy='no-referrer' />
      </span>
    ) : (
      <Avatar name={name} />
    );
  }

  return (
    <MusicPage sub title={title} back={back} source={source}>
      <SongDetail
        art={art}
        name={name}
        songs={songs}
        meta={
          <>
            {by && by + '　'}
            <span className='ui-mu-nb'>{count}</span>
            <br />
            {date ? `${date} 發行` : label}
          </>
        }
      >
        {songs.length > 0 ? (
          <SongList songs={songs} />
        ) : error ? (
          <div className='ui-list'>
            <Empty
              icon={CloudOff}
              title={`這個${what}暫時讀不到`}
              acts={
                <>
                  <Btn kind='p' icon={RefreshCw} onClick={() => void reload()}>
                    再試一次
                  </Btn>
                  <Btn onClick={() => goBack(router, back)}>看別的{what}</Btn>
                </>
              }
            >
              {label}現在沒有回應，過一會兒再試。
            </Empty>
          </div>
        ) : data ? (
          <div className='ui-list'>
            <Empty
              icon={ListMusic}
              title={`這個${what}現在沒有歌`}
              acts={
                <Btn kind='p' onClick={() => goBack(router, back)}>
                  看別的{what}
                </Btn>
              }
            >
              {label}沒有給歌曲，換一個{what}看看。
            </Empty>
          </div>
        ) : (
          <SongSkel />
        )}
      </SongDetail>
    </MusicPage>
  );
}
