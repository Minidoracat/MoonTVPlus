'use client';

import { BookOpen, Library, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { BookCatalogResult, BookListItem } from '@/lib/book.types';
import {
  buildBookReadPath,
  cacheBookReadRecord,
} from '@/lib/book-route-cache.client';

import { BookCard, Cover, FoundBooks } from '@/components/books/BookCard';
import {
  type RecordRow,
  catalogPath,
  chapterOf,
  percentOf,
  recordRows,
  toCategories,
  whenText,
} from '@/components/books/books';
import BooksPage from '@/components/books/BooksPage';
import { LibrariesLoading, LibraryList } from '@/components/books/Libraries';
import {
  getJson,
  useRecords,
  useShelf,
  useSources,
} from '@/components/books/use-books';
import { useSite } from '@/components/SiteProvider';
import { Act, Bar, Btn, Empty, Note, Rail, Sec, Skel } from '@/components/ui';

/** 書庫自己取的名字五花八門，認得出是「新書」的那一類 */
const NEWEST = /最近|最新|新书|新書|新增|上新|recent|latest|newest/i;

interface Recent {
  items: BookListItem[];
  href: string;
}

/** 書庫最近加入的書；沒有新書那一類，也沒寫日期的，就當作不知道 */
const readRecent = async (sourceId: string): Promise<Recent | null> => {
  const read = (href?: string) =>
    getJson<BookCatalogResult>(
      `/api/books/catalog?${new URLSearchParams({
        sourceId,
        ...(href && { href }),
      })}`
    );
  const root = await read();
  const categories = toCategories(root.navigation).flatMap(
    (item) => item.children ?? [item]
  );
  const newest = categories.find((item) => NEWEST.test(item.title));
  const category = newest ?? categories[0];
  const books = category ? (await read(category.href)).entries : root.entries;
  const items = newest
    ? books
    : books
        .filter((book) => Date.parse(book.updated ?? ''))
        .sort(
          (a, b) => Date.parse(b.updated ?? '') - Date.parse(a.updated ?? '')
        );
  return items.length
    ? {
        items: items.slice(0, 10),
        href: catalogPath(sourceId, category && [category]),
      }
    : null;
};

/** 最上面那本：封面、章名、讀到哪，按哪裡都是接著讀 */
function Current({ record }: { record: RecordRow }) {
  const go = {
    href: buildBookReadPath(record.sourceId, record.bookId),
    onClick: () => cacheBookReadRecord(record),
  };
  const chapter = chapterOf(record);
  return (
    <div className='ui-bk-now'>
      <Act {...go} aria-label={`接著讀${record.title}`}>
        <Cover title={record.title} cover={record.cover} eager />
      </Act>
      <div>
        <Act {...go}>
          <h3>{record.title}</h3>
          <p className='ui-dim'>{record.author || '未知作者'}</p>
        </Act>
        <p className='ui-bk-at'>
          {chapter && (
            <>
              {chapter}
              <br />
            </>
          )}
          <span className='ui-dim'>
            讀到 <span className='ui-num'>{percentOf(record)}%</span>
            {'　'}
            {whenText(record.saveTime)}
          </span>
        </p>
        <Bar value={percentOf(record) / 100} label='讀到哪' />
        <Btn kind='p' icon={BookOpen} {...go}>
          接著讀
        </Btn>
      </div>
    </div>
  );
}

export default function BooksHomePage() {
  const { features } = useSite();
  const sources = useSources();
  const records = useRecords();
  const shelf = useShelf();
  // undefined 還在讀，null 讀不到就整段不出現
  const [recent, setRecent] = useState<Recent | null>();

  const source = sources.data?.find(
    ({ capabilities }) =>
      !capabilities?.lastError && capabilities?.catalogSupported !== false
  );
  const sourceId = source?.id;
  useEffect(() => {
    if (!sourceId) return;
    let cancelled = false;
    setRecent(undefined);
    readRecent(sourceId)
      .catch(() => null)
      .then((result) => !cancelled && setRecent(result));
    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  const [current, ...others] = records.data
    ? recordRows(records.data, shelf.data).filter((record) => record.sourceId)
    : [];

  const reading = records.failed ? (
    <Note
      kind='bad'
      title='上次讀到哪裡，現在讀不到'
      acts={
        <Btn icon={RefreshCw} onClick={records.load}>
          再試一次
        </Btn>
      }
    />
  ) : (
    (!records.data || current) && (
      <Sec title='接著讀' more='/books/history'>
        {current ? (
          <div className='ui-bk-home'>
            <Current record={current} />
            {others.length > 0 && (
              <Rail>
                {others.slice(0, 12).map((record) => (
                  <BookCard
                    key={record.storageKey}
                    book={record}
                    percent={percentOf(record)}
                    href={buildBookReadPath(record.sourceId, record.bookId)}
                    onOpen={() => cacheBookReadRecord(record)}
                  >
                    讀到 <span className='ui-num'>{percentOf(record)}%</span>
                  </BookCard>
                ))}
              </Rail>
            )}
          </div>
        ) : (
          <Skel rail />
        )}
      </Sec>
    )
  );

  if (sources.data?.length === 0) {
    return (
      <BooksPage tab='find'>
        {current && reading}
        <Empty
          icon={Library}
          title='還沒有書庫'
          acts={
            <>
              {features.admin && (
                <Btn icon={Plus} href='/admin?s=books'>
                  去後台加書庫
                </Btn>
              )}
              <Btn icon={RefreshCw} onClick={sources.load}>
                重新整理
              </Btn>
            </>
          }
        >
          接上書庫之後，這裡才會有書。請管理網站的人到後台加入。
        </Empty>
      </BooksPage>
    );
  }

  const withRecent = !!source && recent !== null;
  return (
    <BooksPage tab='find'>
      {reading}
      <div className={withRecent ? 'ui-bk-2' : undefined}>
        <Sec title='書庫'>
          {sources.data && <LibraryList sources={sources.data} />}
          {sources.failed && (
            <Note
              kind='bad'
              title='書庫清單讀不到'
              acts={
                <Btn icon={RefreshCw} onClick={sources.load}>
                  再試一次
                </Btn>
              }
            >
              讀過的書還是可以接著讀。
            </Note>
          )}
          {!sources.data && !sources.failed && <LibrariesLoading />}
        </Sec>
        {withRecent && (
          <Sec
            title='最近加入'
            more={recent?.href}
            extra={<small>{source.name}</small>}
          >
            {recent ? (
              <FoundBooks items={recent.items} shelf={shelf.data} />
            ) : (
              <Skel count={6} />
            )}
          </Sec>
        )}
      </div>
    </BooksPage>
  );
}
