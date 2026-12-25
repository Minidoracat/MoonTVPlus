'use client';

import {
  BookOpen,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
  Unplug,
} from 'lucide-react';
import { useState } from 'react';

import {
  buildBookDetailPath,
  buildBookReadPath,
  cacheBookReadRecord,
} from '@/lib/book-route-cache.client';

import { BookMore, BookRow, Cover } from '@/components/books/BookCard';
import {
  type RecordRow,
  chapterOf,
  daysAgo,
  percentOf,
  recordRows,
  whenText,
} from '@/components/books/books';
import BooksPage from '@/components/books/BooksPage';
import DeviceBooks from '@/components/books/DeviceBooks';
import { useRecords, useShelf } from '@/components/books/use-books';
import { Act, Bar, Btn, Empty, Li, List, Sheet, Skel } from '@/components/ui';

const DAYS = ['今天', '昨天', '更早'];

export default function BookHistoryPage() {
  const records = useRecords();
  const shelf = useShelf();
  const [opened, setOpened] = useState<string | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [device, setDevice] = useState(false);

  const rows = recordRows(records.data ?? {}, shelf.data);
  const book = rows.find((row) => row.storageKey === opened) ?? null;
  const lostBook = rows.find((row) => row.storageKey === lost);
  const about = (row: RecordRow) =>
    [row.author || '未知作者', chapterOf(row)].filter(Boolean).join('　');

  const now = Date.now();
  const days = DAYS.map((title, day) => ({
    title,
    rows: rows.filter((row) => Math.min(2, daysAgo(row.saveTime, now)) === day),
  })).filter((day) => day.rows.length > 0);

  const line = (row: RecordRow) => (
    <>
      <Cover title={row.title} cover={row.cover} />
      <span className='ui-li-t'>
        <b>{row.title}</b>
        <small>{about(row)}</small>
        <Bar value={percentOf(row) / 100} label='讀到哪' />
        <small>
          讀到 <span className='ui-num'>{percentOf(row)}%</span>
          {'　' + whenText(row.saveTime, now)}
        </small>
      </span>
    </>
  );

  let body = <Skel count={6} />;
  if (records.failed) {
    body = (
      <Empty
        icon={Unplug}
        title='紀錄讀不到'
        acts={
          <Btn icon={RefreshCw} onClick={records.load}>
            再試一次
          </Btn>
        }
      >
        讀到哪裡都還留著，等一下再試一次。
      </Empty>
    );
  } else if (records.data && rows.length === 0) {
    body = (
      <Empty
        icon={BookOpen}
        title='還沒有讀過的書'
        acts={
          <Btn kind='p' icon={Search} href='/books'>
            去找書
          </Btn>
        }
      >
        打開一本書之後，讀到哪裡會自動記在這裡。
      </Empty>
    );
  } else if (records.data) {
    body = (
      <>
        {days.map((day) => (
          <section key={day.title} className='ui-bk-day'>
            <h3 className='ui-lt'>{day.title}</h3>
            <div className='ui-bk-hs'>
              {day.rows.map((row) => (
                <BookRow
                  key={row.storageKey}
                  title={row.title}
                  className='ui-bk-h'
                  onMore={() => setOpened(row.storageKey)}
                >
                  {row.sourceId && row.bookId ? (
                    <Act
                      href={buildBookReadPath(row.sourceId, row.bookId)}
                      onClick={() => cacheBookReadRecord(row)}
                    >
                      {line(row)}
                    </Act>
                  ) : (
                    <Act onClick={() => setLost(row.storageKey)}>
                      {line(row)}
                    </Act>
                  )}
                </BookRow>
              ))}
            </div>
          </section>
        ))}
        <p className='ui-dim ui-bk-ct'>
          共 <span className='ui-num'>{rows.length}</span> 本
        </p>
      </>
    );
  }

  return (
    <BooksPage tab='history'>
      <div className='ui-bk-hd'>
        {rows.length > 0 && (
          <p className='ui-dim'>按一下就從停下來的地方接著讀。</p>
        )}
        <Btn icon={HardDrive} onClick={() => setDevice(true)}>
          存在這台裝置的書
        </Btn>
      </div>
      {body}

      <BookMore
        book={book}
        sub={
          book && (
            <>
              {about(book)}
              <br />
              {book.sourceName || '這筆沒記下是哪個書庫'}
            </>
          )
        }
        detail={
          book?.sourceId && book.bookId
            ? {
                href: buildBookDetailPath(book.sourceId, book.bookId),
                onOpen: () => cacheBookReadRecord(book),
              }
            : undefined
        }
        onClose={() => setOpened(null)}
      >
        {book && (
          <Li
            icon={Trash2}
            name={<span className='ui-bad-t'>刪除這筆紀錄</span>}
            sub='讀到哪會一起刪掉'
            right=''
            onClick={() => {
              setOpened(null);
              void records.drop(
                book.storageKey,
                `已刪除「${book.title}」的紀錄`
              );
            }}
          />
        )}
      </BookMore>
      <Sheet
        open={!!lostBook}
        onClose={() => setLost(null)}
        title={lostBook?.title}
        sub='這筆紀錄沒記下是哪個書庫，沒辦法直接打開'
      >
        <List>
          {lostBook && (
            <Li
              icon={Search}
              name='找這本書'
              sub='在每個書庫用書名找一次'
              href={`/books/search?${new URLSearchParams({
                q: lostBook.title,
              })}`}
            />
          )}
        </List>
      </Sheet>
      <DeviceBooks open={device} onClose={() => setDevice(false)} />
    </BooksPage>
  );
}
