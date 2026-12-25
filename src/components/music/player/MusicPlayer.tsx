'use client';

import { usePathname } from 'next/navigation';
import { useRef } from 'react';

import '@/styles/ui/music.css';

import AddToPlaylistModal from '@/components/AddToPlaylistModal';
import { LyricsPiPWindow, useLyricsWindow } from '@/components/LyricsPiPWindow';
import { toast } from '@/components/ui';

import { MusicDock } from './MusicDock';
import { MusicNow } from './MusicNow';
import { MusicQueue } from './MusicQueue';
import { MorePanel, QualityPanel, SleepPanel } from './panels';
import { SoundPanel } from './SoundPanel';
import { useMusicEngine } from './useMusicEngine';

/** 播放器本體。掛在根層，換頁不會拆掉，歌才不會斷 */
export default function MusicPlayer() {
  const audio = useRef<HTMLAudioElement>(null);
  const [music, events] = useMusicEngine(audio);
  const floating = useLyricsWindow();
  const inMusic = usePathname().startsWith('/music');
  const { song, panel, lyrics } = music;

  return (
    <>
      <audio ref={audio} preload='auto' {...events} />
      {song && (inMusic || music.docked) && (
        <MusicDock music={music} song={song} closable={!inMusic} />
      )}
      {song && music.nowOpen && (
        <MusicNow music={music} song={song} onFloat={floating.open} />
      )}
      {song && panel === 'more' && (
        <MorePanel
          music={music}
          song={song}
          effects={window.RUNTIME_CONFIG?.MUSIC_PROXY_ENABLED !== false}
        />
      )}
      {panel === 'quality' && <QualityPanel music={music} />}
      {panel === 'sleep' && <SleepPanel music={music} />}
      {panel === 'sound' && <SoundPanel music={music} />}
      {panel === 'queue' && <MusicQueue music={music} />}
      <AddToPlaylistModal
        song={music.collecting}
        isOpen={!!music.collecting}
        onClose={() => music.collect(null)}
        onSuccess={() => toast('已收藏到歌單')}
        onError={(message) => toast(message, { bad: true })}
      />
      {song && floating.win && (
        <LyricsPiPWindow
          win={floating.win}
          song={song}
          lines={lyrics}
          onSeek={music.seek}
        />
      )}
    </>
  );
}
