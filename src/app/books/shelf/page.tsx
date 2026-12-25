'use client';

import {
  BookmarkMinus,
  BookmarkPlus,
  RefreshCw,
  Search,
  Unplug,
} from 'lucide-react';
import { useState } from 'react';

import {
  buildBookDetailPath,
  buildBookReadPath,
  cacheBookReadRecord,
  cacheBookShelfItem,
} from '@/lib/book-route-cache.client';

import { BookCard, BookMore, BookRow } from '@/components/books/BookCard';
import {
  type RecordRow,
  percentOf,
  recordRows,
} from '@/components/books/books';
import BooksPage from '@/components/books/BooksPage';
import { useRecords, useShelf } from '@/components/books/use-books';
import { Btn, Empty, Li, Skel } from '@/components/ui';

export default function BooksShelfPage() {
  const shelf = useShelf();
  const records = useRecords();
  const [opened, setOpened] = useState<string | null>(null);

  if (shelf.failed) {
    return (
      <BooksPage tab='shelf'>
        <Empty
          icon={Unplug}
          title='書架讀不到'
          acts={
            <Btn icon={RefreshCw} onClick={shelf.load}>
              再試一次
            </Btn>
          }
        >
          書都還在，等一下再試一次。
        </Empty>
      </BooksPage>
    );
  }
  if (!shelf.data) {
    return (
      <BooksPage tab='shelf'>
        <Skel count={6} />
      </BooksPage>
    );
  }

  const read = new Map(
    recordRows(records.data ?? {}, shelf.data).map((row) => [
      row.storageKey,
      row,
    ])
  );
  const books = Object.entries(shelf.data)
    .map(([key, item]) => {
      const record:
        | Pick<RecordRow, 'progressPercent' | 'saveTime'>
        | undefined =
        read.get(key) ??
        // 紀錄讀不到時，用書架自己記的進度
        (records.failed && item.lastReadTime
          ? {
              progressPercent: item.progressPercent || 0,
              saveTime: item.lastReadTime,
            }
          : undefined);
      return { ...item, key, record };
    })
    .sort(
      (a, b) =>
        (b.record?.saveTime ?? b.saveTime) - (a.record?.saveTime ?? a.saveTime)
    );
  const book = books.find((item) => item.key === opened) ?? null;

  if (books.length === 0) {
    return (
      <BooksPage tab='shelf'>
        <Empty
          icon={BookmarkPlus}
          title='書架還是空的'
          acts={
            <Btn kind='p' icon={Search} href='/books'>
              去找書
            </Btn>
          }
        >
          看到想讀的書，按「加入書架」就會收在這裡。
        </Empty>
      </BooksPage>
    );
  }

  const progress = (record?: Pick<RecordRow, 'progressPercent'>) =>
    record ? (
      <>
        讀到 <span className='ui-num'>{percentOf(record)}%</span>
      </>
    ) : (
      '還沒開始讀'
    );

  return (
    <BooksPage tab='shelf'>
      <div className='ui-bk-hd'>
        <p className='ui-dim'>最近讀的排前面。</p>
      </div>
      <div className='ui-bk-sh ui-grid'>
        {books.map((item) => (
          <BookRow
            key={item.key}
            title={item.title}
            buttonClass='ui-bk-mo'
            onMore={() => setOpened(item.key)}
          >
            <BookCard
              book={item}
              percent={item.record && percentOf(item.record)}
              href={buildBookReadPath(item.sourceId, item.bookId)}
              onOpen={() => {
                cacheBookShelfItem(item);
                const record = read.get(item.key);
                if (record) cacheBookReadRecord(record);
              }}
            >
              <span>
                {item.author || '未知作者'}
                <br />
                {progress(item.record)}
              </span>
            </BookCard>
          </BookRow>
        ))}
      </div>
      <p className='ui-dim ui-bk-ct'>
        共 <span className='ui-num'>{books.length}</span> 本
      </p>

      <BookMore
        book={book}
        sub={
          book && (
            <>
              {book.author || '未知作者'}
              {'　'}
              {progress(book.record)}
              <br />
              {book.sourceName}
            </>
          )
        }
        detail={
          book
            ? {
                href: buildBookDetailPath(book.sourceId, book.bookId),
                onOpen: () => cacheBookShelfItem(book),
              }
            : undefined
        }
        onClose={() => setOpened(null)}
      >
        {book && (
          <Li
            icon={BookmarkMinus}
            name='移出書架'
            sub='讀到哪裡還會留著'
            right=''
            onClick={() => {
              setOpened(null);
              void shelf.drop(book.key, `已把「${book.title}」移出書架`);
            }}
          />
        )}
      </BookMore>
    </BooksPage>
  );
}
