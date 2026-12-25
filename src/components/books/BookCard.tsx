'use client';

import clsx from 'clsx';
import { Ellipsis, Image as ImageIcon, Info } from 'lucide-react';
import { ReactNode, useRef, useState } from 'react';

import type { BookListItem, BookShelfItem } from '@/lib/book.types';
import {
  buildBookDetailPath,
  cacheBookListItem,
} from '@/lib/book-route-cache.client';
import { processImageUrl } from '@/lib/utils';
import { useLongPress } from '@/hooks/useLongPress';

import ImageViewer from '@/components/ImageViewer';
import ProxyImage from '@/components/ProxyImage';
import { Act, Bar, Btn, Li, List, Sheet } from '@/components/ui';

/** 封面。沒有圖或圖壞了，封面的位置直接印書名 */
export function Cover({
  title,
  cover,
  flag,
  eager,
}: {
  title: string;
  cover?: string;
  /** 左上角的字，例：已在書架 */
  flag?: string;
  eager?: boolean;
}) {
  return (
    <span className='ui-im ui-p ui-bk-nc'>
      <span aria-hidden>{title}</span>
      {cover && (
        <ProxyImage
          originalSrc={cover}
          alt=''
          loading={eager ? 'eager' : 'lazy'}
          referrerPolicy='no-referrer'
          onError={(event) => {
            event.currentTarget.dataset.bad = '';
          }}
          onLoad={(event) => {
            delete event.currentTarget.dataset.bad;
          }}
        />
      )}
      {flag && <em className='ui-flag'>{flag}</em>}
    </span>
  );
}

/** 書卡：封面、讀到哪的橫線、書名和下面的小字 */
export function BookCard({
  book,
  percent,
  flag,
  href,
  onOpen,
  children,
}: {
  book: { title: string; cover?: string };
  /** 讀到百分之幾；沒讀過就不給 */
  percent?: number;
  flag?: string;
  href: string;
  /** 換頁前把書的資料先記下來，下一頁靠它認書 */
  onOpen: () => void;
  /** 書名下面的小字 */
  children: ReactNode;
}) {
  return (
    <Act
      className={clsx('ui-pc', percent !== undefined && 'ui-rd')}
      href={href}
      onClick={onOpen}
    >
      <Cover title={book.title} cover={book.cover} flag={flag} />
      {percent !== undefined && <Bar value={percent / 100} label='讀到哪' />}
      <span className='ui-tx'>
        <b>{book.title}</b>
        <small>{children}</small>
      </span>
    </Act>
  );
}

/** 目錄、搜尋結果、最近加入：按了進介紹，已經收的在封面上標出來 */
export function FoundBooks({
  items,
  shelf,
  withSource,
}: {
  items: BookListItem[];
  shelf: Record<string, BookShelfItem> | null;
  /** 不同書庫混在一起時，每本寫是哪個書庫 */
  withSource?: boolean;
}) {
  return (
    <div className='ui-grid'>
      {items.map((item, index) => (
        <BookCard
          key={`${item.sourceId}+${item.id}+${index}`}
          book={item}
          flag={shelf?.[`${item.sourceId}+${item.id}`] ? '已在書架' : undefined}
          href={buildBookDetailPath(item.sourceId, item.id)}
          onOpen={() => cacheBookListItem(item)}
        >
          {item.author || '未知作者'}
          {withSource && (
            <>
              <br />
              {item.sourceName}
            </>
          )}
        </BookCard>
      ))}
    </div>
  );
}

/** 一本書和它的「更多」。長按或按滑鼠右鍵也會打開 */
export function BookRow({
  title,
  className,
  buttonClass,
  onMore,
  children,
}: {
  title: string;
  className?: string;
  buttonClass?: string;
  onMore: () => void;
  /** 整塊可以按的連結 */
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const press = useLongPress({
    onLongPress: onMore,
    // 這個 hook 會吃掉手指按下去的點擊，要自己補回來
    onClick: () =>
      box.current?.querySelector<HTMLElement>('a, button')?.click(),
  });
  return (
    <div
      ref={box}
      className={clsx('ui-bk-press', className)}
      {...press}
      onContextMenu={(event) => {
        event.preventDefault();
        onMore();
      }}
    >
      {children}
      <Btn
        kind='q'
        icon={Ellipsis}
        className={buttonClass}
        aria-label={`${title}，更多`}
        data-button
        onClick={onMore}
      >
        更多
      </Btn>
    </div>
  );
}

/** 封面放大看；book 是 null 就是沒打開 */
export const BigCover = ({
  book,
  onClose,
}: {
  book: { title: string; cover?: string } | null;
  onClose: () => void;
}) => (
  <ImageViewer
    isOpen={!!book}
    onClose={onClose}
    imageUrl={processImageUrl(book?.cover || '')}
    alt={book ? `${book.title}的封面` : ''}
  />
);

/** 一本書的「更多」面板：看介紹、看大張封面，再加上這一頁自己的動作 */
export function BookMore({
  book,
  sub,
  detail,
  onClose,
  before,
  children,
}: {
  /** null 就是沒打開 */
  book: { title: string; cover?: string } | null;
  sub?: ReactNode;
  /** 「看書本介紹」去哪；介紹頁自己用就不給 */
  detail?: { href: string; onOpen: () => void };
  onClose: () => void;
  before?: ReactNode;
  children?: ReactNode;
}) {
  const [big, setBig] = useState<typeof book>(null);
  return (
    <>
      <Sheet open={!!book} onClose={onClose} title={book?.title} sub={sub}>
        <List>
          {before}
          {detail && (
            <Li
              icon={Info}
              name='看書本介紹'
              href={detail.href}
              onClick={detail.onOpen}
            />
          )}
          {book?.cover && (
            <Li
              icon={ImageIcon}
              name='看大張封面'
              onClick={() => {
                setBig(book);
                onClose();
              }}
            />
          )}
          {children}
        </List>
      </Sheet>
      <BigCover book={big} onClose={() => setBig(null)} />
    </>
  );
}
