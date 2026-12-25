'use client';

import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import type { TVList, TVListState } from './data';
import TVCard from './TVCard';
import { TVBtn, TVHead } from './ui';

/** 一列海報，左右移動、標題不動 */
export default function TVRow({
  title,
  busy,
  children,
}: {
  title: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <section className='ui-tv-sec' aria-busy={busy}>
      <TVHead>{title}</TVHead>
      <div className='ui-tv-row' data-tv-row>
        {children}
      </div>
    </section>
  );
}

/** 還在拿的時候先排好的灰底 */
export const tvBlanks = (count = 7) =>
  Array.from({ length: count }, (_, at) => (
    <span key={at} className='ui-tv-c'>
      <span className='ui-im' />
    </span>
  ));

/** 整頁都還在拿 */
export const TVWaiting = ({ title = '正在拿片單' }: { title?: string }) => (
  <>
    <TVRow title={title} busy>
      {tvBlanks()}
    </TVRow>
    <div className='ui-tv-sec' aria-hidden>
      <div className='ui-tv-h' />
      <div className='ui-tv-row'>{tvBlanks()}</div>
    </div>
  </>
);

/** 這一列沒有東西：說原因，可以重新整理 */
export const TVMiss = ({
  title,
  text,
  onRetry,
}: {
  title: string;
  text: string;
  onRetry?: () => void;
}) => (
  <section className='ui-tv-sec'>
    <TVHead>{title}</TVHead>
    <div className='ui-tv-miss'>
      <p role='status'>{text}</p>
      {onRetry && (
        <TVBtn sm icon={RefreshCw} onClick={onRetry}>
          重新整理
        </TVBtn>
      )}
    </div>
  </section>
);

/** 幾列片單。沒有片的那列不出現 */
export function TVRows({
  lists,
  states,
  onRetry,
}: {
  lists: TVList[];
  states: TVListState[];
  onRetry: () => void;
}) {
  if (states.every(({ failed }) => failed)) {
    return (
      <TVMiss
        title='拿不到片單'
        text='看看電視有沒有連上網路，再按重新整理。'
        onRetry={onRetry}
      />
    );
  }
  return (
    <>
      {lists.map(({ title }, at) => {
        const { items, failed } = states[at];
        if (failed) {
          return (
            <TVMiss
              key={title}
              title={title}
              text='這一列拿不到，其他列可以照看。'
              onRetry={onRetry}
            />
          );
        }
        if (items && !items.length) return null;
        return (
          <TVRow key={title} title={title} busy={!items}>
            {items
              ? items.map((item) => <TVCard key={item.id} item={item} />)
              : tvBlanks()}
          </TVRow>
        );
      })}
    </>
  );
}
