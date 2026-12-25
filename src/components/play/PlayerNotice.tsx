import clsx from 'clsx';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';

/** 蓋在播放器上的說明：正在等，或播不出來。播放器還在底下，不拆掉 */
export default function PlayerNotice({
  bad,
  title,
  acts,
  children,
}: {
  bad?: boolean;
  title: string;
  acts?: ReactNode;
  children?: ReactNode;
}) {
  const Icon = bad ? CircleAlert : LoaderCircle;
  return (
    <div
      className={clsx('ui ui-pl ui-pa-m', bad && 'ui-bad')}
      role={bad ? 'alert' : 'status'}
    >
      <Icon className='ui-ic' aria-hidden />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {acts && <div className='ui-acts'>{acts}</div>}
    </div>
  );
}
