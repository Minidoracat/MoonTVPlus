'use client';

import clsx from 'clsx';
import { type LucideIcon, LoaderCircle, RefreshCw, Search } from 'lucide-react';
import {
  type ReactNode,
  type RefObject,
  forwardRef,
  useEffect,
  useRef,
  useState,
} from 'react';

import { useLayer } from '@/lib/layers';
import { useOverlayFocus } from '@/hooks/useOverlayFocus';

import { type ActProps, Act } from '@/components/ui';

import { focusTV, useTVKeys } from './keys';

/** 電視版的按鈕。焦點那顆才是實心主色，不分主要、次要 */
export const TVBtn = forwardRef<
  HTMLElement,
  ActProps & {
    icon?: LucideIcon;
    sm?: boolean;
    /** 刪除、登出 */
    red?: boolean;
    /** 有兩種狀態的按鈕（例：已收藏） */
    on?: boolean;
    busy?: boolean;
  }
>(({ icon, sm, red, on, busy, onClick, className, children, ...rest }, ref) => {
  const Icon = busy ? LoaderCircle : icon;
  return (
    // 忙的時候不能真的 disabled：焦點會掉，遙控器就沒有起點
    <Act
      aria-disabled={busy}
      {...rest}
      ref={ref}
      onClick={busy ? undefined : onClick}
      aria-pressed={on}
      aria-busy={busy}
      className={clsx(
        'ui-tv-btn',
        sm && 'ui-sm',
        red && 'ui-red',
        on && 'ui-on',
        className
      )}
    >
      {Icon && (
        <Icon className={clsx('ui-ic', busy && 'ui-spin')} aria-hidden />
      )}
      <span>{children}</span>
    </Act>
  );
});

/** 分類、分段、線路這種選一個的 */
export function TVChip({
  on,
  className,
  ...rest
}: ActProps & { on?: boolean }) {
  return (
    <Act
      {...rest}
      aria-pressed={on ?? false}
      className={clsx('ui-tv-chip', on && 'ui-on', className)}
    />
  );
}

/** 按哪個鍵會怎樣的說明 */
export function TVKeyHint({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <span className='ui-tv-key'>
      <kbd>{name}</kbd>
      {children}
    </span>
  );
}

/** 一段的標題，右邊可以放說明 */
export function TVHead({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className='ui-tv-h'>
      <h2>{children}</h2>
      {right}
    </div>
  );
}

/** 返回鍵關、關掉後焦點回原處；先停在 data-tv-first，沒有就是第一顆 */
const usePanel = (panel: RefObject<HTMLElement>, onClose: () => void) => {
  const [layered, setLayered] = useState(true);
  // 瀏覽器自己的返回（遙控器的返回鍵走下面那段）
  useLayer(layered, () => {
    setLayered(false);
    onClose();
  });
  // 還在忙、onClose 不給關的話，那一筆返回已經用掉了，要再補一筆
  useEffect(() => {
    if (!layered) setLayered(true);
  }, [layered]);
  useTVKeys((key) => {
    if (key !== 'back') return false;
    onClose();
    return true;
  });
  useOverlayFocus(true, panel);
  useEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>('[data-tv-first]');
    if (first) focusTV(first);
  }, [panel]);
};

/** 中間問一句，返回鍵就是 onClose */
export function TVAsk({
  title,
  text,
  error,
  wide,
  onClose,
  children,
}: {
  title: string;
  text?: ReactNode;
  /** 按了沒成功：原因留在同一個視窗 */
  error?: string;
  wide?: boolean;
  onClose: () => void;
  /** 按鈕 */
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  usePanel(box, onClose);
  return (
    <div className={clsx('ui-tv-dim', wide && 'ui-wide')}>
      <div
        ref={box}
        className='ui-tv-ask'
        role='dialog'
        aria-modal='true'
        aria-label={title}
      >
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {error && (
          <p className='ui-tv-bad' role='alert'>
            {error}
          </p>
        )}
        <div className='ui-tv-btns' data-tv-row>
          {children}
        </div>
      </div>
    </div>
  );
}

/** 右邊滑出來的一欄。返回鍵就是 onClose */
export function TVPane({
  title,
  hideTitle,
  onClose,
  className,
  children,
}: {
  title: string;
  /** 上面已經有分頁，標題只給念出來的人聽 */
  hideTitle?: boolean;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const pane = useRef<HTMLElement>(null);
  usePanel(pane, onClose);
  return (
    <div className='ui-tv-dim'>
      <aside
        ref={pane}
        className={clsx('ui-tv-pane', className)}
        role='dialog'
        aria-modal='true'
        aria-label={title}
      >
        {!hideTitle && <h2>{title}</h2>}
        {children}
      </aside>
    </div>
  );
}

/** 整頁沒東西可看：說原因、給還能做的事 */
export function TVNone({
  title,
  text,
  onRetry,
  search,
  children,
}: {
  title: ReactNode;
  text: ReactNode;
  /** 給了就有「重新整理」 */
  onRetry?: () => void;
  /** 也給「直接搜尋」 */
  search?: boolean;
  /** 其他按鈕 */
  children?: ReactNode;
}) {
  return (
    <div className='ui-tv-none'>
      <h1>{title}</h1>
      <p>{text}</p>
      <div className='ui-tv-btns' data-tv-row data-tv-first>
        {onRetry && (
          <TVBtn icon={RefreshCw} onClick={onRetry}>
            重新整理
          </TVBtn>
        )}
        {search && (
          <TVBtn icon={Search} href='/tv/search'>
            直接搜尋
          </TVBtn>
        )}
        {children}
      </div>
    </div>
  );
}

/** 給手機掃的碼 */
export function TVQr({
  data,
  size,
  label,
}: {
  data: string;
  /** 設計稿的寬高（1920 寬的畫面） */
  size: number;
  label: string;
}) {
  const side = `${size / 16}rem`;
  return (
    <span className='ui-tv-qr' style={{ width: side, height: side }}>
      {data && (
        <img
          src={`/api/auth/qr/image?data=${encodeURIComponent(data)}`}
          alt={label}
        />
      )}
    </span>
  );
}
