'use client';

import {
  type AudioHTMLAttributes,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import { claimMediaFocus, onMediaFocusLost } from '@/lib/media-focus';
import { type MusicEngine, connectMusic } from '@/lib/music/actions';
import {
  publishMusic,
  publishMusicTime,
  songKey,
} from '@/lib/music/now-playing';
import { normalizeSource } from '@/lib/music/shared';
import type { MusicQuality, Song } from '@/lib/music/types';

import { confirmBox, toast } from '@/components/ui';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import {
  type LyricLine,
  type PlayMode,
  minutesText,
  nextIndex,
  parseLyric,
} from './logic';
import { type SoundControl, useSound } from './useSound';

import type { MusicSyncState } from '@/types/watch-room';

export const QUALITIES: { value: MusicQuality; label: string; sub: string }[] =
  [
    { value: '128k', label: '標準', sub: '128 kbps，最省流量' },
    { value: '320k', label: '高音質', sub: '320 kbps，一般耳機就很夠' },
    { value: 'flac', label: '無損', sub: 'FLAC，檔案大，建議用無線網路' },
    { value: 'flac24bit', label: '超高解析', sub: 'FLAC 24 位元，檔案最大' },
  ];
export const qualityLabel = (quality: MusicQuality) =>
  QUALITIES.find((item) => item.value === quality)?.label;

/** 放過歌就留著小播放列，按「關閉」才收起來 */
export const DOCK_KEY = 'musicDock';
const SETTINGS_KEY = 'musicPlayState';
const SPECTRUM_KEY = 'musicShowSpectrum';

interface Settings {
  quality: MusicQuality;
  playMode: PlayMode;
  volume: number;
}

const readSettings = (): Settings => {
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  } catch {
    // 讀不懂就用預設
  }
  return {
    quality: saved.quality || '320k',
    playMode: saved.playMode || 'loop',
    volume: saved.volume || 100,
  };
};

const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};
const saveFlag = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // 存不進去就只在這次生效
  }
};

const HISTORY = '/api/music/v2/history';

/** 後端存的一筆播放紀錄；照播放清單的順序排好回來 */
interface HistoryRecord {
  songId: string;
  source: Song['platform'];
  songmid?: string;
  name: string;
  artist: string;
  album?: string;
  cover?: string;
  durationSec?: number;
  durationText?: string;
  playProgressSec?: number;
  lastPlayedAt?: number;
}

const toApiSong = (song: Song) => ({
  songId: song.id,
  source: song.platform,
  songmid: song.songmid,
  name: song.name,
  artist: song.artist,
  album: song.album,
  cover: song.pic,
  durationSec: song.duration || 0,
  durationText: song.durationText,
});

const same = (a: Song, b: Song | null) => songKey(a) === songKey(b);

/** 站長可以設成不經過本站、直接連音源 */
const proxied = () => window.RUNTIME_CONFIG?.MUSIC_PROXY_ENABLED !== false;

const streamUrl = (song: Song, quality: MusicQuality) => {
  const params = new URLSearchParams({
    songId: song.id,
    source: song.platform,
    quality,
    songmid: song.songmid || song.id.split('_').slice(1).join('_'),
    name: song.name,
    artist: song.artist,
  });
  if (song.durationText) params.set('durationText', song.durationText);
  return `/api/music/v2/stream?${params}`;
};

/** 一般的狀態，加一份當場讀得到的：等網路回應的程式要拿現在的值，不是當時的 */
function useLive<T>(initial: T | (() => T)) {
  const [value, setValue] = useState(initial);
  const live = useRef(value);
  const set = (next: T) => {
    live.current = next;
    setValue(next);
  };
  return [value, set, live] as const;
}

/** 定時關閉。left 是還有幾分鐘，沒定時就是 0 */
function useSleepTimer(onTime: () => void) {
  const [endAt, setEndAt] = useState(0);
  const [left, setLeft] = useState(0);
  const finish = useRef(onTime);
  finish.current = onTime;

  useEffect(() => {
    if (!endAt) {
      setLeft(0);
      return undefined;
    }
    const tick = () => {
      const minutes = Math.ceil((endAt - Date.now()) / 60000);
      if (minutes > 0) {
        setLeft(minutes);
        return;
      }
      setEndAt(0);
      finish.current();
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [endAt]);

  return {
    left,
    start: (minutes: number) => setEndAt(Date.now() + minutes * 60000),
    cancel: () => setEndAt(0),
  };
}

export type Panel = 'more' | 'quality' | 'sleep' | 'sound' | 'queue';

export interface MusicControl extends SoundControl {
  song: Song | null;
  playing: boolean;
  /** 正在找音檔，或播到一半在等網路 */
  loading: boolean;
  failed: boolean;
  queue: Song[];
  index: number;
  /** 播放清單讀不到；空清單不算 */
  lost: boolean;
  /** 還沒讀到是 null；沒有歌詞是空陣列 */
  lyrics: LyricLine[] | null;
  settings: Settings;
  spectrum: boolean;
  /** 定時關閉還有幾分鐘 */
  sleepLeft: number;
  docked: boolean;
  nowOpen: boolean;
  panel: Panel | null;
  collecting: Song | null;

  toggle: () => void;
  skip: (step: 1 | -1) => void;
  seek: (time: number) => void;
  retryQueue: () => void;
  move: (from: number, to: number) => void;
  remove: (song: Song) => void;
  playAt: (index: number) => void;
  clear: () => Promise<void>;
  changeQuality: (quality: MusicQuality) => void;
  changeSettings: (patch: Partial<Settings>) => void;
  setSpectrum: (on: boolean) => void;
  startSleep: (minutes: number) => void;
  cancelSleep: () => void;
  download: () => void;
  close: () => void;
  openPlayer: () => void;
  closePlayer: () => void;
  openPanel: (panel: Panel) => void;
  closePanel: () => void;
  collect: (song: Song | null) => void;
}

/** 音樂的播放引擎：聲音、播放清單、進度、歌詞都在這裡，畫面只讀它 */
export function useMusicEngine(
  audioRef: RefObject<HTMLAudioElement>
): [MusicControl, AudioHTMLAttributes<HTMLAudioElement>] {
  const [ready, setReady] = useState(false);
  const [lost, setLost, liveLost] = useLive(false);
  const [queue, setQueue, liveQueue] = useLive<Song[]>([]);
  const [song, setSong, liveSong] = useLive<Song | null>(null);
  // 使用者要它播著；真的有沒有聲音看 buffering 和 failed
  const [playing, setPlaying, livePlaying] = useLive(false);
  const [settings, setSettings, liveSettings] = useLive(readSettings);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lyrics, setLyrics] = useState<LyricLine[] | null>(null);

  const [spectrum, setSpectrum] = useState(() => readFlag(SPECTRUM_KEY));
  const [docked, setDocked] = useState(() => readFlag(DOCK_KEY));
  const [nowOpen, setNowOpen] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [collecting, setCollecting] = useState<Song | null>(null);

  const sound = useSound(audioRef, spectrum, proxied());
  const index = queue.findIndex((item) => same(item, song));

  /** 每換一首加一：慢回來的舊歌詞、舊網址就不理它 */
  const turn = useRef(0);
  /** 載入後要跳到第幾秒 */
  const resumeAt = useRef(0);
  const savedAt = useRef(0);
  /** 上次存進度之後又往下播、或拖過進度了 */
  const unsaved = useRef(false);
  /** 歌詞和封面已經去要過的那一首 */
  const askedFor = useRef<string | null>(null);
  /** 換音質前是哪一種；拿不到就換回來 */
  const oldQuality = useRef<MusicQuality | null>(null);

  const position = () => resumeAt.current || audioRef.current?.currentTime || 0;
  const duration = () => {
    const seconds = audioRef.current?.duration ?? 0;
    return Number.isFinite(seconds) && seconds > 0
      ? seconds
      : liveSong.current?.duration || 0;
  };
  /** 最後留一點，才不會一跳就播完。不知道有多長就照給的 */
  const within = (time: number) =>
    Math.max(0, Math.min(time, (duration() || Infinity) - 0.25));

  /* ── 播放清單和進度存到帳號 ── */

  const send = async (
    method: string,
    body?: unknown,
    query = '',
    keepalive = false
  ) => {
    const response = await fetch(`${HISTORY}${query}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      keepalive,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  };
  // 一個做完才做下一個：換清單是先刪再存，中間插進別的就亂了
  const writing = useRef<Promise<unknown>>(Promise.resolve());
  const inOrder = (job: () => Promise<void>) => {
    const done = writing.current.then(job);
    writing.current = done.catch(() => undefined);
    return done;
  };
  const write = (...request: Parameters<typeof send>) =>
    inOrder(() => send(...request));

  /** playedAt 最大的那首就是下次打開時停著的那首，所以只有正在播的才給時間 */
  const toRecord = (item: Song, time = 0, playedAt = 0) => ({
    song: toApiSong(item),
    playProgressSec: time,
    lastPlayedAt: playedAt,
    lastQuality: liveSettings.current.quality,
  });

  /** leaving：正要離開網頁，要瀏覽器關掉之後也把它送完 */
  const saveProgress = (leaving = false) => {
    const current = liveSong.current;
    savedAt.current = Date.now();
    unsaved.current = false;
    if (!current) return;
    if (!liveQueue.current.some((item) => same(item, current))) return;
    write(
      'POST',
      toRecord({ ...current, duration: duration() }, position(), Date.now()),
      '',
      leaving
    ).catch((error) => console.warn('播放進度沒存成功', error));
  };

  const replaceQueue = (songs: Song[], current: Song | null, time = 0) => {
    setQueue(songs);
    const records = songs.map((item) =>
      same(item, current) ? toRecord(item, time, Date.now()) : toRecord(item)
    );
    inOrder(async () => {
      // 沒清成功就不寫：新的會疊在舊的上面
      await send('DELETE');
      if (records.length) await send('POST', { records });
    }).catch(() =>
      toast('播放清單沒有存成功，重新整理後可能不一樣', { bad: true })
    );
  };

  /* ── 觀影室：房主在放歌，大家跟著聽 ── */

  const room = useWatchRoomContextSafe();
  const hosting = Boolean(
    room?.isOwner && room.currentRoom?.roomType === 'music'
  );

  // 先抽好下一首：觀影室看到的下一首，就是真的會播的那首
  const plan = useRef<{ key: string; next: Song | null }>({
    key: '',
    next: null,
  });
  const upcoming = () => {
    const current = liveSong.current;
    const list = liveQueue.current;
    const { playMode } = liveSettings.current;
    if (playMode === 'single') return current;
    const key = [current, ...list].map(songKey).concat(playMode).join('|');
    if (plan.current.key !== key) {
      const at = list.findIndex((item) => same(item, current));
      const next = nextIndex(list.length, at, playMode === 'random');
      plan.current = { key, next: list[next] ?? null };
    }
    return plan.current.next;
  };

  const tellRoom = (
    action:
      | 'changeMusic'
      | 'updateMusicState'
      | 'playMusic'
      | 'pauseMusic'
      | 'seekMusic',
    current = liveSong.current
  ) => {
    if (!hosting || !room || !current) return;
    const state: MusicSyncState = {
      type: 'music',
      song: current,
      nextSong: upcoming(),
      currentTime: position(),
      isPlaying: livePlaying.current,
      quality: liveSettings.current.quality,
      playMode: liveSettings.current.playMode,
      updatedAt: Date.now(),
    };
    room[action](state);
  };

  /* ── 出聲 ── */

  const begin = () => {
    sound.wake();
    audioRef.current?.play().catch((error: DOMException) => {
      // 瀏覽器不讓網頁自己出聲：回到播放鈕，等人按。取不到音檔的由 onError 處理
      if (error.name !== 'NotAllowedError') return;
      setPlaying(false);
      setBuffering(false);
    });
  };

  /** 歌詞和封面。直接連音源的站台，音檔網址也從這裡拿 */
  const readInfo = async (target: Song, withUrl = false) => {
    const mine = turn.current;
    askedFor.current = songKey(target);
    try {
      const response = await fetch('/api/music/v2/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          includeUrl: withUrl,
          song: toApiSong(target),
          quality: liveSettings.current.quality,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { data } = await response.json();
      if (mine !== turn.current) return undefined;
      setLyrics(parseLyric(data?.lyric?.lyric, data?.lyric?.tlyric));
      if (data?.lyricFailed) askedFor.current = null;
      const pic = data?.song?.cover;
      if (pic && pic !== target.pic) {
        setSong({ ...target, pic });
        setQueue(
          liveQueue.current.map((item) =>
            same(item, target) ? { ...item, pic } : item
          )
        );
      }
      return data?.play?.directUrl as string | undefined;
    } catch (error) {
      console.warn('歌詞讀不到', error);
      if (mine === turn.current) {
        askedFor.current = null;
        setLyrics((now) => now ?? []);
      }
      return undefined;
    }
  };

  const unload = () => {
    turn.current += 1;
    audioRef.current?.removeAttribute('src');
    audioRef.current?.load();
  };

  /** 播 next，從第 at 秒開始。同一首換音質時歌詞留著 */
  const load = (next: Song, at = 0) => {
    const audio = audioRef.current;
    if (!audio) return;
    const keep = same(next, liveSong.current);
    turn.current += 1;
    resumeAt.current = at;
    savedAt.current = Date.now();
    setSong(next);
    setPlaying(true);
    setBuffering(true);
    setFailed(false);
    publishMusicTime(at, next.duration || 0);
    if (!keep) {
      setLyrics(null);
      askedFor.current = null;
    }

    if (proxied()) {
      // 按下去的當下就要叫它播，等網路回來才叫，手機會擋
      audio.src = streamUrl(next, liveSettings.current.quality);
      begin();
      if (askedFor.current === null) void readInfo(next);
      return;
    }
    unload();
    const mine = turn.current;
    void readInfo(next, true).then((link) => {
      if (mine !== turn.current) return;
      if (!link) {
        fail();
        return;
      }
      audio.src = link;
      if (livePlaying.current) begin();
    });
  };

  /** 擺著這首但先不取音檔，按播放才去拿 */
  const park = (next: Song | null, at = 0) => {
    unload();
    resumeAt.current = at;
    if (songKey(next) !== songKey(liveSong.current)) {
      setLyrics(null);
      askedFor.current = null;
    }
    setSong(next);
    setPlaying(false);
    setBuffering(false);
    setFailed(false);
    publishMusicTime(at, next?.duration || 0);
  };

  const fail = () => {
    setBuffering(false);
    const back = oldQuality.current;
    const current = liveSong.current;
    if (back && current) {
      oldQuality.current = null;
      changeSettings({ quality: back });
      toast(`這個音質現在拿不到，換回${qualityLabel(back)}了`, { bad: true });
      if (livePlaying.current) load(current, position());
      return;
    }
    if (!livePlaying.current) return;
    setPlaying(false);
    setFailed(true);
  };

  /** 停下來了：不管是我們按的，還是來電、拔耳機 */
  const settle = () => {
    setPlaying(false);
    setBuffering(false);
    saveProgress();
    tellRoom('pauseMusic');
  };
  // 鎖定畫面、耳機按的時候，系統可能自己停過或播過，還沒通知我們：
  // 除了 playing，也要看 audio 真正的樣子
  const pause = () => {
    if (livePlaying.current) settle();
    audioRef.current?.pause();
  };

  const resume = () => {
    const audio = audioRef.current;
    const current = liveSong.current;
    if (!audio || !current) return;
    const linked = audio.getAttribute('src');
    if (livePlaying.current && !(linked && audio.paused)) return;
    if (audio.error || !linked) {
      load(current, position());
    } else {
      setPlaying(true);
      setBuffering(audio.readyState < 3);
      begin();
    }
    tellRoom('playMusic');
  };

  const seek = (time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = within(time);
    if (audio.readyState > 0) audio.currentTime = next;
    else resumeAt.current = next;
    unsaved.current = true;
    publishMusicTime(next, duration());
    tellRoom('seekMusic');
  };

  const playSong = (picked: Song) => {
    const next = { ...picked, platform: normalizeSource(picked.platform) };
    if (!liveQueue.current.some((item) => same(item, next))) {
      setQueue([...liveQueue.current, next]);
    }
    write('POST', toRecord(next, 0, Date.now())).catch((error) =>
      console.warn('播放紀錄沒存成功', error)
    );
    oldQuality.current = null;
    load(next);
    tellRoom('changeMusic');
  };

  const skip = (step: 1 | -1) => {
    const list = liveQueue.current;
    if (!list.length) return;
    if (step > 0 && liveSettings.current.playMode === 'random') {
      playSong(upcoming() ?? list[0]);
      return;
    }
    const at = list.findIndex((item) => same(item, liveSong.current));
    const next = step > 0 ? at + 1 : Math.max(at, 0) - 1 + list.length;
    playSong(list[next % list.length]);
  };

  const handleEnded = () => {
    const next = upcoming();
    if (!next) {
      setPlaying(false);
    } else if (same(next, liveSong.current)) {
      seek(0);
      begin();
    } else {
      playSong(next);
    }
  };

  /* ── 播放清單 ── */

  const playList = async (picked: Song[], title?: string) => {
    // 榜單偶爾會把同一首列兩次
    const songs = Array.from(
      new Map(
        picked.map((item) => [
          songKey(item),
          { ...item, platform: normalizeSource(item.platform) },
        ])
      ).values()
    );
    if (!songs.length) {
      toast('這裡沒有歌可以播');
      return;
    }
    const playing = livePlaying.current;
    let spot = { song: liveSong.current, time: position() };
    oldQuality.current = null;
    // 先出聲，等清單讀完才播的話，手機會擋
    load(songs[0]);
    tellRoom('changeMusic');

    // 帳號裡的清單還沒讀到就換掉，原本那份就救不回來了。上次沒讀到就再讀一次
    if (liveLost.current) restoring.current = restore();
    const last = await restoring.current;
    if (!same(songs[0], liveSong.current)) return;
    if (liveLost.current) {
      setQueue(songs);
      toast('原本的播放清單讀不到，這次播的先不存進去', { bad: true });
      return;
    }
    const before = liveQueue.current;
    if (!spot.song && last) spot = last;
    replaceQueue(songs, songs[0]);
    if (!before.length) {
      toast(title ? `開始播「${title}」` : '從第一首開始播');
      return;
    }
    toast('原本的播放清單換掉了', {
      act: '復原',
      onAct: () => {
        replaceQueue(before, spot.song, spot.time);
        if (playing && spot.song) load(spot.song, spot.time);
        else park(spot.song, spot.time);
        tellRoom('changeMusic');
      },
    });
  };

  const playLater = async (picked: Song) => {
    const next = { ...picked, platform: normalizeSource(picked.platform) };
    // 要先知道原本有沒有歌、這首在不在裡面
    await restoring.current;
    if (!liveQueue.current.length && !liveSong.current) {
      playSong(next);
      return;
    }
    if (liveQueue.current.some((item) => same(item, next))) {
      toast('這首已經在播放清單裡了');
      return;
    }
    setQueue([...liveQueue.current, next]);
    write('POST', toRecord(next)).catch(() => {
      dropFromQueue(next);
      toast('沒有排進去，再試一次', { bad: true });
    });
    toast('已排到播放清單最後面', {
      act: '復原',
      onAct: () => {
        dropFromQueue(next);
        write('DELETE', undefined, `?songId=${encodeURIComponent(next.id)}`)
          // 沒刪成功：下次打開還會看到它
          .catch((error) => console.warn('復原沒存成功', error));
      },
    });
  };

  const dropFromQueue = (target: Song) =>
    setQueue(liveQueue.current.filter((item) => !same(item, target)));

  const saveOrder = (moved: Song) => {
    const list = liveQueue.current;
    const at = list.findIndex((item) => same(item, moved));
    return write('PATCH', {
      songId: moved.id,
      prevSongId: list[at - 1]?.id,
      nextSongId: list[at + 1]?.id,
    });
  };

  const move = (from: number, to: number) => {
    const before = liveQueue.current;
    const moved = before[from];
    const next = before.filter((item) => item !== moved);
    next.splice(to, 0, moved);
    setQueue(next);
    saveOrder(moved).catch(() => {
      setQueue(before);
      toast('順序沒有存成功，先換回原本的', { bad: true });
    });
  };

  const remove = (target: Song) => {
    const at = liveQueue.current.findIndex((item) => same(item, target));
    const putBack = () => {
      const list = liveQueue.current.filter((item) => !same(item, target));
      list.splice(at, 0, target);
      setQueue(list);
    };
    dropFromQueue(target);
    write(
      'DELETE',
      undefined,
      `?songId=${encodeURIComponent(target.id)}`
    ).catch(() => {
      putBack();
      toast('沒有移除成功，歌還在清單裡', { bad: true });
    });
    toast(`移除「${target.name}」了`, {
      act: '復原',
      onAct: () => {
        putBack();
        const current = same(target, liveSong.current);
        write(
          'POST',
          current ? toRecord(target, position(), Date.now()) : toRecord(target)
        )
          // 存回去一律在最後面，再搬回原本的位置
          .then(() => saveOrder(target))
          .catch(() =>
            toast('復原沒有存成功，重新整理後可能不一樣', { bad: true })
          );
      },
    });
  };

  const clear = async () => {
    const count = liveQueue.current.length;
    const sure = await confirmBox({
      title: '清空播放清單？',
      text: `${count} 首都會移除，正在播的歌也會停下來。你的歌單不受影響。`,
      yes: '清空播放清單',
      danger: true,
    });
    if (!sure) return;
    try {
      await write('DELETE');
    } catch {
      toast('沒有清空成功，歌都還在', { bad: true });
      return;
    }
    setQueue([]);
    park(null);
    putAway();
    setNowOpen(false);
  };

  /** 讀帳號裡的播放清單，停在上次那首；不出聲，也先不取音檔。回傳上次停在哪 */
  const restore = async () => {
    try {
      const response = await fetch(HISTORY);
      const body = await response.json();
      if (!body.success) throw new Error(`HTTP ${response.status}`);
      const records: HistoryRecord[] = body.data?.records ?? [];
      const saved = records.map(
        (record): Song => ({
          id: record.songId,
          name: record.name,
          artist: record.artist,
          album: record.album,
          pic: record.cover,
          platform: normalizeSource(record.source),
          duration: record.durationSec,
          durationText: record.durationText,
          songmid: record.songmid,
        })
      );
      setQueue([
        ...saved,
        ...liveQueue.current.filter(
          (item) => !saved.some((other) => same(other, item))
        ),
      ]);
      setLost(false);
      setReady(true);
      if (!saved.length) return undefined;
      const played = records.map((record) => record.lastPlayedAt || 0);
      const at = played.indexOf(Math.max(...played));
      const last = {
        song: saved[at],
        time: records[at].playProgressSec || 0,
      };
      if (!liveSong.current) park(last.song, last.time);
      return last;
    } catch (error) {
      console.warn('播放清單讀不到', error);
      setLost(true);
      setReady(true);
      return undefined;
    }
  };
  /** 這一次讀清單；要換掉或排進清單的先等它 */
  const restoring = useRef<ReturnType<typeof restore>>();

  /* ── 設定 ── */

  const changeSettings = (patch: Partial<Settings>) => {
    const next = { ...liveSettings.current, ...patch };
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // 存不進去就只在這次生效
    }
  };

  const changeQuality = (quality: MusicQuality) => {
    const before = liveSettings.current.quality;
    if (quality === before) return;
    changeSettings({ quality });
    const current = liveSong.current;
    if (current) oldQuality.current ??= before;
    if (current && livePlaying.current) {
      load(current, position());
      return;
    }
    if (current) park(current, position());
    toast(`已換成${qualityLabel(quality)}`);
  };

  const sleep = useSleepTimer(() => {
    if (!livePlaying.current) return;
    pause();
    toast('定時時間到，已經暫停');
  });

  const download = () => {
    if (!song) return;
    const url = proxied()
      ? streamUrl(song, settings.quality)
      : audioRef.current?.getAttribute('src');
    if (!url) {
      toast('先播這首歌，才能下載');
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = `${song.name} - ${song.artist}.mp3`;
    document.body.append(link);
    link.click();
    link.remove();
    toast(`開始下載「${song.name}」`);
  };

  /* ── 跟瀏覽器、別的頁面、別的聲音接起來 ── */

  /** 鎖定畫面、耳機的按鍵現在歸音樂管 */
  const [inCharge, setInCharge] = useState(false);

  /** 收掉小播放列，鎖定畫面上的歌名也拿掉 */
  const putAway = () => {
    setInCharge(false);
    setDocked(false);
    saveFlag(DOCK_KEY, false);
  };

  const openPlayer = () => {
    const current = liveSong.current;
    if (!current) return;
    setNowOpen(true);
    if (askedFor.current !== songKey(current)) void readInfo(current);
  };

  const engine: MusicEngine = {
    playSong,
    playList,
    playLater,
    playAt: (at: number) => {
      const picked = liveQueue.current[at];
      if (picked) playSong(picked);
    },
    resume,
    collect: setCollecting,
    openPlayer,
    openQueue: () => setPanel('queue'),
  };
  // 只掛一次的監聽要用到現在的播放清單和設定，從這裡拿
  const live = { ...engine, pause, skip, restore, saveProgress, tellRoom };
  const latest = useRef(live);
  latest.current = live;

  useEffect(() => {
    restoring.current = latest.current.restore();
    // 不等清單讀完就接上：按下去的當下沒出聲，手機會擋
    return connectMusic(() => latest.current);
  }, []);

  // 重新整理、關分頁：不在這時存，最後這段就不見了。停著沒動就不寫，免得蓋掉別台裝置的進度
  useEffect(() => {
    const onLeave = () => {
      if (unsaved.current) latest.current.saveProgress(true);
    };
    // 手機切走後常常直接被關掉，等不到 pagehide
    const onHide = () => {
      if (document.visibilityState === 'hidden') onLeave();
    };
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);
  useEffect(
    () =>
      publishMusic({
        ready,
        song,
        playing,
        loading: playing && buffering,
        queue,
        index,
      }),
    [buffering, index, playing, queue, ready, song]
  );

  // 一次只有一個聲音：別的影片、聲音開始播就讓開。靜音的預覽不算，取消靜音才算
  useEffect(() => {
    const giveWay = () => {
      latest.current.pause();
      setInCharge(false);
    };
    const listen = ({ target }: Event) => {
      if (!(target instanceof HTMLMediaElement)) return;
      if (target === audioRef.current || target.paused) return;
      if (!target.muted && target.volume) giveWay();
    };
    document.addEventListener('play', listen, true);
    document.addEventListener('volumechange', listen, true);
    const stopListening = onMediaFocusLost('music', giveWay);
    return () => {
      document.removeEventListener('play', listen, true);
      document.removeEventListener('volumechange', listen, true);
      stopListening();
    };
  }, [audioRef]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = settings.volume / 100;
  }, [audioRef, settings.volume]);

  // 鎖定畫面、耳機線控、CarPlay。有上一首／下一首，iPhone 才會顯示切歌鈕而不是 ±15 秒。
  // 規格沒有歌詞欄位，所以那裡看不到歌詞
  useEffect(() => {
    if (!inCharge || !('mediaSession' in navigator)) return undefined;
    const session = navigator.mediaSession;
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => latest.current.resume()],
      ['pause', () => latest.current.pause()],
      ['previoustrack', () => latest.current.skip(-1)],
      ['nexttrack', () => latest.current.skip(1)],
    ];
    const setHandler = (
      action: MediaSessionAction,
      run: (() => void) | null
    ) => {
      try {
        session.setActionHandler(action, run);
      } catch {
        // 這個瀏覽器沒有這顆鍵
      }
    };
    handlers.forEach(([action, run]) => setHandler(action, run));
    return () => {
      handlers.forEach(([action]) => setHandler(action, null));
      session.metadata = null;
      session.playbackState = 'none';
    };
  }, [inCharge]);
  useEffect(() => {
    if (!inCharge || !song || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.name,
      artist: song.artist,
      album: song.album || '',
      artwork: song.pic ? [{ src: song.pic }] : [],
    });
  }, [inCharge, song]);
  useEffect(() => {
    if (!inCharge || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [inCharge, playing]);

  useEffect(() => {
    if (hosting && song) latest.current.tellRoom('updateMusicState');
  }, [hosting, queue, settings.playMode, settings.quality, song]);
  useEffect(() => {
    if (!hosting || !playing) return undefined;
    const timer = window.setInterval(
      () => latest.current.tellRoom('updateMusicState'),
      5000
    );
    return () => window.clearInterval(timer);
  }, [hosting, playing]);

  const events: AudioHTMLAttributes<HTMLAudioElement> = {
    onPlay: ({ currentTarget: audio }) => {
      // 剛按播放又馬上按暫停，這個通知會晚到
      if (audio.paused) return;
      if (!livePlaying.current) setPlaying(true);
      // 來電結束後系統會自己播回來，沒有經過 begin
      sound.wake();
      claimMediaFocus('music');
      setInCharge(true);
      setDocked(true);
      saveFlag(DOCK_KEY, true);
    },
    onPause: ({ currentTarget: audio }) => {
      // 換歌、播完、出錯也會有這個事件，那些另外處理
      if (audio.paused && !audio.ended && !audio.error && livePlaying.current) {
        settle();
      }
    },
    onLoadedMetadata: ({ currentTarget: audio }) => {
      const at = resumeAt.current;
      resumeAt.current = 0;
      if (at) audio.currentTime = within(at);
    },
    onTimeUpdate: ({ currentTarget: audio }) => {
      if (resumeAt.current || !audio.getAttribute('src')) return;
      publishMusicTime(audio.currentTime, duration());
      if (!livePlaying.current) return;
      unsaved.current = true;
      if (Date.now() - savedAt.current > 20000) saveProgress();
    },
    onDurationChange: () => publishMusicTime(position(), duration()),
    onWaiting: () => setBuffering(true),
    onCanPlay: () => {
      setBuffering(false);
      if (!oldQuality.current) return;
      oldQuality.current = null;
      toast(`已換成${qualityLabel(settings.quality)}`);
    },
    onPlaying: () => setBuffering(false),
    onEnded: handleEnded,
    onError: ({ currentTarget: audio }) => {
      if (!audio.getAttribute('src')) return;
      if (audio.error?.code === MediaError.MEDIA_ERR_ABORTED) return;
      fail();
    },
  };

  const control: MusicControl = {
    ...sound,
    song,
    playing,
    loading: playing && buffering,
    failed,
    queue,
    index,
    lost,
    lyrics,
    settings,
    spectrum,
    sleepLeft: sleep.left,
    docked,
    nowOpen,
    panel,
    collecting,
    toggle: playing ? pause : resume,
    skip,
    seek,
    retryQueue: () => {
      restoring.current = restore();
    },
    move,
    remove,
    playAt: engine.playAt,
    clear,
    changeQuality,
    changeSettings,
    setSpectrum: (on) => {
      setSpectrum(on);
      saveFlag(SPECTRUM_KEY, on);
    },
    startSleep: (minutes) => {
      sleep.start(minutes);
      toast(`${minutesText(minutes)}後停止播放`);
    },
    cancelSleep: () => {
      sleep.cancel();
      toast('定時取消了，會一直播下去');
    },
    download,
    close: () => {
      pause();
      putAway();
    },
    openPlayer,
    closePlayer: () => setNowOpen(false),
    openPanel: setPanel,
    closePanel: () => setPanel(null),
    collect: setCollecting,
  };

  return [control, events];
}
