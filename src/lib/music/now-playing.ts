'use client';

import { useSyncExternalStore } from 'react';

import { normalizeSource } from '@/lib/music/shared';

import type { Song } from './types';

/**
 * 播放器（MusicPlayer）現在的狀態，任何一頁都讀得到。
 * 播放器是用到才載入的，還沒載入時就是下面這份空的。
 */
export interface MusicState {
  /** 上次的播放清單讀完了；false 就先放灰底 */
  ready: boolean;
  /** 目前這首，包含上次停著、還沒按播放的 */
  song: Song | null;
  playing: boolean;
  /** 正在找音檔 */
  loading: boolean;
  queue: Song[];
  /** 目前這首在清單的第幾個；不在清單裡是 -1 */
  index: number;
}

const EMPTY: MusicState = {
  ready: false,
  song: null,
  playing: false,
  loading: false,
  queue: [],
  index: -1,
};
const START = { time: 0, duration: 0 };

let state = EMPTY;
let clock = START;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const notify = () => listeners.forEach((listener) => listener());

/** 只給播放器呼叫 */
export const publishMusic = (next: MusicState) => {
  state = next;
  notify();
};

/** 只給播放器呼叫 */
export const publishMusicTime = (time: number, duration: number) => {
  if (time === clock.time && duration === clock.duration) return;
  clock = { time, duration };
  notify();
};

export const useMusic = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY
  );

/** 播到第幾秒、總共幾秒。每秒變好幾次，只在畫進度的小元件裡用 */
export const useMusicTime = () =>
  useSyncExternalStore(
    subscribe,
    () => clock,
    () => START
  );

/** 從播放時間算出來的數字，例如第幾句歌詞；數字變了才重畫 */
export const useMusicTimeAs = (read: (time: number) => number) =>
  useSyncExternalStore(
    subscribe,
    () => read(clock.time),
    () => read(0)
  );

/** 一首歌的身分：不同介面回來的同一首，這個值一樣 */
export const songKey = (
  song: { platform?: string; id?: string | number } | null | undefined
) => (song?.id ? `${normalizeSource(song.platform)}:${song.id}` : null);
