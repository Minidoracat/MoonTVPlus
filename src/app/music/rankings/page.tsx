'use client';

import { CloudOff, Play, RefreshCw } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  openMusicPlayer,
  openMusicQueue,
  playMusicAt,
  playMusicList,
  resumeMusic,
} from '@/lib/music/actions';
import {
  type Board,
  boardHref,
  clock,
  getMusic,
  groupBoards,
  sourceName,
  toBoards,
  TONES,
} from '@/lib/music/browse';
import { useMusic, useMusicTime } from '@/lib/music/now-playing';
import { mapSong, normalizeSource } from '@/lib/music/shared';
import type { Song } from '@/lib/music/types';
import { useMusicData } from '@/lib/music/use-music-data';

import MusicPage from '@/components/music/MusicPage';
import { ChartSleeve, Cover, Sleeve } from '@/components/music/Sleeve';
import SongList, { SongSkel } from '@/components/music/SongList';
import SourcePicker from '@/components/music/SourcePicker';
import { Act, Bar, Btn, Empty, Note, Sec, toast } from '@/components/ui';

interface BoardList {
  list?: { id: string; name: string; source?: string }[];
  source?: string;
}

/** 每個來源都讀不到時 API 回的是空清單，不是錯誤 */
const pickBoards = (data: BoardList) => {
  const list = toBoards(data);
  if (!list.length) throw new Error('每個來源都讀不到');
  return { list, source: normalizeSource(data.source) };
};

const songsPath = (board: Board) =>
  `discovery/board-songs?source=${board.source}&boardId=${encodeURIComponent(board.id)}`;

const pickTop = (data: { list?: unknown[] }) => {
  const songs = (data.list ?? []).slice(0, 4).map(mapSong);
  if (!songs.length) throw new Error('沒有歌');
  return songs;
};

/** 榜單的前四首，存一小時；最上面那一段和榜單卡用同一份 */
const useTop = (board: Board, seen = true) =>
  useMusicData(seen ? songsPath(board) : null, pickTop, {
    cache: `music_board_top_${board.source}_${board.id}`,
  });

function Progress({ song }: { song: Song }) {
  const { time, duration } = useMusicTime();
  const total = duration || Number(song.duration) || 0;
  if (!total) return null;
  return (
    <>
      <Bar value={Math.min(time / total, 1)} label='聽到哪' />
      <small>
        聽到 <span className='ui-num'>{clock(time)}</span>，共{' '}
        <span className='ui-num'>{clock(total)}</span>
      </small>
    </>
  );
}

/** 接著聽：上次（或現在）那首，電腦旁邊列出接下來四首 */
function Resume({ song }: { song: Song }) {
  const { playing, queue, index } = useMusic();
  const next = queue.slice(index + 1, index + 5);
  return (
    <div className='ui-mu-re'>
      <section className='ui-mu-rc'>
        <Sleeve
          className='ui-mu-ot'
          src={song.pic}
          label='打開播放頁'
          onClick={openMusicPlayer}
        />
        <div>
          <h2>{playing ? '正在播放' : '接著聽'}</h2>
          <h3>{song.name}</h3>
          <p className='ui-dim'>{song.artist}</p>
          <Progress song={song} />
        </div>
        {playing ? (
          <Btn onClick={openMusicPlayer}>打開播放頁</Btn>
        ) : (
          <Btn
            kind='p'
            icon={Play}
            className='ui-mu-pa'
            onClick={resumeMusic}
          >
            接著播
          </Btn>
        )}
      </section>
      <section className='ui-mu-rn'>
        <div className='ui-sec-h'>
          <h2>接下來</h2>
          <Btn kind='q' onClick={openMusicQueue}>
            看全部 <span className='ui-num'>{queue.length}</span> 首
          </Btn>
        </div>
        {next.length ? (
          <SongList
            songs={next}
            onPlay={(_, step) => playMusicAt(index + 1 + step)}
          />
        ) : (
          <p className='ui-dim'>
            後面沒有歌了。按歌曲旁邊的「更多」再按「稍後播放」，就會排到這裡。
          </p>
        )}
      </section>
    </div>
  );
}

/** 還沒聽過歌：先列第一個榜單的前四首 */
function FirstSongs({ board }: { board: Board }) {
  const top = useTop(board);
  const [busy, setBusy] = useState(false);
  if (top.error) return null;
  const playAll = async () => {
    setBusy(true);
    try {
      const { list } = await getMusic<{ list: unknown[] }>(songsPath(board));
      playMusicList(list.map(mapSong), board.name);
    } catch {
      toast(`${board.name}暫時讀不到，過一會兒再試`, { bad: true });
    }
    setBusy(false);
  };
  return (
    <>
      <div className='ui-sec-h ui-mu-rh'>
        <h2>先從{board.name}聽起</h2>
        <Btn
          kind='p'
          icon={Play}
          className='ui-mu-pa'
          busy={busy}
          onClick={() => void playAll()}
        >
          播放全部
        </Btn>
      </div>
      {top.data ? <SongList songs={top.data} /> : <SongSkel count={4} />}
    </>
  );
}

const Lines = () => (
  <span className='ui-mu-ct ui-tx'>
    <i />
    <i />
  </span>
);

/** 主要榜單：唱片套，旁邊寫前幾名（手機一名、電腦三名）。捲到看得見才去讀歌名 */
function Chart({ board, tone }: { board: Board; tone: number }) {
  const card = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!card.current) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      setSeen(true);
    });
    watch.observe(card.current);
    return () => watch.disconnect();
  }, []);
  const { data, error } = useTop(board, seen);
  return (
    <Act ref={card} className='ui-mu-c' href={boardHref(board, tone)}>
      <ChartSleeve name={board.name} tone={tone} />
      {data ? (
        <span className='ui-mu-ct'>
          <small className='ui-mu-mo'>
            第 <span className='ui-num'>1</span> 名
          </small>
          {data.slice(0, 3).map((song, index) => (
            <span key={index} className='ui-mu-cs'>
              <i className='ui-num'>{index + 1}</i>
              <span>{song.name}</span>
            </span>
          ))}
        </span>
      ) : (
        !error && (
          <span className='ui-mu-t ui-sk'>
            <Lines />
          </span>
        )
      )}
    </Act>
  );
}

export default function MusicRankingsPage() {
  const router = useRouter();
  const source = normalizeSource(useSearchParams().get('source'));
  const { ready, song } = useMusic();
  const [picking, setPicking] = useState(false);
  const { data, error, reload } = useMusicData(
    `discovery/boards?source=${source}`,
    pickBoards
  );
  const { main, style, language, other } = useMemo(
    () => groupBoards(data?.list ?? []),
    [data]
  );
  const small = [
    { title: '曲風', boards: style, from: main.length },
    {
      title: '語言',
      boards: language,
      from: main.length + style.length,
    },
    {
      title: '其他榜單',
      boards: other,
      from: main.length + style.length + language.length,
    },
  ].filter((group) => group.boards.length);

  return (
    <MusicPage
      tab='rankings'
      source={source}
      picker={
        <SourcePicker
          source={source}
          open={picking}
          setOpen={setPicking}
          onChange={(next) => router.push(`/music/rankings?source=${next}`)}
        />
      }
    >
      {data && data.source !== source && (
        <Note
          kind='warn'
          title={`${sourceName(source)}現在讀不到，下面是${sourceName(data.source)}的榜單`}
        />
      )}
      {song ? (
        <Resume song={song} />
      ) : !ready ? (
        <div className='ui-mu-re' role='status' aria-label='載入中'>
          <div className='ui-mu-rc ui-sk'>
            <span className='ui-mu-v ui-mu-ot'>
              <Cover />
            </span>
            <Lines />
          </div>
        </div>
      ) : (
        main[0] && <FirstSongs key={main[0].id} board={main[0]} />
      )}

      {error ? (
        <Empty
          icon={CloudOff}
          title='每個來源的排行榜都讀不到'
          acts={
            <Btn
              kind={song ? undefined : 'p'}
              icon={RefreshCw}
              onClick={() => void reload()}
            >
              重新整理
            </Btn>
          }
        >
          五個來源都試過了，現在都沒有回應。過一會兒再重新整理。
        </Empty>
      ) : (
        <Sec
          title='主要榜單'
          extra={
            data ? null : (
              <small role='status'>正在讀取{sourceName(source)}…</small>
            )
          }
        >
          <div className='ui-mu-cg' aria-busy={!data}>
            {data
              ? main.map((board, index) => (
                  <Chart key={board.id} board={board} tone={index % TONES} />
                ))
              : [0, 1, 2, 3].map((key) => (
                  <div key={key} className='ui-mu-c ui-sk'>
                    <span className='ui-mu-v'>
                      <span className='ui-im ui-s' />
                    </span>
                    <Lines />
                  </div>
                ))}
          </div>
        </Sec>
      )}

      {small.length > 0 && (
        <div className='ui-mu-ks'>
          {small.map(({ title, boards, from }) => (
            <Sec key={title} title={title}>
              <div className='ui-mu-kt'>
                {boards.map((board, index) => {
                  const tone = (from + index) % TONES;
                  return (
                    <Act
                      key={board.id}
                      // 一格放得下八個中文字（兩行）或六個連著的英文字母
                      className={
                        /[a-z]{7}|[^a-z]{9}/i.test(board.name)
                          ? 'ui-mu-w2'
                          : undefined
                      }
                      href={boardHref(board, tone)}
                    >
                      <i className={`ui-mu-tn ui-mu-o${tone}`} />
                      <span>{board.name}</span>
                    </Act>
                  );
                })}
              </div>
            </Sec>
          ))}
        </div>
      )}
    </MusicPage>
  );
}
