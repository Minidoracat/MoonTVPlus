import type { ReactNode } from 'react';

import { Pic } from '@/components/ui';

export const KIND = { movie: '電影', tv: '劇集' };

const MINUTE = 60 * 1000;

/** 例：剛剛、今天、昨天、3 天前、2026/5/1 */
export const since = (time: number) => {
  const now = Date.now();
  if (now - time < 10 * MINUTE) return '剛剛';
  const days = Math.round(
    (new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) /
      (24 * 60 * MINUTE)
  );
  if (days < 1) return '今天';
  if (days === 1) return '昨天';
  return days < 30
    ? `${days} 天前`
    : `${new Date(time).toLocaleDateString('zh-TW')} `;
};

/** 片名下面的一行。每段各自不斷行，數字用等寬數字 */
export const Line = ({ parts }: { parts: (string | false | undefined)[] }) => (
  <small>
    {parts.filter(Boolean).map((part, index) => (
      <span key={index}>
        {String(part)
          .split(/(\d+)/)
          .map((text, at) =>
            at % 2 ? (
              <span key={at} className='ui-num'>
                {text}
              </span>
            ) : (
              text
            )
          )}
      </span>
    ))}
  </small>
);

/** 一部片一列：海報、片名、兩行說明、右邊的按鈕 */
export const Row = ({
  poster,
  name,
  children,
  acts,
}: {
  poster?: string;
  name: string;
  children: ReactNode;
  acts?: ReactNode;
}) => (
  <div className='ui-fb-r'>
    <div className='ui-fb-m'>
      <Pic src={poster} />
      <div className='ui-tx'>
        <b>{name}</b>
        {children}
      </div>
    </div>
    {acts}
  </div>
);
