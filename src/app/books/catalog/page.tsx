'use client';

import {
  BookOpen,
  ChevronRight,
  Library,
  List as ListIcon,
  LoaderCircle,
  RefreshCw,
  Search,
  Unplug,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CSSProperties, Fragment, useEffect, useRef, useState } from 'react';

import type {
  BookCatalogResult,
  BookListItem,
  BookNavLink,
} from '@/lib/book.types';

import { FoundBooks } from '@/components/books/BookCard';
import {
  type Category,
  catalogPath,
  locate,
  mergeBooks,
  readPath,
  toCategories,
} from '@/components/books/books';
import BooksPage from '@/components/books/BooksPage';
import { LibraryPicker } from '@/components/books/Libraries';
import { getJson, useShelf, useSources } from '@/components/books/use-books';
import { Zone } from '@/components/PageLayout';
import {
  Act,
  Btn,
  Chip,
  Empty,
  Li,
  List,
  Note,
  ScrollRow,
  Sheet,
  Skel,
} from '@/components/ui';

const readCatalog = (sourceId: string, href: string) =>
  getJson<BookCatalogResult>(
    `/api/books/catalog?${new URLSearchParams({
      sourceId,
      ...(href && { href }),
    })}`
  );

/** 這一類的書，往下滑會一頁一頁接著讀 */
function useBooks(
  sourceId: string,
  href: string,
  onRead: (href: string, navigation: BookNavLink[]) => void
) {
  /** 記著是哪一類的結果：剛換分類時，手上的還是上一類的 */
  const [done, setDone] = useState<{ href: string; ok: boolean }>();
  const [items, setItems] = useState<BookListItem[]>([]);
  const [title, setTitle] = useState('');
  const [next, setNext] = useState<string>();
  const [moreFailed, setMoreFailed] = useState(false);
  const [round, setRound] = useState(0);
  const end = useRef<HTMLSpanElement>(null);
  /** 讀過的頁：有些書庫的「下一頁」會繞回前面 */
  const read = useRef(new Set<string>());
  const save = useRef(onRead);
  save.current = onRead;

  useEffect(() => {
    if (!sourceId) return;
    let cancelled = false;
    setDone(undefined);
    setItems([]);
    setNext(undefined);
    setMoreFailed(false);
    read.current = new Set([href]);
    readCatalog(sourceId, href)
      .then((data) => {
        if (cancelled) return;
        save.current(href, data.navigation ?? []);
        setTitle(data.title);
        setItems(mergeBooks([], data.entries ?? []));
        setNext(data.nextHref);
        setDone({ href, ok: true });
      })
      .catch(() => !cancelled && setDone({ href, ok: false }));
    return () => {
      cancelled = true;
    };
  }, [sourceId, href, round]);

  useEffect(() => {
    const node = end.current;
    if (!node || !next || moreFailed) return;
    let cancelled = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      readCatalog(sourceId, next)
        .then((data) => {
          if (cancelled) return;
          read.current.add(next);
          const all = mergeBooks(items, data.entries ?? []);
          setItems(all);
          // 有些書庫翻過頭還是一直回最後一頁：沒有新的書就停，不然會問個沒完
          setNext(
            all.length > items.length &&
              data.nextHref &&
              !read.current.has(data.nextHref)
              ? data.nextHref
              : undefined
          );
        })
        .catch(() => !cancelled && setMoreFailed(true));
    });
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [sourceId, items, next, moreFailed]);

  return {
    loading: done?.href !== href,
    failed: done?.href === href && !done.ok,
    items,
    title,
    next,
    end,
    moreFailed,
    retry: () => setRound((value) => value + 1),
    retryMore: () => setMoreFailed(false),
  };
}

function Catalog({ sourceId }: { sourceId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const sources = useSources();
  const shelf = useShelf();
  /** 每一層書庫回傳的連結；'' 是最上層 */
  const [links, setLinks] = useState<Record<string, BookNavLink[]>>({});
  const [pickLibrary, setPickLibrary] = useState(!sourceId);
  const [pickCategory, setPickCategory] = useState(false);

  const root = links[''];
  const tree = toCategories(root ?? []);
  const path = locate(tree, readPath(params));
  const href = path[path.length - 1]?.href ?? '';
  const addLinks = (key: string, navigation: BookNavLink[]) =>
    setLinks((prev) => ({ ...prev, [key]: navigation }));
  const books = useBooks(sourceId, href, addLinks);

  // 直接打開某一類時，上面幾層有哪些分類還不知道；讀不到就少列幾個，不影響看書
  const missing = [
    '',
    ...path.slice(0, -1).flatMap((level) => (level.children ? [] : level.href)),
  ].find((level) => level !== href && !links[level]);
  useEffect(() => {
    if (!sourceId || missing === undefined) return;
    const save = (navigation: BookNavLink[]) =>
      setLinks((prev) => ({ ...prev, [missing]: navigation }));
    readCatalog(sourceId, missing)
      .then((data) => save(data.navigation ?? []))
      .catch(() => save([]));
  }, [sourceId, missing]);

  // 進書庫先打開第一類
  const first = href ? undefined : tree[0];
  const firstPath = first && catalogPath(sourceId, [first]);
  useEffect(() => {
    if (firstPath) router.replace(firstPath);
  }, [firstPath, router]);

  const roots = tree.flatMap((item) => [
    item.href,
    ...(item.children ?? []).map((child) => child.href),
  ]);
  /** 走到的每一層底下有哪些分類；上面幾層列過的不再列 */
  const known = [...roots];
  const below = path.map((level) => {
    known.push(level.href);
    const list = level.children ?? toCategories(links[level.href] ?? [], known);
    known.push(...list.map((item) => item.href));
    return list;
  });

  const current = path[path.length - 1];
  const parent = path[path.length - 2];
  const children = below[path.length - 1] ?? [];
  // 群組自己沒有書，看的是裡面某一類：把同一組的並排列出來才換得了
  const siblings = parent?.children ?? [];
  const nameOf = (level: Category) => level.title || books.title || '這一類';
  const go = (...levels: Category[]) => catalogPath(sourceId, levels);

  const branch = (items: Category[], depth: number) =>
    items.map((item) => {
      const on = path[depth]?.href === item.href;
      const here = on && depth === path.length - 1;
      return (
        <Fragment key={item.href}>
          <Act
            href={go(...path.slice(0, depth), item)}
            className={[depth && 'ui-ch', here && 'ui-on']
              .filter(Boolean)
              .join(' ')}
            style={{ '--depth': depth } as CSSProperties}
            aria-current={here ? 'page' : undefined}
          >
            {item.title}
          </Act>
          {on && branch(below[depth], depth + 1)}
        </Fragment>
      );
    });

  const source = sources.data?.find((item) => item.id === sourceId);
  const name = source?.name || '這個書庫';
  const can = source?.capabilities;
  const searchOnly =
    can && !can.lastError && !can.catalogSupported && can.searchSupported;
  const again = (
    <Btn icon={RefreshCw} onClick={books.retry}>
      再試一次
    </Btn>
  );
  const allCategories = tree.length > 0 && (
    <Btn
      icon={ListIcon}
      className='ui-only-m'
      onClick={() => setPickCategory(true)}
    >
      看全部分類
    </Btn>
  );

  let body;
  if (searchOnly) {
    body = (
      <Empty
        icon={Search}
        title='這個書庫只能用搜尋找'
        acts={
          <Btn
            kind='p'
            icon={Search}
            href={`/books/search?sourceId=${encodeURIComponent(sourceId)}`}
          >
            去搜尋
          </Btn>
        }
      >
        它沒有提供分類，打書名或作者就找得到。
      </Empty>
    );
  } else if (books.failed) {
    body = (
      <Empty
        icon={Unplug}
        title={`${name}連不上`}
        acts={
          <>
            <Btn kind='p' icon={RefreshCw} onClick={books.retry}>
              再試一次
            </Btn>
            <Btn icon={Library} onClick={() => setPickLibrary(true)}>
              換個書庫
            </Btn>
          </>
        }
      >
        那邊的網站沒有回應，可以晚點再試，或先看別的書庫。
      </Empty>
    );
  } else if (books.loading || first) {
    body = <Skel count={9} />;
  } else if (books.items.length > 0) {
    body = (
      <>
        <FoundBooks items={books.items} shelf={shelf.data} />
        {books.next && !books.moreFailed && (
          <p className='ui-bk-more ui-dim' role='status'>
            <span ref={books.end} aria-hidden />
            <LoaderCircle className='ui-ic' aria-hidden />
            往下滑會繼續載入
          </p>
        )}
        {books.moreFailed && (
          <div className='ui-bk-gap'>
            <Note
              kind='bad'
              title='後面的書沒有載入'
              acts={
                <Btn icon={RefreshCw} onClick={books.retryMore}>
                  再試一次
                </Btn>
              }
            >
              上面的書還是可以看。
            </Note>
          </div>
        )}
      </>
    );
  } else if (children.length > 0) {
    // 有些書庫的上層只列分類，一本書都沒有：直接列出下一層讓人選
    body = (
      <List>
        {children.map((item) => (
          <Li key={item.href} name={item.title} href={go(...path, item)} />
        ))}
      </List>
    );
  } else {
    body = (
      <Empty
        icon={BookOpen}
        title='這個分類還沒有書'
        acts={
          <>
            {allCategories}
            {again}
          </>
        }
      >
        換一個分類看看，或再載入一次。
      </Empty>
    );
  }

  const crumbs = current && (
    <nav className='ui-bk-cr' aria-label='目前在哪一層'>
      <button
        type='button'
        className='ui-only-m'
        aria-haspopup='dialog'
        onClick={() => setPickCategory(true)}
      >
        全部分類
      </button>
      <Act className='ui-only-d' href={go()}>
        全部分類
      </Act>
      {path.map((level, index) => (
        <Fragment key={level.href + index}>
          <ChevronRight className='ui-ic ui-chev' aria-hidden />
          {index < path.length - 1 ? (
            <Act href={go(...path.slice(0, index + 1))}>{nameOf(level)}</Act>
          ) : (
            <b aria-current='page'>{nameOf(level)}</b>
          )}
        </Fragment>
      ))}
    </nav>
  );

  return (
    <BooksPage title='書庫' back='/books' zone={<Zone title='書庫' />}>
      <div className={tree.length ? 'ui-bk-cat' : 'ui-bk-cat ui-one'}>
        <div className='ui-bk-side'>
          <LibraryPicker
            label='書庫'
            title='選書庫'
            sources={sources.data}
            failed={sources.failed}
            onRetry={sources.load}
            value={sourceId}
            open={pickLibrary}
            setOpen={setPickLibrary}
          />
          {tree.length > 0 && (
            <nav className='ui-bk-tree' aria-label='分類'>
              {branch(tree, 0)}
            </nav>
          )}
        </div>
        <div>
          {crumbs}
          {siblings.length > 0 && (
            <ScrollRow className='ui-bk-sub'>
              {siblings.map((item) => (
                <Chip
                  key={item.href}
                  on={item.href === href}
                  href={go(parent, item)}
                >
                  {item.title}
                </Chip>
              ))}
            </ScrollRow>
          )}
          {children.length > 0 && books.items.length > 0 && (
            <ScrollRow className='ui-bk-sub'>
              <Chip on href={go(...path)}>
                {!nameOf(current).startsWith('全部') && '全部'}
                {nameOf(current)}
              </Chip>
              {children.map((item) => (
                <Chip key={item.href} href={go(...path, item)}>
                  {item.title}
                </Chip>
              ))}
            </ScrollRow>
          )}
          {sourceId ? (
            body
          ) : (
            <Empty
              icon={Library}
              title='先選一個書庫'
              acts={
                <Btn
                  kind='p'
                  icon={Library}
                  onClick={() => setPickLibrary(true)}
                >
                  選書庫
                </Btn>
              }
            >
              選好之後，這裡會列出那個書庫的分類和書。
            </Empty>
          )}
        </div>
      </div>
      <Sheet
        open={pickCategory}
        onClose={() => setPickCategory(false)}
        title='全部分類'
        sub={name}
      >
        <List>
          {tree.map((item) => (
            <Li
              key={item.href}
              name={item.title}
              sub={(
                item.children ?? toCategories(links[item.href] ?? [], roots)
              )
                .map((child) => child.title)
                .join('、')}
              on={path[0]?.href === item.href}
              href={go(item)}
              onClick={() => setPickCategory(false)}
            />
          ))}
        </List>
      </Sheet>
    </BooksPage>
  );
}

/** 換書庫就整個重來，上一個書庫的分類不會留下來 */
export default function BooksCatalogPage() {
  const sourceId = useSearchParams().get('sourceId') || '';
  return <Catalog key={sourceId} sourceId={sourceId} />;
}
