'use client';

import clsx from 'clsx';
import {
  Download,
  Ellipsis,
  Headphones,
  Heart,
  ListMusic,
  MicVocal,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import { type MouseEvent, useEffect, useRef, useState } from 'react';

import { useLayer } from '@/lib/layers';
import { sourceName } from '@/lib/music/browse';
import { useMusicTimeAs } from '@/lib/music/now-playing';
import type { Song } from '@/lib/music/types';
import { useOverlayFocus } from '@/hooks/useOverlayFocus';

import PageLayout from '@/components/PageLayout';
import { Btn, Note, Tool } from '@/components/ui';

import { Lyrics, ModeButton, RoundButton, Seek, Volume } from './controls';
import { type LyricLine, lineAt, minutesText } from './logic';
import { type MusicControl, qualityLabel } from './useMusicEngine';
import { Sleeve } from '../Sleeve';

/** 手機：封面下面放現在唱的這句和下一句，按了看整首 */
function TwoLines({
  lines,
  onOpen,
}: {
  lines: LyricLine[];
  onOpen: () => void;
}) {
  const at = useMusicTimeAs((time) => Math.max(0, lineAt(lines, time)));
  const words = (line?: LyricLine) => line?.text || line?.translation;
  return (
    <button type='button' className='ui-mu-ln' onClick={onOpen}>
      <b>{words(lines[at])}</b>
      <small>{words(lines[at + 1])}</small>
    </button>
  );
}

const BARS = 36;

/** 音譜圖：直接改長條的高度，不經過 React，一秒要畫六十次 */
function Spectrum({
  analyser,
  playing,
}: {
  analyser?: AnalyserNode;
  playing: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bars = Array.from(box.current?.children ?? []) as HTMLElement[];
    if (!analyser || !playing) return undefined;
    const levels = new Uint8Array(analyser.frequencyBinCount);
    // 最高的那幾段幾乎沒有聲音，不畫
    const width = Math.floor((levels.length * 0.7) / BARS);
    let frame = 0;
    const draw = () => {
      analyser.getByteFrequencyData(levels);
      bars.forEach((bar, index) => {
        let sum = 0;
        for (let at = index * width; at < (index + 1) * width; at += 1) {
          sum += levels[at];
        }
        // 高音本來就比較小聲，越右邊放越大才看得出在動
        const level = (sum / width / 255) * (1 + (index / BARS) * 0.85);
        bar.style.setProperty('--h', `${Math.min(100, 6 + level * 94)}%`);
      });
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      bars.forEach((bar) => bar.style.setProperty('--h', '6%'));
    };
  }, [analyser, playing]);

  return (
    <div ref={box} className='ui-mu-sp' role='img' aria-label='音譜圖'>
      {Array.from({ length: BARS }, (_, index) => (
        <i key={index} />
      ))}
    </div>
  );
}

/** 播放頁：蓋住整個畫面，按返回收起來，歌繼續播 */
export function MusicNow({
  music,
  song,
  onFloat,
}: {
  music: MusicControl;
  song: Song;
  /** 浮動歌詞；瀏覽器沒有這個功能就不給 */
  onFloat?: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const [showLyrics, setShowLyrics] = useState(false);
  useLayer(true, music.closePlayer);
  useOverlayFocus(true, layer, { modal: true });

  const { failed, lyrics, playing, settings } = music;
  const none = failed || lyrics?.length === 0;
  const lyricsOn = showLyrics && !none;

  // 外框的「返回」是連結；這裡沒有換頁，收起來就好
  const handleLink = (event: MouseEvent) => {
    const link = (event.target as HTMLElement).closest('a');
    if (!link || event.metaKey || event.ctrlKey) return;
    if (link.hash === '#close') {
      event.preventDefault();
      event.stopPropagation();
    }
    // 等連結自己處理完再收，先收掉的話連結不見了就不會換頁
    window.setTimeout(music.closePlayer);
  };

  return (
    <div
      ref={layer}
      className='ui-mu-full'
      role='dialog'
      aria-modal
      aria-label='正在播放'
      onClickCapture={handleLink}
    >
      <PageLayout
        className={clsx(
          'ui-mu ui-mu-now',
          lyricsOn && 'ui-mu-lyv',
          none && 'ui-mu-nl',
          failed && 'ui-mu-er',
          music.spectrum && 'ui-mu-spn'
        )}
        nav='none'
        title='正在播放'
        back={`${pathname}#close`}
        zone={null}
        find='/music/search'
        placeholder='找歌、歌手、專輯'
        active='music'
      >
        <div className='ui-mu-p' data-playing={playing || undefined}>
          <div className='ui-mu-pl'>
            <Sleeve className='ui-mu-ot ui-mu-cv' src={song.pic}>
              {!none && (
                <button
                  type='button'
                  className='ui-mu-cb ui-mu-mo'
                  aria-label='看歌詞'
                  onClick={() => setShowLyrics(true)}
                />
              )}
            </Sleeve>
            <div className='ui-mu-ti'>
              {lyricsOn && (
                <Sleeve className='ui-mu-ot ui-mu-mo' src={song.pic} />
              )}
              <div>
                <h1 title={song.name}>{song.name}</h1>
                <p className='ui-dim'>
                  {[song.artist, sourceName(song.platform)].join('　')}
                  {music.sleepLeft > 0 && (
                    <>
                      {'　'}
                      <span className='ui-num'>
                        {minutesText(music.sleepLeft)}
                      </span>
                      後停
                    </>
                  )}
                </p>
              </div>
            </div>
            {failed && (
              <Note
                kind='bad'
                title='這首歌現在播不出來'
                acts={
                  <>
                    {music.queue.length > 1 && (
                      <Btn onClick={() => music.skip(1)}>播下一首</Btn>
                    )}
                    <Btn icon={RefreshCw} onClick={music.toggle}>
                      再試一次
                    </Btn>
                  </>
                }
              >
                暫時取不到音檔。換一首，或稍後再試。
              </Note>
            )}
            {!failed && lyrics?.length === 0 && (
              <p className='ui-mu-ln ui-dim'>讀不到歌詞，也可能是純音樂。</p>
            )}
            {!failed && !lyrics && (
              <p className='ui-mu-ln ui-dim' role='status'>
                正在讀取歌詞…
              </p>
            )}
            {!none && !lyricsOn && lyrics && (
              <TwoLines lines={lyrics} onOpen={() => setShowLyrics(true)} />
            )}
            {music.spectrum && (
              <Spectrum analyser={music.analyser} playing={playing} />
            )}
            <Seek music={music} />
            <div className='ui-mu-cl'>
              <ModeButton music={music} className='ui-mu-ci' />
              <RoundButton
                icon={SkipBack}
                label='上一首'
                onClick={() => music.skip(-1)}
              />
              <RoundButton
                icon={playing ? Pause : Play}
                label={playing ? '暫停' : '播放'}
                className='ui-mu-big'
                onClick={music.toggle}
              />
              <RoundButton
                icon={SkipForward}
                label='下一首'
                onClick={() => music.skip(1)}
              />
              <button
                type='button'
                className='ui-mu-ci'
                aria-haspopup='dialog'
                onClick={() => music.openPanel('queue')}
              >
                <ListMusic className='ui-ic' aria-hidden />
                <span>播放清單</span>
              </button>
            </div>
            <div className='ui-tools'>
              <Tool
                icon={MicVocal}
                className='ui-mu-mo'
                on={lyricsOn}
                disabled={none}
                onClick={() => setShowLyrics(!showLyrics)}
              >
                歌詞
              </Tool>
              <Tool icon={Heart} onClick={() => music.collect(song)}>
                收藏
              </Tool>
              <Tool
                icon={Headphones}
                aria-label={`音質：${qualityLabel(settings.quality)}`}
                onClick={() => music.openPanel('quality')}
              >
                {qualityLabel(settings.quality)}
              </Tool>
              <Tool
                icon={Download}
                className='ui-mu-d'
                onClick={music.download}
              >
                下載
              </Tool>
              <Tool icon={Ellipsis} onClick={() => music.openPanel('more')}>
                更多
              </Tool>
            </div>
            <div className='ui-mu-d'>
              <Volume music={music} />
            </div>
          </div>
          <section className='ui-mu-ly' aria-label='歌詞'>
            <div className='ui-mu-lh'>
              <h2>歌詞</h2>
              {onFloat && (
                <Btn
                  kind='q'
                  icon={PictureInPicture2}
                  className='ui-mu-d'
                  onClick={onFloat}
                >
                  浮動歌詞
                </Btn>
              )}
            </div>
            {lyrics ? (
              <Lyrics lines={lyrics} shown={lyricsOn} onSeek={music.seek} />
            ) : (
              <p className='ui-dim' role='status'>
                正在讀取歌詞…
              </p>
            )}
          </section>
        </div>
      </PageLayout>
    </div>
  );
}
