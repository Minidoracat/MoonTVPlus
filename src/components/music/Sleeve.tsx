'use client';

import clsx from 'clsx';
import { Music } from 'lucide-react';
import type { ReactNode } from 'react';

import { chartKind } from '@/lib/music/browse';

import ProxyImage from '../ProxyImage';

/** 方形封面；沒有圖、圖讀不到就是音符 */
export function Cover({
  src,
  children,
}: {
  src?: string;
  children?: ReactNode;
}) {
  return (
    <span className='ui-im ui-s'>
      <Music className='ui-ic ui-im-i' aria-hidden />
      {src && (
        <ProxyImage
          key={src}
          originalSrc={src}
          alt=''
          loading='lazy'
          referrerPolicy='no-referrer'
          onError={(event) => {
            event.currentTarget.dataset.bad = '';
          }}
        />
      )}
      {children}
    </span>
  );
}

/** 唱片套：封面後面露出一點唱片。給 onClick 就是可以按的 */
export function Sleeve({
  src,
  className,
  label,
  onClick,
  children,
}: {
  src?: string;
  /** ui-mu-ot 多露一點、ui-mu-hc 內頁頁首的大張 */
  className?: string;
  label?: string;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const body = (
    <>
      <i className='ui-mu-vd' />
      <Cover src={src}>{children}</Cover>
    </>
  );
  return onClick ? (
    <button
      type='button'
      className={clsx('ui-mu-v', className)}
      aria-label={label}
      onClick={onClick}
    >
      {body}
    </button>
  ) : (
    <span className={clsx('ui-mu-v', className)}>{body}</span>
  );
}

/** 四種主要榜單的圖形：長條、日出、聲波圈、手繪波形 */
const MARKS = [
  <path
    key='rise'
    d='M12 47h13v13H12zM33 36h13v24H33zM54 24h13v36H54zM75 11h13v49H75z'
  />,
  <g key='new'>
    <path d='M29 60a21 21 0 0 1 42 0z' />
    <path
      className='ui-l'
      d='M50 31V17M30 39 20 29M70 39l10-10M22 55 12 52M78 55l10-3'
    />
  </g>,
  <g key='hot'>
    <circle cx='50' cy='36' r='7' />
    <circle className='ui-l' cx='50' cy='36' r='15' />
    <circle className='ui-l' cx='50' cy='36' r='25' />
  </g>,
  <path
    key='own'
    className='ui-l'
    d='M12 47c7-30 16-32 18-8s10 24 15-3 11-22 14-1 9 18 14 1 9-8 15 3'
  />,
];

/** 榜單的唱片套：來源不給封面，用底色、圖形和榜名 */
export function ChartSleeve({
  name,
  tone,
  className,
}: {
  name: string;
  tone: number;
  className?: string;
}) {
  return (
    <Sleeve className={className}>
      <span className={`ui-mu-fc ui-mu-o${tone}`}>
        <svg viewBox='0 0 100 100' aria-hidden>
          {MARKS[chartKind(name)]}
        </svg>
        <b className={clsx(name.length > 4 && 'ui-mu-long')}>{name}</b>
      </span>
    </Sleeve>
  );
}
