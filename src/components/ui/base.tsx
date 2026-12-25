'use client';

import clsx from 'clsx';
import { type LucideIcon, LoaderCircle, Star } from 'lucide-react';
import Link from 'next/link';
import {
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  forwardRef,
  useEffect,
  useRef,
} from 'react';

import ProxyImage from '../ProxyImage';

export interface ActProps extends HTMLAttributes<HTMLElement> {
  /** 有 href 是換頁（連結），沒有就是動作（按鈕） */
  href?: string;
  newTab?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
}

/** 所有按得到的東西的底：依有沒有 href 決定是連結還是按鈕 */
export const Act = forwardRef<HTMLElement, ActProps>(
  ({ href, newTab, disabled, type = 'button', ...rest }, ref) => {
    if (!href || disabled) {
      return (
        <button
          {...rest}
          ref={ref as RefObject<HTMLButtonElement>}
          type={type}
          disabled={disabled}
        />
      );
    }
    const anchor = ref as RefObject<HTMLAnchorElement>;
    return newTab ? (
      <a {...rest} ref={anchor} href={href} target='_blank' rel='noreferrer' />
    ) : (
      <Link {...rest} ref={anchor} href={href} prefetch={false} />
    );
  }
);

export interface BtnProps extends ActProps {
  /** p 主要（一頁最多一顆）、q 沒有框、d 刪除、dt 紅字 */
  kind?: 'p' | 'q' | 'd' | 'dt';
  icon?: LucideIcon;
  /** 有兩種狀態的按鈕（例：已收藏） */
  on?: boolean;
  sm?: boolean;
  wide?: boolean;
  busy?: boolean;
}

export const Btn = forwardRef<HTMLElement, BtnProps>(
  (
    {
      kind,
      icon: Icon,
      on,
      sm,
      wide,
      busy,
      disabled,
      className,
      children,
      ...rest
    },
    ref
  ) => (
    <Act
      {...rest}
      ref={ref}
      aria-pressed={on}
      aria-busy={busy}
      disabled={disabled || busy}
      className={clsx(
        'ui-btn',
        kind && `ui-${kind}`,
        on && 'ui-on',
        sm && 'ui-sm',
        wide && 'ui-w',
        className
      )}
    >
      {busy ? (
        <LoaderCircle className='ui-ic ui-spin' aria-hidden />
      ) : (
        Icon && <Icon className='ui-ic' aria-hidden />
      )}
      {children !== undefined && <span>{children}</span>}
    </Act>
  )
);

/** 篩選、快選用的小標籤 */
export function Chip({
  on,
  icon: Icon,
  count,
  className,
  children,
  ...rest
}: ActProps & { on?: boolean; icon?: LucideIcon; count?: ReactNode }) {
  return (
    <Act
      {...rest}
      aria-pressed={on}
      className={clsx('ui-chip', on && 'ui-on', className)}
    >
      {Icon && <Icon className='ui-ic' aria-hidden />}
      <span>{children}</span>
      {count !== undefined && <b className='ui-num'>{count}</b>}
    </Act>
  );
}

/** 播放器下面那種上圖下字的按鈕，外面包 <div className='ui-tools'> */
export function Tool({
  icon: Icon,
  on,
  className,
  children,
  ...rest
}: ActProps & { icon: LucideIcon; on?: boolean }) {
  return (
    <Act
      {...rest}
      aria-pressed={on}
      className={clsx('ui-tool', on && 'ui-on', className)}
    >
      <Icon className='ui-ic' aria-hidden />
      <span>{children}</span>
    </Act>
  );
}

/**
 * 左右滑的一排（或上下捲的面板內容）：還有東西的那一側淡出，
 * 目前選的那格換了就捲進來。
 */
export const useFade = (ref: RefObject<HTMLElement>) => {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const paint = () => {
      const x = box.scrollWidth - box.clientWidth;
      const y = box.scrollHeight - box.clientHeight;
      const { overflowX, overflowY } = getComputedStyle(box);
      let more = '';
      if (/auto|scroll/.test(overflowX) && x > 2) {
        if (box.scrollLeft > 2) more += 'l';
        if (box.scrollLeft < x - 2) more += 'r';
      } else if (
        /auto|scroll/.test(overflowY) &&
        y > 2 &&
        box.scrollTop < y - 2
      ) {
        more = 'b';
      }
      if (more) box.dataset.more = more;
      else delete box.dataset.more;
    };
    const on = box.querySelector<HTMLElement>('.ui-on, [aria-current]');
    if (on && on !== last.current && box.scrollWidth > box.clientWidth) {
      const cell = on.getBoundingClientRect();
      const view = box.getBoundingClientRect();
      // 已經看得清楚（兩側 44px 是淡出的地方）就不動，前面的才不會被捲走
      if (cell.left < view.left + 44 || cell.right > view.right - 44) {
        box.scrollLeft +=
          cell.left - view.left - (box.clientWidth - on.offsetWidth) / 2;
      }
    }
    last.current = on;
    paint();
    box.addEventListener('scroll', paint, { passive: true });
    const resize = new ResizeObserver(paint);
    resize.observe(box);
    return () => {
      box.removeEventListener('scroll', paint);
      resize.disconnect();
    };
  });
};

/** 手機可以左右滑的一排標籤，電腦自動換行 */
export function ScrollRow({
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useFade(ref);
  return (
    <div {...rest} ref={ref} className={clsx('ui-row ui-nw', className)} />
  );
}

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  /** 有 href 的分頁會換網址，返回鍵回得去 */
  href?: string;
  disabled?: boolean;
}

/** 分頁。seg 是「幾個裡面選一個」的並排按鈕（例：淺色／深色） */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  seg,
  className,
}: {
  items: TabItem<T>[];
  value: T | null;
  onChange?: (value: T) => void;
  /** 讀屏軟體念的名稱 */
  label: string;
  seg?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFade(ref);
  const links = items.some((item) => item.href);
  // 沒有選中的時候（value 是 null），鍵盤也要進得來
  const entry =
    items.find((item) => item.value === value) ??
    items.find((item) => !item.disabled);

  const move = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || links || seg) return;
    const buttons = Array.from(
      ref.current?.querySelectorAll<HTMLElement>('[role=tab]:not(:disabled)') ??
        []
    );
    const next =
      buttons[
        (buttons.indexOf(document.activeElement as HTMLElement) +
          step +
          buttons.length) %
          buttons.length
      ];
    next?.focus();
    next?.click();
    event.preventDefault();
  };

  let role: string | undefined = 'tablist';
  if (links) role = 'navigation';
  else if (seg) role = 'group';

  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      onKeyDown={move}
      className={clsx('ui-tabs', seg && 'ui-seg', className)}
    >
      {items.map((item) => {
        const on = item.value === value;
        const state = links
          ? ({ 'aria-current': on ? 'page' : undefined } as const)
          : seg
          ? { 'aria-pressed': on }
          : {
              role: 'tab',
              'aria-selected': on,
              tabIndex: item === entry ? 0 : -1,
            };
        return (
          <Act
            key={item.value}
            {...state}
            href={item.href}
            disabled={item.disabled}
            className={on ? 'ui-on' : undefined}
            onClick={onChange && (() => onChange(item.value))}
          >
            {item.label}
          </Act>
        );
      })}
    </div>
  );
}

/** 狀態小標 */
export function Badge({
  kind,
  icon: Icon,
  children,
}: {
  kind?: 'ok' | 'bad' | 'warn' | 'on';
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <span className={clsx('ui-badge', kind && `ui-${kind}`)}>
      {Icon && <Icon className='ui-ic' aria-hidden />}
      {children}
    </span>
  );
}

/** 進度橫線，value 是 0 到 1 */
export function Bar({ value, label }: { value: number; label: string }) {
  const percent = Math.min(100, Math.max(0, value * 100));
  return (
    <span
      className='ui-bar'
      role='progressbar'
      aria-label={label}
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ width: `${percent.toFixed(1)}%` }} />
    </span>
  );
}

/** 評分；沒有分數就不畫 */
export function Rate({ value }: { value?: string | number | null }) {
  if (!Number(value)) return null;
  return (
    <span className='ui-rate ui-num'>
      <Star className='ui-ic' aria-hidden />
      <span className='ui-vh'>評分</span>
      {Number(value).toFixed(1)}
    </span>
  );
}

/** 頭像；沒有照片就用名字的第一個字 */
export function Avatar({
  name,
  src,
  big,
}: {
  name: string;
  src?: string;
  big?: boolean;
}) {
  return (
    <span className={clsx('ui-av', big && 'ui-xl')} aria-hidden>
      {src ? (
        <ProxyImage originalSrc={src} alt='' referrerPolicy='no-referrer' />
      ) : (
        Array.from(name)[0]
      )}
    </span>
  );
}
