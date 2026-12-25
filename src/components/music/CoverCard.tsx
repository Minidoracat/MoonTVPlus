'use client';

import type { ReactNode } from 'react';

import { Act } from '@/components/ui';

import { Sleeve } from './Sleeve';

/** 歌單、專輯的封面卡：唱片套，字在封面下面 */
export default function CoverCard({
  name,
  src,
  by,
  note,
  href,
}: {
  name: string;
  src?: string;
  by: string;
  /** 右邊的首數、年份 */
  note?: ReactNode;
  href: string;
}) {
  return (
    <Act className='ui-pc' href={href}>
      <Sleeve src={src} />
      <span className='ui-tx'>
        <b>{name}</b>
        <small>
          <span>{by}</span>
          {note && <span className='ui-num'>{note}</span>}
        </small>
      </span>
    </Act>
  );
}

/** 封面卡的灰底 */
export function CoverSkel() {
  return (
    <div className='ui-grid ui-mu-g' role='status' aria-label='載入中'>
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className='ui-pc ui-sk'>
          <span className='ui-mu-v'>
            <span className='ui-im ui-s' />
          </span>
          <span className='ui-tx'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}
