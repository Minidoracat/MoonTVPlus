'use client';

import { Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import '@/styles/ui/music.css';

import {
  type UserPlaylist,
  changePlaylists,
  usePlaylists,
} from '@/lib/music/playlists';
import type { Song } from '@/lib/music/types';

import NewPlaylist from '@/components/music/NewPlaylist';
import { Sleeve } from '@/components/music/Sleeve';
import { Btn, Li, List, Sheet } from '@/components/ui';

/** 收藏到歌單。沒有合適的可以當場新增，建好直接出現在清單裡 */
export default function AddToPlaylistModal({
  song,
  isOpen,
  onClose,
  onSuccess,
  onError,
}: {
  song: Song | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onError?: (message: string) => void;
}) {
  const [making, setMaking] = useState(false);
  const [adding, setAdding] = useState('');
  const { data, error, reload } = usePlaylists(isOpen);
  if (!isOpen || !song) return null;

  const add = async (playlist: UserPlaylist) => {
    if (adding) return;
    setAdding(playlist.id);
    try {
      await changePlaylists('POST', `playlists/${playlist.id}/songs`, {
        song: {
          source: song.platform,
          songId: song.id,
          songmid: song.songmid,
          name: song.name,
          artist: song.artist,
          album: song.album,
          cover: song.pic,
          durationSec: song.duration || 0,
          durationText: song.durationText,
        },
      });
      onSuccess?.();
      onClose();
    } catch (reason) {
      onError?.((reason as Error).message);
    }
    setAdding('');
  };

  if (making) return <NewPlaylist onClose={() => setMaking(false)} />;

  return (
    <Sheet
      open
      onClose={onClose}
      title='收藏到歌單'
      sub={[song.name, song.artist].filter(Boolean).join('　')}
    >
      <List>
        <Li icon={Plus} name='新增歌單' onClick={() => setMaking(true)} />
        {data?.map((playlist) => (
          <Li
            key={playlist.id}
            thumb={<Sleeve src={playlist.cover} />}
            name={playlist.name}
            sub={
              <>
                <span className='ui-num'>{playlist.song_count ?? 0}</span> 首
              </>
            }
            right={
              <span className='ui-mu-ad'>
                {adding !== playlist.id && (
                  <Plus className='ui-ic' aria-hidden />
                )}
                {adding === playlist.id ? '加入中…' : '加入'}
              </span>
            }
            disabled={!!adding}
            onClick={() => void add(playlist)}
          />
        ))}
      </List>
      {error ? (
        <div className='ui-mu-gap' role='alert'>
          <p className='ui-dim'>你的歌單暫時讀不到。</p>
          <Btn icon={RefreshCw} onClick={() => void reload()}>
            再試一次
          </Btn>
        </div>
      ) : (
        !data?.length && (
          <p className='ui-dim ui-mu-gap' role='status'>
            {data ? '還沒有歌單，先新增一個。' : '讀取中…'}
          </p>
        )
      )}
    </Sheet>
  );
}
