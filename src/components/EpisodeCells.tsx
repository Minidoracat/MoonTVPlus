'use client';

import clsx from 'clsx';
import { LoaderCircle } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react';

import { Ep, useFade } from '@/components/ui';

/** 一行「正在…」，前面有轉圈 */
export function Wait({ children }: { children: ReactNode }) {
  return (
    <p className='ui-dim ui-pa-in ui-pa-w' role='status'>
      <LoaderCircle className='ui-ic' aria-hidden />
      {children}
    </p>
  );
}

export interface EpisodeCell {
  id: number;
  /** 格子裡、清單左邊寫的：通常是第幾集 */
  no: string;
  name: string;
  /** 清單右邊那句，例：看到 18 分 */
  state?: string;
  seen?: boolean;
  on?: boolean;
}

/** 集數：清單看得到集名，格子只有數字。上下左右鍵可以移動，打開時自己捲到目前那集 */
export default function EpisodeCells({
  cells,
  list,
  wrap,
  onText,
  fold,
  foldLast,
  onPick,
}: {
  cells: EpisodeCell[];
  list: boolean;
  /** 集名整句換行顯示（原本的檔名） */
  wrap?: boolean;
  /** 目前那集右邊寫什麼，不給就是播放中 */
  onText?: string;
  /** 收成一列的集數，放在最前面；倒著排時放最後 */
  fold?: ReactNode;
  foldLast?: boolean;
  onPick: (id: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFade(box);
  const on = cells.find((cell) => cell.on)?.id;

  // 只捲清單自己，不動整頁
  useEffect(() => {
    const element = box.current;
    const current = element?.querySelector<HTMLElement>('.ui-on');
    if (!element || !current) return;
    // 上面留三分之一，而且剛好停在一列的開頭
    const row =
      current.offsetHeight +
      (parseFloat(getComputedStyle(element).rowGap) || 0);
    element.scrollTop +=
      current.getBoundingClientRect().top -
      element.getBoundingClientRect().top -
      Math.floor(element.clientHeight / 3 / row) * row;
  }, [on, list, wrap, cells.length]);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    // 滑鼠點過的按鈕不算，方向鍵還是留給播放器
    if (!target.matches(':focus-visible')) return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button')
    );
    const columns = list
      ? 1
      : getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ')
          .length;
    const at = buttons.indexOf(target as HTMLButtonElement);
    const next = {
      ArrowUp: at - columns,
      ArrowDown: at + columns,
      ArrowLeft: list ? undefined : at - 1,
      ArrowRight: list ? undefined : at + 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  // Tab 鍵只停一站：目前那集，沒有就第一集
  const stop = on ?? cells[0]?.id;
  // 集號抓不出數字時（HD國語、OVA 1）格子要寬一點才放得下。中文字一個抵兩個
  const wide =
    !list && cells.some((cell) => cell.no.replace(/[^ -~]/g, '00').length > 4);

  return (
    <div
      ref={box}
      role='group'
      aria-label='集數'
      onKeyDown={move}
      className={
        list
          ? clsx('ui-list ui-pa-eps', wrap && 'ui-pa-long')
          : clsx('ui-pa-g ui-pa-in ui-pa-eps', wide && 'ui-pa-g3')
      }
    >
      {!foldLast && fold}
      {cells.map((cell) => {
        const where = /^\d/.test(cell.no) ? `第 ${cell.no} 集` : cell.no;
        const state = cell.on ? onText || '播放中' : cell.state;
        const shared = {
          tabIndex: cell.id === stop ? 0 : -1,
          onClick: () => onPick(cell.id),
        };
        return list ? (
          <Ep
            {...shared}
            key={cell.id}
            no={/^[\d.]{1,4}$/.test(cell.no) ? cell.no : ''}
            name={cell.name}
            state={state}
            on={cell.on && !onText}
            className={cell.on && onText ? 'ui-on' : undefined}
          />
        ) : (
          <button
            {...shared}
            key={cell.id}
            type='button'
            title={cell.name}
            aria-label={state ? `${where}，${state}` : where}
            aria-current={cell.on || undefined}
            className={clsx(
              'ui-num',
              cell.on && 'ui-on',
              cell.seen && !cell.on && 'ui-seen'
            )}
          >
            <span>{cell.no}</span>
          </button>
        );
      })}
      {foldLast && fold}
    </div>
  );
}
