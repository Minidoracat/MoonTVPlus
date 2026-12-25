'use client';

import clsx from 'clsx';
import { type LucideIcon, Repeat, Repeat1, Shuffle } from 'lucide-react';
import { type CSSProperties, useEffect, useRef } from 'react';

import { clock } from '@/lib/music/browse';
import { useMusicTime, useMusicTimeAs } from '@/lib/music/now-playing';

import { type LyricLine, type PlayMode, lineAt } from './logic';
import type { MusicControl } from './useMusicEngine';

export const MODES: { value: PlayMode; label: string; icon: LucideIcon }[] = [
  { value: 'loop', label: '列表循環', icon: Repeat },
  { value: 'single', label: '單曲循環', icon: Repeat1 },
  { value: 'random', label: '隨機播放', icon: Shuffle },
];

/** 按一下換下一種循環。播放清單裡也能直接三選一 */
export function ModeButton({
  music,
  className,
}: {
  music: MusicControl;
  className: string;
}) {
  const at = MODES.findIndex(({ value }) => value === music.settings.playMode);
  const { icon: Icon, label } = MODES[Math.max(at, 0)];
  const next = MODES[(at + 1) % MODES.length];
  return (
    <button
      type='button'
      className={className}
      aria-label={`${label}，按一下換成${next.label}`}
      onClick={() => music.changeSettings({ playMode: next.value })}
    >
      <Icon className='ui-ic' aria-hidden />
      <span>{label}</span>
    </button>
  );
}

/** 只有圖示的圓按鈕：上一首、播放、下一首 */
export function RoundButton({
  icon: Icon,
  label,
  className,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      className={clsx('ui-mu-b', className)}
      aria-label={label}
      onClick={onClick}
    >
      <Icon className='ui-ic ui-f' aria-hidden />
    </button>
  );
}

const fill = (part: number) =>
  ({ '--p': `${Math.min(100, Math.max(0, part * 100))}%` } as CSSProperties);

/** 進度條和兩邊的時間 */
export function Seek({ music }: { music: MusicControl }) {
  const { time, duration } = useMusicTime();
  const known = duration > 0;
  return (
    <div className='ui-rg ui-mu-seek'>
      <input
        type='range'
        aria-label='播放進度'
        aria-valuetext={`${clock(time)}，共 ${clock(duration)}`}
        min={0}
        max={Math.max(1, Math.floor(duration))}
        value={Math.floor(time)}
        disabled={!known || music.failed}
        style={fill(known ? time / duration : 0)}
        onChange={(event) => music.seek(Number(event.target.value))}
      />
      <span className='ui-num'>
        <span>
          {clock(time)}
          {music.loading && '　緩衝中'}
        </span>
        <span>{known ? clock(duration) : '-:--'}</span>
      </span>
    </div>
  );
}

// iPhone 的音量只能用機身按鍵調，網頁設了沒用，放了只會讓人以為壞掉
const canSetVolume = (() => {
  const probe = document.createElement('audio');
  probe.volume = 0.5;
  return probe.volume === 0.5;
})();

export function Volume({ music }: { music: MusicControl }) {
  const { volume } = music.settings;
  if (!canSetVolume) return null;
  return (
    <label className='ui-rg ui-mu-vol'>
      <span>音量</span>
      <input
        type='range'
        aria-valuetext={`${volume}%`}
        min={0}
        max={100}
        value={volume}
        style={fill(volume / 100)}
        onChange={(event) =>
          music.changeSettings({ volume: Number(event.target.value) })
        }
      />
    </label>
  );
}

/** 一句一句的歌詞，唱到哪句捲到哪句；按哪一句就跳到哪一句 */
export function Lyrics({
  lines,
  shown = true,
  onSeek,
}: {
  lines: LyricLine[];
  /** 手機按「歌詞」才看得到，看得到的當下要捲到現在這句 */
  shown?: boolean;
  onSeek: (time: number) => void;
}) {
  const at = useMusicTimeAs((time) => lineAt(lines, time));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = box.current;
    const line = list?.children[Math.max(at, 0)] as HTMLElement | undefined;
    const view = list?.ownerDocument.defaultView;
    if (!shown || !list || !line || !view) return;
    const calm = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({
      top: line.offsetTop - (list.clientHeight - line.offsetHeight) / 2,
      behavior: calm ? 'auto' : 'smooth',
    });
  }, [at, lines, shown]);

  return (
    <div className='ui-mu-lb' ref={box}>
      {lines.map((line, index) => (
        <button
          key={line.time}
          type='button'
          className={clsx(index === at && 'ui-on')}
          aria-current={index === at || undefined}
          onClick={() => onSeek(line.time)}
        >
          {line.text || line.translation}
          {line.text && line.translation && <small>{line.translation}</small>}
        </button>
      ))}
    </div>
  );
}
