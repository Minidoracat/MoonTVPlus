'use client';

import { Hourglass, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import '@/styles/ui/play.css';
import '@/styles/ui/music.css';

import PageLayout from '@/components/PageLayout';
import {
  Bar,
  Btn,
  confirmBox,
  Note,
  Pic,
  Range,
  Tabs,
} from '@/components/ui';
import {
  LOBBY,
  MUSIC_ROOM,
  roomHref,
  unreadText,
} from '@/components/watch-room/room';
import {
  RoomChat,
  RoomLoading,
  RoomPeople,
  RoomTools,
  RoomWho,
  useRoomPage,
} from '@/components/watch-room/RoomParts';

import type { MusicQueueItem, MusicSyncState } from '@/types/watch-room';

interface LyricLine {
  time: number;
  text: string;
  translation?: string;
}

function buildStreamUrl(song: MusicQueueItem, quality: string) {
  const params = new URLSearchParams({
    songId: song.id,
    source: song.platform,
    quality,
    songmid: song.songmid || song.id.split('_').slice(1).join('_'),
    name: song.name,
    artist: song.artist,
  });

  if (song.durationText) params.set('durationText', song.durationText);
  return `/api/music/v2/stream?${params.toString()}`;
}

function parseLyricText(text: string) {
  const map = new Map<number, string>();
  text.split('\n').forEach((line) => {
    const times = Array.from(
      line.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)
    );
    if (!times.length) return;
    const content = line.replace(/\[[^\]]+\]/g, '').trim();
    times.forEach(([, min, sec, ms = '0']) => {
      map.set(
        Number(min) * 60 + Number(sec) + Number(ms.padEnd(3, '0')) / 1000,
        content
      );
    });
  });
  return map;
}

function parseLyric(lyricText = '', tlyricText = ''): LyricLine[] {
  const main = parseLyricText(lyricText);
  const trans = parseLyricText(tlyricText);
  return Array.from(
    new Set([...Array.from(main.keys()), ...Array.from(trans.keys())])
  )
    .sort((a, b) => a - b)
    .map((time) => ({
      time,
      text: main.get(time) || '',
      translation: trans.get(time),
    }))
    .filter((line) => line.text || line.translation);
}

function adjustedTime({ currentTime, updatedAt, isPlaying }: MusicSyncState) {
  if (!isPlaying) return currentTime;
  return Math.max(0, currentTime + (Date.now() - updatedAt) / 1000);
}

function formatTime(time: number) {
  if (!Number.isFinite(time) || time < 0) return '--:--';
  const total = Math.floor(time);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** 一起聽歌：房主在音樂頁放歌，其他人在這裡聽 */
export default function WatchRoomMusicPage() {
  const router = useRouter();
  const { currentRoom: room, isOwner, members, unread } = useRoomPage();
  const audioRef = useRef<HTMLAudioElement>(null);
  const loaded = useRef('');
  const asked = useRef(false);

  const [joined, setJoined] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [tab, setTab] = useState<'lyrics' | 'chat'>('lyrics');

  const state =
    room?.currentState?.type === 'music' ? room.currentState : null;
  const song = state?.song;
  const playing = Boolean(state?.isPlaying);
  const ownerName = room?.ownerName;

  useEffect(() => {
    if (!room) return;
    const href = roomHref(room, isOwner);
    if (href !== MUSIC_ROOM) router.replace(href);
  }, [room, isOwner, router]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume / 100;
  }, [volume, room]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    if (!state) {
      audio.pause();
      return undefined;
    }
    let stale = false;
    const key = `${state.song.platform}:${state.song.id}:${state.quality}`;
    if (key !== loaded.current) {
      loaded.current = key;
      setFailed(false);
      setDuration(state.song.duration || 0);
      audio.src = buildStreamUrl(state.song, state.quality);
      audio.load();
    }
    setCurrentTime(adjustedTime(state));
    const seek = () => {
      const target = adjustedTime(state);
      if (stale || Math.abs(audio.currentTime - target) <= 0.8) return;
      audio.currentTime = Number.isFinite(audio.duration)
        ? Math.min(target, Math.max(0, audio.duration - 0.25))
        : target;
    };
    if (audio.readyState >= 1) seek();
    else audio.addEventListener('loadedmetadata', seek, { once: true });

    if (state.isPlaying && joined) {
      audio.play().catch((error: Error) => {
        // 瀏覽器不准自動出聲：回到「一起聽」讓人再按一次
        if (!stale && error.name === 'NotAllowedError') setJoined(false);
      });
    } else {
      audio.pause();
    }
    return () => {
      stale = true;
      audio.removeEventListener('loadedmetadata', seek);
    };
  }, [state, joined, retry]);

  // 還沒按「一起聽」時沒有聲音，進度和歌詞照樣往前走
  useEffect(() => {
    if (!state?.isPlaying || joined) return undefined;
    const timer = window.setInterval(
      () => setCurrentTime(adjustedTime(state)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [state, joined]);

  // 手機只准在按下去的當下出聲；等畫面更新完，或房主暫停中按的，之後就播不出來
  const listen = () => {
    audioRef.current?.play().catch(() => undefined);
    setJoined(true);
  };

  useEffect(() => {
    if (!song || isOwner || asked.current) return;
    asked.current = true;
    void confirmBox({
      title: `${ownerName}正在放歌`,
      text: '按一下才會有聲音，會從大家聽到的地方接著播。',
      yes: '一起聽',
      no: '先不要',
    }).then((yes) => yes && listen());
  }, [song, isOwner, ownerName]);

  if (!room) {
    return (
      <PageLayout title='觀影室' back={LOBBY}>
        <RoomLoading />
      </PageLayout>
    );
  }

  return (
    <PageLayout
      title={room.name}
      sub={`${members.length} 人一起聽`}
      back={LOBBY}
      wide
      className='ui-pb-w'
    >
      <audio
        ref={audioRef}
        hidden
        onTimeUpdate={(event) =>
          joined && setCurrentTime(event.currentTarget.currentTime)
        }
        onDurationChange={({ currentTarget: audio }) => {
          if (Number.isFinite(audio.duration)) setDuration(audio.duration);
        }}
        onError={() => setFailed(true)}
      />
      <div className='ui-pb-mu'>
        <div className='ui-pb-so'>
          {song ? (
            <>
              <div className='ui-mu-v ui-mu-ot'>
                <i
                  className='ui-mu-vd'
                  style={{
                    animationPlayState: playing ? 'running' : 'paused',
                  }}
                />
                <Pic
                  kind='s'
                  src={song.pic}
                  alt={`${song.album || song.name}的封面`}
                  eager
                />
              </div>
              <div className='ui-pb-st'>
                <h2>{song.name}</h2>
                <p>{song.artist}</p>
                {state?.nextSong && (
                  <p className='ui-dim'>{`下一首\u3000${state.nextSong.name}`}</p>
                )}
                {!playing && <p className='ui-dim'>{ownerName}先暫停了</p>}
              </div>
              <div className='ui-pb-pg'>
                <Bar
                  value={duration ? currentTime / duration : 0}
                  label='播放進度'
                />
                <p className='ui-dim ui-num'>
                  {formatTime(currentTime)}
                  <span className='ui-sp' />
                  {duration ? formatTime(duration) : '--:--'}
                </p>
              </div>
              {failed ? (
                <div role='alert'>
                  <Note
                    kind='bad'
                    title='這首歌放不出來'
                    acts={
                      <Btn
                        onClick={() => {
                          loaded.current = '';
                          setRetry(retry + 1);
                        }}
                      >
                        再試一次
                      </Btn>
                    }
                  >
                    可能是音源現在連不上。也可以等{ownerName}換下一首。
                  </Note>
                </div>
              ) : (
                !joined && (
                  <Btn
                    kind='p'
                    wide
                    icon={Play}
                    onClick={listen}
                  >
                    一起聽
                  </Btn>
                )
              )}
              <div className='ui-pb-vo'>
                <Range
                  label='你這邊的音量'
                  value={volume}
                  min={0}
                  max={100}
                  show={`${volume}%`}
                  onChange={setVolume}
                />
              </div>
            </>
          ) : (
            <div className='ui-pb-off' role='status'>
              <Hourglass className='ui-ic' aria-hidden />
              <h2>等{ownerName}放歌</h2>
              <p>放了會自動出現，你不用按。</p>
            </div>
          )}
          <RoomWho title={`${ownerName}在放歌`} sub='換歌和暫停都由他決定' />
          <RoomTools />
        </div>
        <div className='ui-play-p'>
          <Tabs
            label='歌詞和聊天'
            value={tab}
            onChange={setTab}
            items={[
              { value: 'lyrics', label: '歌詞' },
              {
                value: 'chat',
                label: unread
                  ? `聊天\u3000${unreadText(unread)} 則新訊息`
                  : '聊天',
              },
            ]}
          />
          {tab === 'lyrics' ? (
            <Lyrics song={song} time={currentTime} ownerName={ownerName} />
          ) : (
            <div className='ui-play-b'>
              <RoomPeople />
              <RoomChat />
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  );
}

function Lyrics({
  song,
  time,
  ownerName,
}: {
  song?: MusicQueueItem;
  time: number;
  ownerName?: string;
}) {
  // null 是還在讀，'bad' 是讀不到
  const [lines, setLines] = useState<LyricLine[] | null | 'bad'>(null);
  const [retry, setRetry] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(song);
  latest.current = song;
  const key = song && `${song.platform}:${song.id}`;

  useEffect(() => {
    const now = latest.current;
    if (!key || !now) return undefined;
    let stale = false;
    setLines(null);
    (async () => {
      const res = await fetch('/api/music/v2/lyric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          song: {
            songId: now.id,
            source: now.platform,
            name: now.name,
            singer: now.artist,
            songmid: now.songmid,
          },
        }),
      });
      const { success, data } = await res.json();
      if (!success) throw new Error('歌詞讀不到');
      if (stale) return;
      const part = (name: 'lyric' | 'tlyric') =>
        typeof data?.[name] === 'string'
          ? data[name]
          : data?.lyric?.[name] ?? '';
      setLines(parseLyric(part('lyric'), part('tlyric')));
    })().catch(() => !stale && setLines('bad'));
    return () => {
      stale = true;
    };
  }, [key, retry]);

  const now = useMemo(() => {
    if (!Array.isArray(lines)) return -1;
    let index = -1;
    while (index + 1 < lines.length && lines[index + 1].time <= time) {
      index += 1;
    }
    return index;
  }, [lines, time]);

  useEffect(() => {
    const line = box.current?.children[now] as HTMLElement | undefined;
    if (!box.current || !line) return;
    box.current.scrollTop =
      line.offsetTop - (box.current.clientHeight - line.offsetHeight) / 2;
  }, [now]);

  if (!song) {
    return <p className='ui-pb-ly'>{ownerName}放歌以後，歌詞會出現在這裡。</p>;
  }
  if (lines === null) {
    return (
      <p className='ui-pb-ly' role='status'>
        正在找歌詞…
      </p>
    );
  }
  if (lines === 'bad') {
    return (
      <div className='ui-pb-ly' role='status'>
        <p>歌詞讀不到，歌不受影響。</p>
        <p>
          <Btn onClick={() => setRetry(retry + 1)}>再試一次</Btn>
        </p>
      </div>
    );
  }
  if (!lines.length) {
    return <p className='ui-pb-ly'>這首歌沒有歌詞。</p>;
  }
  return (
    <div ref={box} className='ui-pb-ly ui-pb-lb'>
      {lines.map((line, index) => (
        <p
          key={`${line.time}-${index}`}
          className={index === now ? 'ui-on' : undefined}
        >
          {line.text}
          {line.translation && <small>{line.translation}</small>}
        </p>
      ))}
    </div>
  );
}
