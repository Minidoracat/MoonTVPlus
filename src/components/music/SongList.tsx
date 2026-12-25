'use client';

import clsx from 'clsx';
import { AudioLines, Ellipsis, Heart, ListPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import {
  addMusicSongToPlaylist,
  playMusicLater,
  playMusicSong,
} from '@/lib/music/actions';
import { songTime, sourceName } from '@/lib/music/browse';
import { songKey, useMusic } from '@/lib/music/now-playing';
import type { Song } from '@/lib/music/types';

import { Kv, Li, List, Sheet } from '@/components/ui';

import { Cover } from './Sleeve';

/** 歌曲列：按整列就播，其他動作都在「更多」 */
export default function SongList({
  songs,
  extra,
  onPlay = playMusicSong,
  onRemove,
}: {
  songs: Song[];
  /** 電腦多一欄：找歌時看專輯，自己的歌單混了好幾個來源就看來源 */
  extra?: 'album' | 'source';
  onPlay?: (song: Song, index: number) => void;
  /** 自己的歌單才有「從這個歌單移除」 */
  onRemove?: (song: Song) => void;
}) {
  const { song: current, playing } = useMusic();
  const now = songKey(current);
  const [picked, setPicked] = useState<Song | null>(null);
  const close = () => setPicked(null);

  return (
    <>
      <div className='ui-list'>
        {songs.map((song, index) => {
          const on = now !== null && now === songKey(song);
          const time = on ? (playing ? '播放中' : '暫停中') : songTime(song);
          return (
            <div
              key={`${songKey(song)}-${index}`}
              className={clsx('ui-mu-r', on && 'ui-on')}
            >
              <button
                type='button'
                className='ui-mu-a'
                aria-current={on || undefined}
                onClick={() => onPlay(song, index)}
              >
                <span
                  className={clsx('ui-mu-n ui-num', index < 3 && 'ui-mu-1')}
                >
                  {on ? <AudioLines className='ui-ic' aria-hidden /> : index + 1}
                </span>
                <Cover src={song.pic} />
                <span className='ui-mu-t'>
                  <b>{song.name}</b>
                  <small>
                    {song.artist}
                    {time && (
                      <>
                        {'　'}
                        <span className='ui-num'>{time}</span>
                      </>
                    )}
                  </small>
                </span>
                <span className='ui-mu-ar'>{song.artist}</span>
                {extra && (
                  <span className='ui-mu-al'>
                    {extra === 'album' ? song.album : sourceName(song.platform)}
                  </span>
                )}
                <span className='ui-mu-l ui-num'>{time}</span>
              </button>
              <button
                type='button'
                className='ui-mu-m'
                aria-label={`${song.name}的更多動作`}
                aria-haspopup='dialog'
                onClick={() => setPicked(song)}
              >
                <Ellipsis className='ui-ic' aria-hidden />
                <span>更多</span>
              </button>
            </div>
          );
        })}
      </div>
      {picked && (
        <Sheet open onClose={close} title={picked.name} sub={picked.artist}>
          <List>
            <Li
              icon={Heart}
              name={onRemove ? '收藏到別的歌單' : '收藏到歌單'}
              onClick={() => {
                close();
                addMusicSongToPlaylist(picked);
              }}
            />
            <Li
              icon={ListPlus}
              name='稍後播放'
              sub='排到播放清單最後面'
              right={false}
              onClick={() => {
                close();
                playMusicLater(picked);
              }}
            />
            {onRemove && (
              <Li
                icon={Trash2}
                className='ui-mu-rm'
                name='從這個歌單移除'
                right={false}
                onClick={() => {
                  close();
                  onRemove(picked);
                }}
              />
            )}
          </List>
          <div className='ui-mu-kv'>
            <Kv
              rows={[
                ['專輯', picked.album],
                ['長度', songTime(picked)],
                ['來源', sourceName(picked.platform)],
              ]}
            />
          </div>
        </Sheet>
      )}
    </>
  );
}

/** 歌曲列的灰底 */
export function SongSkel({ count = 10 }: { count?: number }) {
  return (
    <div className='ui-list' role='status' aria-label='載入中'>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className='ui-mu-r ui-sk'>
          <span className='ui-mu-a'>
            <span className='ui-mu-n' />
            <span className='ui-im ui-s' />
            <span className='ui-mu-t ui-tx'>
              <i />
              <i />
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
