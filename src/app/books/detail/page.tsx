'use client';

import {
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronsDown,
  Download,
  Ellipsis,
  ExternalLink,
  FileText,
  RefreshCw,
  Unplug,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import '@/styles/ui/film.css';
import '@/styles/ui/manga.css';

import type {
  BookAcquisitionLink,
  BookChapter,
  BookDetail,
} from '@/lib/book.types';
import {
  type CachedBookFile,
  listCachedBookFiles,
} from '@/lib/book-cache.client';
import {
  buildBookReadPath,
  cacheBookDetail,
  cacheBookReadRecord,
  getBookRouteCache,
} from '@/lib/book-route-cache.client';
import { fetchWithAuth } from '@/lib/db.client';

import { BigCover, BookMore, Cover } from '@/components/books/BookCard';
import {
  chapterMark,
  chapterOf,
  formatName,
  linkKind,
  percentOf,
  recordRows,
  sizeText,
  whenText,
} from '@/components/books/books';
import BooksPage from '@/components/books/BooksPage';
import { getJson, useRecords, useShelf } from '@/components/books/use-books';
import {
  Act,
  Bar,
  Btn,
  Empty,
  EpFold,
  Li,
  List,
  Note,
  Sec,
  toast,
} from '@/components/ui';

/** 章節一次先列這麼多，整本連載動輒上千章 */
const CHAPTERS = 12;

const fetchFile = async (book: BookDetail, link: BookAcquisitionLink) => {
  const response = await fetchWithAuth('/api/books/file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceId: book.sourceId,
      bookId: book.id,
      format: linkKind(link) ?? null,
      href: link.href,
    }),
  });
  return { blob: await response.blob(), headers: response.headers };
};

/** 書庫給的檔名；沒給就用書名 */
const fileName = (
  disposition: string | null,
  book: BookDetail,
  link: BookAcquisitionLink
) => {
  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      // 編碼壞了，看下面另一種寫法
    }
  }
  const plain = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  if (plain) return plain;
  const name = formatName(link);
  const extension = /^[A-Z\d]+$/.test(name) ? `.${name.toLowerCase()}` : '';
  return `${
    book.title.replace(/[/\\:*?"<>|]/g, '_').trim() || 'book'
  }${extension}`;
};

const download = async (book: BookDetail, link: BookAcquisitionLink) => {
  toast(`開始下載「${book.title}」`);
  try {
    const { blob, headers } = await fetchFile(book, link);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName(headers.get('content-disposition'), book, link);
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    toast(`「${book.title}」沒有下載下來，再試一次`, { bad: true });
  }
};

const openPdf = async (book: BookDetail, link: BookAcquisitionLink) => {
  // 要在按下去的當下就開分頁，等檔案下載完才開會被瀏覽器擋掉
  const tab = window.open('', '_blank');
  if (!tab) {
    toast('瀏覽器擋住了新分頁，允許後再按一次', { bad: true });
    return;
  }
  tab.document.title = book.title;
  tab.document.body.textContent = '正在打開 PDF…';
  try {
    const { blob } = await fetchFile(book, link);
    // 指定類型：書庫回的如果是網頁，也不會在這個網站的權限下執行
    const url = URL.createObjectURL(
      new Blob([blob], { type: 'application/pdf' })
    );
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    tab.close();
    toast('PDF 打不開，再試一次', { bad: true });
  }
};

/** 書本資料。上一頁給過的先顯示，再等書庫的完整介紹 */
function useBook(sourceId: string, bookId: string) {
  const [book, setBook] = useState<BookDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const load = useCallback(() => {
    const known = getBookRouteCache(sourceId, bookId);
    setBook(
      known?.title
        ? {
            id: bookId,
            sourceId,
            sourceName: known.sourceName || '',
            title: known.title,
            author: known.author,
            cover: known.cover,
            summary: known.summary,
            detailHref: known.detailHref,
            acquisitionLinks: known.acquisitionLinks ?? [],
          }
        : null
    );
    if (!sourceId || !bookId) {
      setState('failed');
      return;
    }
    setState('loading');
    let cancelled = false;
    getJson<BookDetail>('/api/books/detail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId,
        bookId,
        href: known?.detailHref,
        title: known?.title,
        author: known?.author,
        cover: known?.cover,
        summary: known?.summary,
        acquisitionLinks: known?.acquisitionLinks || [],
      }),
    }).then(
      (detail) => {
        if (cancelled) return;
        setBook(detail);
        setState('ready');
        cacheBookDetail(detail);
      },
      () => !cancelled && setState('failed')
    );
    return () => {
      cancelled = true;
    };
  }, [sourceId, bookId]);
  useEffect(load, [load]);

  return { book, state, load };
}

/** 連載的章節；book 是 null 就是這本不是連載 */
function useChapters(book: BookDetail | null) {
  const [chapters, setChapters] = useState<BookChapter[] | null>(null);
  const [failed, setFailed] = useState(false);
  const sourceId = book?.sourceId;
  const bookId = book?.id;

  const load = useCallback(() => {
    setChapters(null);
    setFailed(false);
    if (!sourceId || !bookId) return;
    let cancelled = false;
    getJson<{ chapters?: BookChapter[] }>(
      `/api/books/read/chapters?${new URLSearchParams({ sourceId, bookId })}`,
      { cache: 'no-store' }
    ).then(
      (data) => !cancelled && setChapters(data.chapters ?? []),
      () => !cancelled && setFailed(true)
    );
    return () => {
      cancelled = true;
    };
  }, [sourceId, bookId]);
  useEffect(load, [load]);

  return { chapters, failed, load };
}

export default function BookDetailPage() {
  const params = useSearchParams();
  const sourceId = params.get('sourceId') || '';
  const bookId = params.get('bookId') || '';
  const key = `${sourceId}+${bookId}`;

  const { book, state, load } = useBook(sourceId, bookId);
  const shelf = useShelf();
  const records = useRecords();
  const [files, setFiles] = useState<CachedBookFile[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [more, setMore] = useState(false);
  const [big, setBig] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    listCachedBookFiles()
      .then(setFiles)
      .catch(() => undefined);
  }, []);

  const links = book?.acquisitionLinks ?? [];
  const readable = links.find(linkKind);
  const kind = readable && linkKind(readable);
  const record = recordRows(records.data ?? {}, shelf.data).find(
    (item) => item.storageKey === key
  );
  const serial = useChapters(kind === 'chapters' && book ? book : null);
  const chapters = serial.chapters ?? [];

  const chapter = record ? chapterOf(record) : '';
  const readHref = record?.chapterHref || record?.locator?.href;
  const at = record ? chapters.findIndex((item) => item.href === readHref) : -1;

  if (!book) {
    return (
      <BooksPage title='書本介紹' back='/books' zone={null}>
        {state === 'failed' ? (
          <Empty
            icon={Unplug}
            title='讀不到這本書'
            acts={
              <>
                <Btn icon={RefreshCw} onClick={load}>
                  再試一次
                </Btn>
                <Btn href='/books'>換別本書</Btn>
              </>
            }
          >
            書庫沒有回應，或這本書已經不在那裡了。
          </Empty>
        ) : (
          <div className='ui-fa-dt' role='status' aria-label='載入中'>
            <div className='ui-fa-po'>
              <Cover title='' />
            </div>
            <div className='ui-fa-hd ui-fa-ln'>
              <span className='ui-sk' />
              <span className='ui-sk' />
            </div>
          </div>
        )}
      </BooksPage>
    );
  }

  const remember = () => {
    cacheBookDetail(book);
    // 上一頁只給了紀錄、書庫又連不上時，閱讀頁要靠紀錄裡的檔案位置
    if (record && !readable) cacheBookReadRecord(record);
  };
  // 介紹還沒讀到或讀不到，但以前讀過，照樣可以打開
  const canRead = !!readable || (!!record && state !== 'ready');
  let mark = chapterMark(chapter);
  if (!mark && at >= 0) mark = `第 ${at + 1} 章`;
  if (!record) mark = chapterMark(chapters[0]?.title ?? '');
  // 「第五章」已經寫在按鈕上，下面只寫章名
  const chapterName = chapter
    .slice(chapter.startsWith(mark) ? mark.length : 0)
    .replace(/^[\s:：、.-]+/, '');

  const onShelf = !!shelf.data?.[key];
  const toggleShelf = () => {
    if (onShelf) return shelf.drop(key, `已把「${book.title}」移出書架`);
    cacheBookDetail(book);
    return shelf.put(key, {
      sourceId,
      sourceName: book.sourceName,
      bookId,
      title: book.title,
      author: book.author,
      cover: book.cover,
      format: kind ?? record?.format,
      detailHref: book.detailHref,
      acquisitionHref: readable?.href ?? record?.acquisitionHref,
      saveTime: Date.now(),
    });
  };

  // 連載沒有檔案；站上打不開的格式還是可以下載回去用別的程式看
  const fileLinks = links.filter((link) => linkKind(link) !== 'chapters');
  const file = kind === 'chapters' ? undefined : readable ?? fileLinks[0];
  const save = async () => {
    if (!file || downloading) return;
    setDownloading(true);
    await download(book, file);
    setDownloading(false);
  };
  const saved = (link: BookAcquisitionLink) =>
    files.find(
      (item) =>
        item.sourceId === sourceId &&
        item.bookId === bookId &&
        item.format === linkKind(link)
    );
  const size = (item?: CachedBookFile) =>
    item && <span className='ui-num'>{sizeText(item.size)}</span>;

  const from = showPast ? 0 : Math.max(0, at);
  const shown = chapters.slice(from, showAll ? undefined : from + CHAPTERS);
  const tags = (book.categories || book.tags || []).join('　');

  return (
    <BooksPage title='書本介紹' back='/books' zone={null}>
      <div className='ui-fa-dt'>
        <div className='ui-fa-po'>
          {book.cover ? (
            <button
              type='button'
              className='ui-bk-cv'
              aria-label='看大張封面'
              onClick={() => setBig(true)}
            >
              <Cover title={book.title} cover={book.cover} eager />
            </button>
          ) : (
            <Cover title={book.title} />
          )}
        </div>
        <div className='ui-fa-hd'>
          <h1>{book.title}</h1>
          <p>{book.author || '未知作者'}</p>
          <p className='ui-dim'>
            {book.sourceName}
            {tags && (
              <>
                <br />
                {tags}
              </>
            )}
          </p>
        </div>
        <div className='ui-fa-ac'>
          {(canRead || state === 'loading') && (
            <div className='ui-fa-go'>
              <Btn
                kind='p'
                icon={BookOpen}
                busy={!canRead}
                href={canRead ? buildBookReadPath(sourceId, bookId) : undefined}
                onClick={remember}
              >
                {record ? '接著讀' : '開始讀'}
                {mark && '　' + mark}
              </Btn>
              {record && (
                <div className='ui-fa-pr'>
                  <Bar value={percentOf(record) / 100} label='讀到哪' />
                  <small>
                    讀到 <span className='ui-num'>{percentOf(record)}%</span>
                    {chapterName && `，${chapterName}`}
                    {'　' + whenText(record.saveTime)}
                  </small>
                </div>
              )}
            </div>
          )}
          <div className='ui-fa-tw'>
            <Btn
              icon={onShelf ? Check : BookmarkPlus}
              on={onShelf}
              disabled={!shelf.data}
              className={file ? undefined : 'ui-bk-one'}
              onClick={toggleShelf}
            >
              {onShelf ? '已在書架' : '加入書架'}
            </Btn>
            {file &&
              (record ? (
                <Btn icon={Ellipsis} onClick={() => setMore(true)}>
                  更多
                </Btn>
              ) : (
                <Btn icon={Download} busy={downloading} onClick={save}>
                  {downloading ? '下載中' : '下載'}
                </Btn>
              ))}
          </div>
        </div>
        <div className='ui-fa-in'>
          <p className='ui-bk-in'>
            {book.summary ||
              (state === 'loading' ? '正在讀取介紹…' : '這本書沒有附介紹。')}
          </p>
        </div>
        <div className='ui-fa-mn'>
          {state === 'failed' && (
            <Note
              kind='warn'
              title={`${book.sourceName || '書庫'}連不上`}
              acts={
                <>
                  <Btn icon={RefreshCw} onClick={load}>
                    再試一次
                  </Btn>
                  <Btn href='/books'>換別本書</Btn>
                </>
              }
            >
              上面是之前記下來的資料，可能不完整。
            </Note>
          )}
          {state === 'ready' && links.length === 0 && (
            <Note
              kind='warn'
              title='這本書沒有可以讀的檔案'
              acts={<Btn href='/books'>換別本書</Btn>}
            >
              書庫只有介紹，沒有附上書。
            </Note>
          )}
          {fileLinks.length > 0 && (
            <List title='檔案格式'>
              {fileLinks.map((link) => {
                const format = linkKind(link);
                const stored = format && saved(link);
                const name = formatName(link);
                if (format === 'pdf') {
                  return (
                    <Li
                      key={link.href + link.type}
                      icon={FileText}
                      name={name}
                      sub={
                        <>
                          會在新的分頁打開{stored && '　'}
                          {size(stored)}
                        </>
                      }
                      right={
                        <ExternalLink className='ui-ic ui-chev' aria-hidden />
                      }
                      onClick={() => openPdf(book, link)}
                    />
                  );
                }
                let sub: React.ReactNode = '這個格式在這裡打不開';
                if (stored)
                  sub = (
                    <>
                      已經存在這台裝置{'　'}
                      {size(stored)}
                    </>
                  );
                else if (format) sub = '打開後會留一份在這台裝置';
                return (
                  <Li
                    key={link.href + link.type}
                    plain
                    icon={format ? BookOpen : FileText}
                    name={name}
                    sub={sub}
                  />
                );
              })}
            </List>
          )}
        </div>
        {kind === 'chapters' && (
          <div className='ui-fa-rs ui-chs'>
            {serial.failed || serial.chapters?.length === 0 ? (
              <Empty
                icon={serial.failed ? Unplug : BookOpen}
                title={serial.failed ? '章節讀不到' : '這本還沒有章節'}
                acts={
                  <>
                    <Btn icon={RefreshCw} onClick={serial.load}>
                      再試一次
                    </Btn>
                    <Btn href='/books'>換別本書</Btn>
                  </>
                }
              >
                {serial.failed
                  ? '那邊的網站沒有回應，可以晚點再試，或換別的書庫找同一本。'
                  : '那邊的網站沒有給章節，換別的書庫找同一本看看。'}
              </Empty>
            ) : (
              <Sec
                title='章節'
                extra={
                  <span className='ui-dim' role='status'>
                    {serial.chapters ? (
                      <>
                        共 <span className='ui-num'>{chapters.length}</span> 章
                      </>
                    ) : (
                      '正在讀取'
                    )}
                  </span>
                }
              >
                {chapters.length > 0 && (
                  <div className='ui-list'>
                    {from > 0 && (
                      <EpFold
                        from={1}
                        to={from}
                        unit='章'
                        onOpen={() => setShowPast(true)}
                      />
                    )}
                    {shown.map((item, index) => {
                      const on = from + index === at;
                      return (
                        <Act
                          key={item.href}
                          className={on ? 'ui-ep ui-on' : 'ui-ep'}
                          aria-current={on || undefined}
                          href={buildBookReadPath(sourceId, bookId, item.href)}
                          onClick={remember}
                        >
                          <span className='ui-n ui-num'>
                            {from + index + 1}
                          </span>
                          <span className='ui-t'>{item.title}</span>
                          {on && <span className='ui-s'>讀到這裡</span>}
                        </Act>
                      );
                    })}
                  </div>
                )}
              </Sec>
            )}
            {from + shown.length < chapters.length && (
              <div className='ui-bk-gap'>
                <Btn
                  wide
                  icon={ChevronsDown}
                  onClick={() => {
                    setShowPast(true);
                    setShowAll(true);
                  }}
                >
                  看全部 <span className='ui-num'>{chapters.length}</span> 章
                </Btn>
              </div>
            )}
          </div>
        )}
      </div>

      <BookMore
        book={more ? book : null}
        sub={onShelf && '放在書架上，下次從「書架」就找得到'}
        onClose={() => setMore(false)}
        before={
          file && (
            <Li
              icon={Download}
              name={downloading ? '下載中' : '下載這本書'}
              sub={
                <>
                  {formatName(file)}
                  {'　'}
                  {size(saved(file))}
                  {saved(file) && '，'}存到手機或電腦
                </>
              }
              right=''
              onClick={() => {
                setMore(false);
                void save();
              }}
            />
          )
        }
      />
      <BigCover book={big ? book : null} onClose={() => setBig(false)} />
    </BooksPage>
  );
}
