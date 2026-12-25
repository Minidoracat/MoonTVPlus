'use client';

import clsx from 'clsx';
import {
  type LucideIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ImageOff,
  Info,
  Play,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, Fragment, useRef } from 'react';

import { type ActProps, Act, Avatar, Bar, Btn, Rate, useFade } from './base';
import ProxyImage from '../ProxyImage';

/** 一段內容：標題、右邊「看全部」、內容 */
export function Sec({
  title,
  more,
  moreText = '看全部',
  extra,
  id,
  className,
  children,
}: {
  title: ReactNode;
  more?: string;
  moreText?: string;
  /** 標題右邊的分頁、下拉、按鈕 */
  extra?: ReactNode;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={clsx('ui-sec', className)}>
      <div className='ui-sec-h'>
        <h2>{title}</h2>
        {extra}
        {more && (
          <Act className='ui-see' href={more}>
            {moreText}
            <ChevronRight className='ui-ic' aria-hidden />
          </Act>
        )}
      </div>
      {children}
    </section>
  );
}

/** 左右滑的一排卡片；電腦沒有觸控板也能按兩邊的箭頭 */
export function Rail({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFade(ref);
  const step = (direction: number) => () =>
    ref.current?.scrollBy({
      left: direction * ref.current.clientWidth * 0.85,
      behavior: 'smooth',
    });
  return (
    <div className='ui-rail-w'>
      <div ref={ref} className={clsx('ui-rail', className)}>
        {children}
      </div>
      <button
        type='button'
        className='ui-rail-b ui-l'
        aria-label='往前看'
        onClick={step(-1)}
      >
        <ChevronLeft className='ui-ic' aria-hidden />
      </button>
      <button
        type='button'
        className='ui-rail-b'
        aria-label='往後看'
        onClick={step(1)}
      >
        <ChevronRight className='ui-ic' aria-hidden />
      </button>
    </div>
  );
}

/** p 直式海報 2:3、b 橫式劇照 16:9、s 方形封面、q 直式短劇 9:16 */
export type PicKind = 'p' | 'b' | 's' | 'q';

/** 圖片。沒有圖或載入失敗就露出底下的圖示 */
export function Pic({
  src,
  alt = '',
  kind = 'p',
  eager,
  children,
}: {
  src?: string;
  alt?: string;
  kind?: PicKind;
  /** 一進來就看得到的大圖，不要延後載入 */
  eager?: boolean;
  /** 疊在圖上的角標、播放鈕 */
  children?: ReactNode;
}) {
  return (
    <span className={clsx('ui-im', `ui-${kind}`)}>
      <ImageOff className='ui-ic ui-im-i' aria-hidden />
      {src && (
        <ProxyImage
          originalSrc={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          referrerPolicy='no-referrer'
          onError={(event) => {
            event.currentTarget.dataset.bad = '';
          }}
          onLoad={({ currentTarget: image }) => {
            delete image.dataset.bad;
            // 橫框裡放到直式海報：CSS 依這個記號決定怎麼擺
            const frame = image.closest<HTMLElement>('.ui-im.ui-b');
            if (!frame) return;
            const tall = image.naturalHeight > image.naturalWidth;
            frame.toggleAttribute('data-tall', tall);
            frame.style.setProperty(
              '--im',
              tall ? `url(${JSON.stringify(image.currentSrc)})` : ''
            );
          }}
        />
      )}
      {children}
    </span>
  );
}

interface CardProps extends ActProps {
  name: string;
  src?: string;
  kind?: PicKind;
  /** 片名下面那一行 */
  meta?: ReactNode;
  /** 圖角的小標，一張圖最多一個 */
  flag?: ReactNode;
}

/** 海報卡：圖、片名、一行說明 */
export function Poster({
  name,
  src,
  kind = 'p',
  meta,
  flag,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <Act {...rest} className={clsx('ui-pc', className)}>
      <Pic src={src} kind={kind}>
        {flag && <em className='ui-flag'>{flag}</em>}
      </Pic>
      <span className='ui-tx'>
        <b>{name}</b>
        {meta && <small>{meta}</small>}
        {children}
      </span>
    </Act>
  );
}

/** 接著看的卡：按了直接播。progress 是 0 到 1 */
export function Resume({
  name,
  src,
  meta,
  flag,
  progress,
  className,
  ...rest
}: CardProps & { progress: number }) {
  return (
    <Act {...rest} className={clsx('ui-rc', className)}>
      <Pic src={src} kind='b'>
        {flag && <em className='ui-flag'>{flag}</em>}
        <span className='ui-go'>
          <Play className='ui-ic' aria-hidden />
        </span>
      </Pic>
      <Bar value={progress} label='已看進度' />
      <span className='ui-tx'>
        <b>{name}</b>
        <small>{meta}</small>
      </span>
    </Act>
  );
}

/** 接著讀的卡（漫畫、電子書） */
export function Reading({
  name,
  src,
  meta,
  flag,
  progress,
  kind = 'p',
  className,
  ...rest
}: CardProps & { progress: number }) {
  return (
    <Act {...rest} className={clsx('ui-pc ui-rd', className)}>
      <Pic src={src} kind={kind}>
        {flag && <em className='ui-flag'>{flag}</em>}
      </Pic>
      <Bar value={progress} label='已讀進度' />
      <span className='ui-tx'>
        <b>{name}</b>
        <small>{meta}</small>
      </span>
    </Act>
  );
}

/** 選集的一列。state 是右邊那句：播放中、看完了、看到 12 分 */
export function Ep({
  no,
  name,
  state,
  on,
  className,
  ...rest
}: ActProps & {
  no: ReactNode;
  name: ReactNode;
  state?: ReactNode;
  on?: boolean;
}) {
  return (
    <Act
      {...rest}
      aria-current={on || undefined}
      className={clsx('ui-ep', on && 'ui-on', className)}
    >
      <span className='ui-n ui-num'>{no}</span>
      <span className='ui-t'>{name}</span>
      <span className='ui-s'>
        {on ? (
          <>
            <Play className='ui-ic ui-f' aria-hidden />
            播放中
          </>
        ) : (
          state
        )}
      </span>
    </Act>
  );
}

/** 看完的集數收成一列，打開一頁就看得到正在播的那集 */
export function EpFold({
  from,
  to,
  unit = '集',
  onOpen,
}: {
  from: number;
  to: number;
  unit?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type='button'
      className='ui-ep ui-fold'
      aria-expanded={false}
      onClick={onOpen}
    >
      <span className='ui-n'>
        <Check className='ui-ic' aria-hidden />
      </span>
      <span className='ui-t'>
        第{' '}
        <span className='ui-num'>{from === to ? from : `${from}–${to}`}</span>{' '}
        {unit}都看完了
      </span>
      <span className='ui-s'>
        展開
        <ChevronDown className='ui-ic' aria-hidden />
      </span>
    </button>
  );
}

/** 清單。title 是上面那行小標 */
export function List({
  title,
  className,
  children,
}: {
  title?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      {title && <h3 className='ui-lt'>{title}</h3>}
      <div className={clsx('ui-list', className)}>{children}</div>
    </>
  );
}

/** 清單的一列，整列可以按。right 不給就是右箭頭；static 是只給看、不能按 */
export function Li({
  icon: Icon,
  thumb,
  name,
  sub,
  right,
  on,
  plain,
  className,
  ...rest
}: ActProps & {
  icon?: LucideIcon;
  /** 左邊的小圖：<Pic kind='p' …/> */
  thumb?: ReactNode;
  name: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  on?: boolean;
  /** 只給看，不能按（右邊另外有自己的按鈕） */
  plain?: boolean;
}) {
  const body = (
    <>
      {thumb}
      {!thumb && Icon && (
        <span className='ui-li-i'>
          <Icon className='ui-ic' aria-hidden />
        </span>
      )}
      <span className='ui-li-t'>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
      {right ??
        (!plain && <ChevronRight className='ui-ic ui-chev' aria-hidden />)}
    </>
  );
  const classes = clsx('ui-li', on && 'ui-on', className);
  if (plain) {
    return (
      <div {...rest} className={classes}>
        {body}
      </div>
    );
  }
  return (
    <Act {...rest} aria-current={on || undefined} className={classes}>
      {body}
    </Act>
  );
}

/** 可以收起來的一段（進階選項） */
export function Fold({
  title,
  sub,
  open,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className='ui-fold' open={open}>
      <summary>
        <span className='ui-li-t'>
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </span>
        <ChevronDown className='ui-ic' aria-hidden />
      </summary>
      <div className='ui-fold-b'>{children}</div>
    </details>
  );
}

/** 名稱和內容的對照；內容是空的那列不畫 */
export function Kv({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className='ui-kv'>
      {rows.map(([name, value]) =>
        value === undefined || value === null || value === '' ? null : (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        )
      )}
    </dl>
  );
}

const NOTE_ICON = {
  bad: CircleAlert,
  warn: TriangleAlert,
  ok: CircleCheck,
  info: Info,
};

/** 一段提醒：發生什麼、可以怎麼做、按鈕 */
export function Note({
  kind = 'info',
  title,
  acts,
  children,
}: {
  kind?: 'bad' | 'warn' | 'ok' | 'info';
  title: ReactNode;
  acts?: ReactNode;
  children?: ReactNode;
}) {
  const Icon = NOTE_ICON[kind];
  return (
    <div
      className={clsx('ui-note', `ui-${kind}`)}
      role={kind === 'bad' ? 'alert' : 'status'}
    >
      <Icon className='ui-ic' aria-hidden />
      <div>
        <b>{title}</b>
        {children && <p>{children}</p>}
        {acts && <div className='ui-acts'>{acts}</div>}
      </div>
    </div>
  );
}

/** 沒有東西的時候：說明為什麼空的、下一步按哪裡 */
export function Empty({
  icon: Icon,
  title,
  acts,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  acts?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className='ui-empty'>
      <span className='ui-em-i'>
        <Icon className='ui-ic' aria-hidden />
      </span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {acts && <div className='ui-acts'>{acts}</div>}
    </div>
  );
}

/** 載入中的灰底格子 */
export function Skel({
  count = 6,
  kind = 'p',
  rail,
}: {
  count?: number;
  kind?: PicKind;
  rail?: boolean;
}) {
  return (
    <div
      className={rail ? 'ui-rail' : 'ui-grid'}
      role='status'
      aria-label='載入中'
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={clsx('ui-sk', kind === 'b' ? 'ui-rc' : 'ui-pc')}
        >
          <span className={clsx('ui-im', `ui-${kind}`)} />
          <span className='ui-tx'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}

/** 左邊分類、右邊內容（設定、後台）；手機變成上面可以滑的一排 */
export function Split({
  items,
  value,
  label,
  children,
}: {
  items: { value: string; label: ReactNode; href: string; icon?: LucideIcon }[];
  value: string;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useFade(ref);
  return (
    <div className='ui-split'>
      <nav ref={ref} className='ui-sp-n' aria-label={label}>
        {items.map(({ icon: Icon, ...item }) => {
          const on = item.value === value;
          return (
            <Act
              key={item.value}
              href={item.href}
              aria-current={on ? 'page' : undefined}
              className={on ? 'ui-on' : undefined}
            >
              {Icon && <Icon className='ui-ic' aria-hidden />}
              <span>{item.label}</span>
            </Act>
          );
        })}
      </nav>
      <div className='ui-sp-b'>{children}</div>
    </div>
  );
}

/** 上一頁、下一頁 */
export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
}) {
  if (total < 2) return null;
  return (
    <div className='ui-pg'>
      <Btn
        sm
        icon={ChevronLeft}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        上一頁
      </Btn>
      <span>
        第 <b className='ui-num'>{page}</b> 頁，共{' '}
        <span className='ui-num'>{total}</span> 頁
      </span>
      <Btn
        sm
        icon={ChevronRight}
        disabled={page >= total}
        onClick={() => onChange(page + 1)}
      >
        下一頁
      </Btn>
    </div>
  );
}

/** 表格；手機自動變成一張張小卡（欄名在左、內容在右），第一欄是主角 */
export function Tbl({
  head,
  rows,
  picked,
  onPick,
}: {
  head: ReactNode[];
  /** pickable: false 的列不能勾，全選也不算它 */
  rows: {
    id: string;
    cells: ReactNode[];
    label?: string;
    pickable?: boolean;
  }[];
  /** 要勾選時才給：勾了哪幾列的 id */
  picked?: Set<string>;
  onPick?: (picked: Set<string>) => void;
}) {
  const pick = (ids: string[], on: boolean) => {
    const next = new Set(picked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onPick?.(next);
  };
  const pickable = rows.filter((row) => row.pickable !== false);
  return (
    <div className='ui-tbl-w'>
      <table className='ui-tbl'>
        <thead>
          <tr>
            {picked && (
              <th className='ui-ck'>
                <input
                  type='checkbox'
                  aria-label='全選'
                  checked={
                    pickable.length > 0 &&
                    pickable.every((row) => picked.has(row.id))
                  }
                  onChange={(event) =>
                    pick(
                      pickable.map((row) => row.id),
                      event.target.checked
                    )
                  }
                />
              </th>
            )}
            {head.map((name, index) => (
              <th key={index}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {picked && (
                <td className='ui-ck'>
                  {row.pickable !== false && (
                    <input
                      type='checkbox'
                      aria-label={`選「${row.label ?? row.id}」`}
                      checked={picked.has(row.id)}
                      onChange={(event) => pick([row.id], event.target.checked)}
                    />
                  )}
                </td>
              )}
              {row.cells.map((cell, index) => (
                <td
                  key={index}
                  data-l={typeof head[index] === 'string' ? head[index] : ''}
                  className={index ? undefined : 'ui-k'}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 演員、導演 */
export function Person({
  name,
  role,
  src,
  ...rest
}: ActProps & { name: string; role?: string; src?: string }) {
  return (
    <Act {...rest} className='ui-ps'>
      {src ? (
        <span className='ui-av'>
          <ProxyImage originalSrc={src} alt='' referrerPolicy='no-referrer' />
        </span>
      ) : (
        <Avatar name={name} />
      )}
      <b>{name}</b>
      {role && <small>{role}</small>}
    </Act>
  );
}

/** 留言、短評。換行照原文 */
export function Cmt({
  name,
  stars,
  time,
  right,
  children,
}: {
  name: string;
  stars?: number;
  time?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='ui-cm'>
      <Avatar name={name} />
      <div>
        <p className='ui-cm-h'>
          <b>{name}</b>
          <Rate value={stars} />
          {time && <small>{time}</small>}
          {right}
        </p>
        <p>
          {typeof children === 'string'
            ? children.split('\n').map((line, index) => (
                <Fragment key={index}>
                  {index > 0 && <br />}
                  {line}
                </Fragment>
              ))
            : children}
        </p>
      </div>
    </div>
  );
}
