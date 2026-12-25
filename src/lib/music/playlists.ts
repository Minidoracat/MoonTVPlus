'use client';

import { useEffect } from 'react';

import { callMusic } from './browse';
import { useMusicData } from './use-music-data';

export interface UserPlaylist {
  id: string;
  name: string;
  description?: string;
  cover?: string;
  song_count?: number;
}

/** 伺服器存的一首歌，移除後復原要整份送回去 */
export interface SavedSong {
  source: string;
  songId: string;
  songmid?: string;
  name: string;
  artist: string;
  album?: string;
  cover?: string;
  durationSec?: number;
  durationText?: string;
}

const CHANGED = 'music:playlists-changed';

/** 改自己的歌單，改好了開著的頁面和面板會各自重讀。沒成功就丟錯，訊息可以直接給人看 */
export async function changePlaylists(
  method: 'POST' | 'DELETE',
  path: string,
  body?: unknown
) {
  await callMusic(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  window.dispatchEvent(new Event(CHANGED));
}

function useFresh<T, Raw>(path: string | null, pick: (data: Raw) => T) {
  const result = useMusicData(path, pick);
  const { reload } = result;
  useEffect(() => {
    const update = () => void reload();
    window.addEventListener(CHANGED, update);
    return () => window.removeEventListener(CHANGED, update);
  }, [reload]);
  return result;
}

const pickPlaylists = (data: { playlists?: UserPlaylist[] }) =>
  data.playlists ?? [];
const pickSongs = (data: { songs?: SavedSong[] }) => data.songs ?? [];

export const usePlaylists = (open = true) =>
  useFresh(open ? 'playlists' : null, pickPlaylists);

export const usePlaylistSongs = (id: string) =>
  useFresh(`playlists/${id}/songs`, pickSongs);
