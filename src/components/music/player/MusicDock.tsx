'use client';

import {
  Heart,
  ListMusic,
  MicVocal,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';

import { useMusicTime } from '@/lib/music/now-playing';
import type { Song } from '@/lib/music/types';

import { Bar, Btn } from '@/components/ui';

import { ModeButton, RoundButton, Seek, Volume } from './controls';
import type { MusicControl } from './useMusicEngine';
import { Sleeve } from '../Sleeve';

/** 手機最上面那條細細的進度 */
function ThinBar() {
  const { time, duration } = useMusicTime();
  return <Bar value={duration ? time / duration : 0} label='播放進度' />;
}

function Subtitle({ music, song }: { music: MusicControl; song: Song }) {
  if (music.failed) {
    return (
      <small className='ui-mu-bad' role='status'>
        播不出來，按這裡看怎麼辦
      </small>
    );
  }
  return music.loading ? (
    <small role='status'>正在載入這首歌…</small>
  ) : (
    <small>{song.artist}</small>
  );
}

/** 小播放列。離開音樂頁還留在下面，按關閉才停 */
export function MusicDock({
  music,
  song,
  closable,
}: {
  music: MusicControl;
  song: Song;
  closable: boolean;
}) {
  const dock = useRef<HTMLDivElement>(null);

  // 每一頁最下面都要空出這個高度，最後一列才不會被擋住
  useEffect(() => {
    const root = document.documentElement.style;
    const watch = new ResizeObserver(() =>
      root.setProperty('--dock-h', `${dock.current?.offsetHeight ?? 0}px`)
    );
    if (dock.current) watch.observe(dock.current);
    return () => {
      watch.disconnect();
      root.setProperty('--dock-h', '0px');
    };
  }, []);

  return (
    <div
      ref={dock}
      className='ui ui-mu-dock'
      role='region'
      aria-label='小播放列'
      data-playing={music.playing || undefined}
    >
      <ThinBar />
      <button
        type='button'
        className='ui-mu-dn'
        aria-haspopup='dialog'
        onClick={music.openPlayer}
      >
        <Sleeve className='ui-mu-ot' src={song.pic} />
        <span className='ui-mu-t'>
          <b>{song.name}</b>
          <Subtitle music={music} song={song} />
        </span>
      </button>
      <div className='ui-mu-dc'>
        <div>
          <ModeButton music={music} className='ui-btn ui-q ui-mu-x' />
          <RoundButton
            icon={SkipBack}
            label='上一首'
            className='ui-mu-d'
            onClick={() => music.skip(-1)}
          />
          <RoundButton
            icon={music.playing ? Pause : Play}
            label={music.playing ? '暫停' : '播放'}
            className='ui-mu-pp'
            onClick={music.toggle}
          />
          <RoundButton
            icon={SkipForward}
            label='下一首'
            onClick={() => music.skip(1)}
          />
          <Btn
            kind='q'
            icon={Heart}
            className='ui-mu-x'
            onClick={() => music.collect(song)}
          >
            收藏
          </Btn>
        </div>
        <Seek music={music} />
      </div>
      <div className='ui-mu-dx'>
        <Btn kind='q' icon={MicVocal} onClick={music.openPlayer}>
          歌詞
        </Btn>
        <Btn kind='q' icon={ListMusic} onClick={() => music.openPanel('queue')}>
          播放清單
        </Btn>
        <Volume music={music} />
      </div>
      {closable && (
        <RoundButton icon={X} label='停止播放並關閉' onClick={music.close} />
      )}
    </div>
  );
}
