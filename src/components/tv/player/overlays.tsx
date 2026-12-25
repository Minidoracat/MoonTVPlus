'use client';

import { LoaderCircle, Volume2, VolumeX } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

import { formatTVTime } from './utils';

/** 看片和直播疊在影片上的小東西 */

/** 看到哪裡、總長。children 是快轉時那顆可以按的點 */
export function TVTime({
  at,
  duration,
  children,
}: {
  at: number;
  duration: number;
  children?: ReactNode;
}) {
  const percent = duration ? Math.min(100, (at / duration) * 100) : 0;
  return (
    <div className='ui-tv-time'>
      <span className='ui-num'>{formatTVTime(at)}</span>
      <span
        className='ui-tv-line'
        style={{ '--p': `${percent.toFixed(2)}%` } as CSSProperties}
      >
        <i />
        {children}
      </span>
      <span className='ui-num'>{formatTVTime(duration)}</span>
    </div>
  );
}

/** 按鈕收起來時，底下那條按鍵說明 */
export function TVLowKeys({ children }: { children: ReactNode }) {
  return (
    <div className='ui-tv-foot ui-low'>
      <p className='ui-tv-keys'>{children}</p>
    </div>
  );
}

export function TVVolume({ level }: { level: number }) {
  const Icon = level ? Volume2 : VolumeX;
  return (
    <div className='ui-tv-vol' role='status'>
      <Icon className='ui-ic' aria-hidden />
      <span className='ui-tv-vb'>
        <i style={{ height: `${level}%` }} />
      </span>
      <b>
        音量 <span className='ui-num'>{level}</span>
      </b>
    </div>
  );
}

/** 右上角：換到哪一台、按了第幾集 */
export function TVBanner({
  number,
  name,
  note,
}: {
  number: ReactNode;
  name: string;
  note?: string;
}) {
  return (
    <div className='ui-tv-ban' role='status'>
      <span className='ui-num'>{number}</span>
      <div>
        <b>{name}</b>
        {note && <small>{note}</small>}
      </div>
    </div>
  );
}

/** 正在打開。children 是按鈕 */
export function TVWait({
  title,
  text,
  note,
  children,
}: {
  title: string;
  text?: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <div className='ui-tv-dim ui-deep' />
      <div className='ui-tv-mid'>
        <span className='ui-tv-spin'>
          <LoaderCircle className='ui-ic' aria-hidden />
        </span>
        <div role='status'>
          <h1>{title}</h1>
          {text && <p>{text}</p>}
          {note && <p className='ui-tv-note'>{note}</p>}
        </div>
        {children && (
          <div className='ui-tv-btns' data-tv-row>
            {children}
          </div>
        )}
      </div>
    </>
  );
}

/** 播不出來。後面沒有東西可以按，所以不是面板，返回鍵就是離開播放 */
export function TVFail({
  title,
  text,
  children,
}: {
  title: string;
  text: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='ui-tv-dim ui-wide'>
      <div className='ui-tv-ask' role='alertdialog' aria-label={title}>
        <h2>{title}</h2>
        <p>{text}</p>
        <div className='ui-tv-btns' data-tv-row data-tv-first>
          {children}
        </div>
      </div>
    </div>
  );
}

/** 播到一半在等影片 */
export function TVBuffering() {
  return (
    <div className='ui-tv-mid ui-tv-buffer' role='status'>
      <span className='ui-tv-spin'>
        <LoaderCircle className='ui-ic' aria-hidden />
      </span>
      <span className='ui-tv-sr'>影片讀取中</span>
    </div>
  );
}
