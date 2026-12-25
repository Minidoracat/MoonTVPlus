'use client';

import clsx from 'clsx';
import { Star } from 'lucide-react';
import type { ReactNode } from 'react';

import { Act, Pic } from '@/components/ui';

import { type TVItem, detailHref } from './data';

/** 片名下面那行沒有別的可寫時：年份和評分 */
const yearAndRate = ({ year, rate }: TVItem) => {
  const score = Number(rate) > 0 ? rate : '';
  return (
    <>
      {year}
      {year && score && '　'}
      {score && (
        <span className='ui-tv-rate'>
          <Star className='ui-ic ui-f' aria-hidden />
          <span className='ui-vh'>評分</span>
          {score}
        </span>
      )}
    </>
  );
};

/** 一張海報，按確定看詳情 */
export default function TVCard({
  item,
  href = detailHref(item),
  meta = yearAndRate(item),
  more,
  off,
}: {
  item: TVItem;
  href?: string;
  meta?: ReactNode;
  /** 第三行 */
  more?: ReactNode;
  /** 看不了：還停得到、看得到原因，按了沒作用 */
  off?: boolean;
}) {
  return (
    <Act
      href={off ? undefined : href}
      aria-disabled={off}
      data-tv-key={item.id}
      className={clsx('ui-tv-c', off && 'ui-off')}
    >
      <Pic src={item.poster}>
        {off && <span className='ui-tv-flag'>看不了</span>}
      </Pic>
      <b>{item.title}</b>
      <small>{off ? '這個來源沒有了' : meta}</small>
      {more && <small>{more}</small>}
    </Act>
  );
}
