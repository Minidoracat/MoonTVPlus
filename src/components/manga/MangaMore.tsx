import { Ellipsis } from 'lucide-react';
import { type ReactNode, useRef } from 'react';

import { useLongPress } from '@/hooks/useLongPress';

/** 一本書那一塊：長按或按滑鼠右鍵，和按「更多」一樣。children 裡第一個連結是點一下要去的地方 */
export function MangaPress({
  className,
  onMore,
  children,
}: {
  className: string;
  onMore: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const press = useLongPress({
    onLongPress: onMore,
    // 這個 hook 會吃掉手指按下去的點擊，要自己補回來
    onClick: () => box.current?.querySelector('a')?.click(),
  });
  return (
    <div
      ref={box}
      className={`ui-mg-press ${className}`}
      {...press}
      onContextMenu={(event) => {
        event.preventDefault();
        onMore();
      }}
    >
      {children}
    </div>
  );
}

/** 書架和紀錄每一本右邊的「更多」 */
export default function MangaMore({
  name,
  onClick,
}: {
  name: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      className='ui-mg-m'
      aria-label={`${name}，更多`}
      aria-haspopup='dialog'
      data-button
      onClick={onClick}
    >
      <Ellipsis className='ui-ic' aria-hidden />
      <span>更多</span>
    </button>
  );
}
