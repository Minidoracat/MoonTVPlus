'use client';

import type Artplayer from 'artplayer';
import clsx from 'clsx';
import {
  type LucideIcon,
  ArrowLeft,
  FastForward,
  Gauge,
  ListVideo,
  LoaderCircle,
  Lock,
  LockOpen,
  Maximize,
  MessageSquareText,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { clock } from './clock';

const BAR = 'bar';
const OVER = 'over';

/** 建播放器時先放好的兩個空格子：下面那排、疊在畫面上的東西 */
export const BAR_CONTROL = { name: BAR, position: 'left', index: 1, html: '' };
export const OVER_LAYER = { name: OVER, html: '' };

/** 右鍵選單和播放器自己跳的字 */
export const PLAYER_WORDS = {
  'Video Info': '影片資訊',
  Close: '關閉',
  'Video Load Failed': '影片讀不到',
  Volume: '音量',
  Play: '播放',
  Pause: '暫停',
  Rate: '倍速',
  Mute: '靜音',
  'Video Flip': '畫面方向',
  Horizontal: '左右相反',
  Vertical: '上下相反',
  Reconnect: '重新連線',
  Screenshot: '存下這個畫面',
  'Play Speed': '倍速',
  'Aspect Ratio': '畫面比例',
  Default: '預設',
  Normal: '正常',
  'Switch Video': '已換成',
  'Switch Subtitle': '字幕已換成',
  'PIP Not Supported': '這個瀏覽器不能開小視窗',
  'Fullscreen Not Supported': '這個瀏覽器不能放大到全螢幕',
  AirPlay: '用 AirPlay 投放',
  'AirPlay Not Available': '找不到可以投放的電視',
};

const EVENTS = [
  'play',
  'pause',
  'seek',
  'video:volumechange',
  'video:ratechange',
  'video:durationchange',
  'video:ended',
  'flip',
  'fullscreen',
  'fullscreenWeb',
  'lock',
] as const;

/** 播放器的狀態一變就重畫；時間一秒畫一次 */
export const usePlayer = (art: Artplayer) => {
  const [, redraw] = useState({});
  useEffect(() => {
    const update = () => redraw({});
    let second = -1;
    const tick = () => {
      const next = Math.floor(art.currentTime);
      if (next === second) return;
      second = next;
      update();
    };
    EVENTS.forEach((name) => art.on(name, update));
    art.on('video:timeupdate', tick);
    update();
    return () => {
      EVENTS.forEach((name) => art.off(name, update));
      art.off('video:timeupdate', tick);
    };
  }, [art]);
};

function Word({
  icon: Icon,
  children,
  className,
  ...rest
}: {
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
  'aria-pressed'?: boolean;
}) {
  return (
    <button type='button' {...rest} className={clsx('ui-lb', className)}>
      <Icon className='ui-ic' aria-hidden />
      <span>{children}</span>
    </button>
  );
}

export interface PlayerBarProps {
  art: Artplayer;
  title: string;
  /** 第幾集和集名 */
  episode?: ReactNode;
  /** 不能換集時不給：第一集、最後一集、跟著房主看 */
  onPrev?: () => void;
  onNext?: () => void;
  /** 電影沒有，全螢幕的「選集」也跟著不出現 */
  onEpisodes?: () => void;
  danmaku: { shown: boolean; onShown: (shown: boolean) => void };
  seekSeconds: number;
  jumpSeconds: number;
  onSeek: (direction: 1 | -1) => void;
  onJump: () => void;
  onSettings: () => void;
  onFullscreen: () => void;
  /** 上次看到的地方 */
  resume: { time: number; onGo: () => void; onClose: () => void } | null;
  /** 小提示，例：正在換新的影片網址 */
  hint?: string;
  /** 全螢幕時，等待和出錯的說明要畫在播放器裡面才看得到 */
  notice?: ReactNode;
}

export default function PlayerBar({
  art,
  title,
  episode,
  onPrev,
  onNext,
  onEpisodes,
  danmaku,
  seekSeconds,
  jumpSeconds,
  onSeek,
  onJump,
  onSettings,
  onFullscreen,
  resume,
  hint,
  notice,
}: PlayerBarProps) {
  usePlayer(art);
  const { $player } = art.template;
  const full = Boolean(art.fullscreen || art.fullscreenWeb);

  const setLock = (locked: boolean) => {
    // 型別標成唯讀，但播放器自己的手勢和自動隱藏都看這個值
    Object.assign(art, { isLock: locked });
    $player.classList.toggle('art-lock', locked);
    art.emit('lock', locked);
  };
  // 解鎖鈕只有全螢幕才有；用返回鍵、Esc、F 離開時也要解開
  useEffect(() => {
    if (!full && art.isLock) setLock(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在離開全螢幕那一刻做
  }, [full]);

  const bar = $player.querySelector(`.art-control-${BAR}`);
  const over = $player.querySelector(`.art-layer-${OVER}`);
  if (!bar || !over) return null;

  const { playing, isLock } = art;
  const muted = art.muted || art.volume === 0;
  const volume = muted ? 0 : Math.round(art.volume * 100);

  const playButton = (
    <button
      type='button'
      aria-label={playing ? '暫停' : '播放'}
      onClick={() => art.toggle()}
    >
      {playing ? (
        <Pause className='ui-ic' aria-hidden />
      ) : (
        <Play className='ui-ic ui-pa-solid' aria-hidden />
      )}
    </button>
  );
  const nextButton = onEpisodes && (
    <button
      type='button'
      aria-label='下一集'
      disabled={!onNext}
      onClick={onNext}
    >
      <SkipForward className='ui-ic' aria-hidden />
    </button>
  );
  const rest = (
    <>
      <span className='ui-pl-vol ui-rg' role='group' aria-label='音量'>
        <Word
          icon={muted ? VolumeX : Volume2}
          aria-pressed={muted}
          onClick={() => {
            if (muted && !art.volume) art.volume = 0.7;
            art.muted = !muted;
          }}
        >
          靜音
        </Word>
        <input
          type='range'
          min={0}
          max={100}
          value={volume}
          aria-label='音量'
          style={{ '--p': `${volume}%` } as CSSProperties}
          onChange={(event) => {
            art.muted = false;
            art.volume = Number(event.target.value) / 100;
          }}
        />
      </span>
      {full && (
        <Word icon={Gauge} onClick={onSettings}>
          <span className='ui-num'>{art.playbackRate} 倍</span>
        </Word>
      )}
      <Word
        icon={MessageSquareText}
        className={clsx(!danmaku.shown && 'ui-off')}
        aria-pressed={danmaku.shown}
        onClick={() => danmaku.onShown(!danmaku.shown)}
      >
        彈幕
      </Word>
    </>
  );

  return (
    <>
      {createPortal(
        <div className={clsx('ui ui-pa-bar', full && 'ui-pa-full')}>
          <div className='ui-pl-r'>
            {full ? (
              <>
                <span className='ui-num ui-pa-at'>
                  {clock(art.currentTime)}
                </span>
                <span className='ui-num ui-pa-len'>{clock(art.duration)}</span>
                {onEpisodes && (
                  <button
                    type='button'
                    aria-label='上一集'
                    disabled={!onPrev}
                    onClick={onPrev}
                  >
                    <SkipBack className='ui-ic' aria-hidden />
                  </button>
                )}
                {playButton}
                {nextButton}
                <span className='ui-sp' />
                {rest}
                {onEpisodes && (
                  <Word icon={ListVideo} onClick={onEpisodes}>
                    選集
                  </Word>
                )}
                <Word icon={Minimize} onClick={onFullscreen}>
                  縮小
                </Word>
              </>
            ) : (
              <>
                {playButton}
                {nextButton}
                <span className='ui-num'>
                  {clock(art.currentTime)}
                  <span className='ui-tl'> / {clock(art.duration)}</span>
                </span>
                <span className='ui-sp' />
                {rest}
                <Word icon={Settings} onClick={onSettings}>
                  設定
                </Word>
                <Word icon={Maximize} onClick={onFullscreen}>
                  全螢幕
                </Word>
              </>
            )}
          </div>
        </div>,
        bar
      )}
      {createPortal(
        <div
          className={clsx(
            'ui ui-pa-over',
            full && 'ui-pa-full',
            !playing && 'ui-paused'
          )}
        >
          {full && isLock && (
            // 鎖定時整片蓋住，手碰到畫面只會叫出「解鎖」
            <div className='ui-pa-lock' onClick={() => art.controls.toggle()} />
          )}
          {!notice && !isLock && (
            <button
              type='button'
              className='ui-pl-big'
              aria-label='繼續播放'
              onClick={() => art.play()}
            >
              <Play className='ui-ic' aria-hidden />
            </button>
          )}
          {full && (
            <>
              {/* 說明畫面會蓋住解鎖鈕，要留一條路出去 */}
              {(!isLock || notice) && (
                <div className='ui-pl-c ui-pa-ft'>
                  <Word icon={ArrowLeft} onClick={onFullscreen}>
                    返回
                  </Word>
                  <div className='ui-pa-fn'>
                    <b>{title}</b>
                    {episode && <span>{episode}</span>}
                  </div>
                  <span className='ui-sp' />
                  <Word icon={Settings} onClick={onSettings}>
                    設定
                  </Word>
                </div>
              )}
              <div className='ui-pa-fs ui-l'>
                <button type='button' onClick={() => setLock(!isLock)}>
                  {isLock ? (
                    <LockOpen className='ui-ic' aria-hidden />
                  ) : (
                    <Lock className='ui-ic' aria-hidden />
                  )}
                  <span>{isLock ? '解鎖' : '鎖定'}</span>
                </button>
                {!isLock && (
                  <button type='button' onClick={() => onSeek(-1)}>
                    <RotateCcw className='ui-ic' aria-hidden />
                    <span>
                      退 <span className='ui-num'>{seekSeconds}</span> 秒
                    </span>
                  </button>
                )}
              </div>
              {!isLock && (
                <div className='ui-pa-fs ui-r'>
                  <button type='button' onClick={onJump}>
                    <FastForward className='ui-ic' aria-hidden />
                    <span>
                      跳 <span className='ui-num'>{jumpSeconds}</span> 秒
                    </span>
                  </button>
                  <button type='button' onClick={() => onSeek(1)}>
                    <RotateCw className='ui-ic' aria-hidden />
                    <span>
                      快轉 <span className='ui-num'>{seekSeconds}</span> 秒
                    </span>
                  </button>
                </div>
              )}
              {notice}
            </>
          )}
          {resume && !notice && (
            <div className='ui-pa-tip' role='status'>
              <span>
                上次看到 <span className='ui-num'>{clock(resume.time)}</span>
              </span>
              <button type='button' onClick={resume.onGo}>
                從那裡播
              </button>
              <button type='button' aria-label='關閉' onClick={resume.onClose}>
                <X className='ui-ic' aria-hidden />
              </button>
            </div>
          )}
          <p className='ui-pa-hint' role='status'>
            {hint && (
              <>
                <LoaderCircle className='ui-ic ui-spin' aria-hidden />
                {hint}
              </>
            )}
          </p>
        </div>,
        over
      )}
    </>
  );
}
