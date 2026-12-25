'use client';

import type { Song } from './types';

export interface MusicEngine {
  playSong: (song: Song) => void;
  playList: (songs: Song[], title?: string) => void;
  playLater: (song: Song) => void;
  playAt: (index: number) => void;
  resume: () => void;
  collect: (song: Song) => void;
  openPlayer: () => void;
  openQueue: () => void;
}

type Run = (engine: MusicEngine) => void;

/** 播放器是用到才載入的：還沒好之前按的先排著，好了再做 */
let engine: (() => MusicEngine) | null = null;
let wake: () => void = () => undefined;
let waiting: { run: Run; plays: boolean }[] = [];

const send = (run: Run, plays = false) => {
  if (engine) {
    run(engine());
    return;
  }
  // 還沒好就連按好幾首：只播最後按的，前面的不算
  if (plays) waiting = waiting.filter((item) => !item.plays);
  waiting.push({ run, plays });
  wake();
};

/** 只給播放器呼叫：接上之後開始收動作。每次都問 current，拿到的才是最新的播放清單 */
export const connectMusic = (current: () => MusicEngine) => {
  engine = current;
  waiting.splice(0).forEach(({ run }) => run(current()));
  return () => {
    engine = null;
  };
};

/** 只給 MusicHost 呼叫：有人要用播放器，還沒載入就去載 */
export const onMusicWanted = (load: () => void) => {
  wake = load;
  if (waiting.length) load();
};

/** 只給 MusicHost 呼叫：播放器沒載成，排著的都不算。之後載好了，才不會突然播起先前按的歌 */
export const dropWaiting = () => {
  waiting = [];
};

/** 播這一首；不在播放清單就排到最後面 */
export const playMusicSong = (song: Song) =>
  send((to) => to.playSong(song), true);

/** 從第一首播整份，換掉原本的播放清單（下方提示可以復原） */
export const playMusicList = (songs: Song[], title?: string) =>
  send((to) => to.playList(songs, title), true);

/** 排到播放清單最後面（下方提示可以復原） */
export const playMusicLater = (song: Song) => send((to) => to.playLater(song));

/** 播放清單的第幾首，從 0 開始 */
export const playMusicAt = (index: number) =>
  send((to) => to.playAt(index), true);

/** 接著播上次停下來的那首；已經在播就不動 */
export const resumeMusic = () => send((to) => to.resume(), true);

/** 打開「收藏到歌單」 */
export const addMusicSongToPlaylist = (song: Song) =>
  send((to) => to.collect(song));

export const openMusicPlayer = () => send((to) => to.openPlayer());

export const openMusicQueue = () => send((to) => to.openQueue());
