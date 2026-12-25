'use client';

import {
  Layers,
  LoaderCircle,
  RefreshCw,
  Search,
  SearchX,
  Unplug,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { FoundBooks } from '@/components/books/BookCard';
import BooksPage from '@/components/books/BooksPage';
import { LibraryPicker } from '@/components/books/Libraries';
import { useShelf, useSources } from '@/components/books/use-books';
import {
  type LastSearch,
  lastSearch,
  useBookSearch,
} from '@/components/books/use-search';
import { Zone } from '@/components/PageLayout';
import { Btn, Chip, Empty, Note, SearchBox, Sec, Skel } from '@/components/ui';

const QUICK = ['三体', '刘慈欣', '东野圭吾', '哈利波特'];

const searchPath = (q: string, sourceId: string) =>
  `/books/search?${new URLSearchParams({
    ...(q && { q }),
    ...(sourceId && { sourceId }),
  })}`;

export default function BooksSearchPage() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get('q')?.trim() || '';
  const sourceId = params.get('sourceId')?.trim() || '';
  const [text, setText] = useState(q);
  const [picking, setPicking] = useState(false);
  const [last, setLast] = useState<LastSearch | null>(null);
  const sources = useSources();
  const shelf = useShelf();
  const search = useBookSearch(q, sourceId);

  useEffect(() => {
    setText(q);
    if (!q) setLast(lastSearch());
  }, [q]);

  const { results, failedSources } = search.result;
  const scope = sourceId
    ? sources.data?.find((source) => source.id === sourceId)?.name || '這個書庫'
    : '';
  const failedNames = failedSources.map((source) => source.sourceName);

  const again = (
    <Btn icon={RefreshCw} onClick={() => search.again()}>
      再試一次
    </Btn>
  );
  const findAll = scope && (
    <Btn icon={Layers} onClick={() => router.replace(searchPath(q, ''))}>
      改找全部書庫
    </Btn>
  );
  const quick = (
    <Sec title='試試這些'>
      <div className='ui-row'>
        {QUICK.map((word) => (
          <Chip key={word} icon={Search} href={searchPath(word, sourceId)}>
            {word}
          </Chip>
        ))}
      </div>
    </Sec>
  );

  /** 沒回應的書庫。結果重看時也還在，隨時能再找 */
  const missed = failedSources.length > 0 && !search.busy && (
    <div className='ui-bk-gap'>
      <Note
        kind='warn'
        title={`${failedNames.join('、')}連不上`}
        acts={
          <Btn
            icon={RefreshCw}
            busy={search.retrying}
            onClick={search.retryFailed}
          >
            再試一次
          </Btn>
        }
      >
        {results.length > 0
          ? '這次沒找那邊的書，其他書庫的結果都在上面。'
          : '這次沒找那邊的書。'}
      </Note>
    </div>
  );

  let progress = '正在找';
  if (search.total > 1)
    progress = `${search.total} 個書庫找完 ${search.done} 個`;
  else if (scope) progress = `正在找「${scope}」`;

  return (
    <BooksPage
      title='搜尋電子書'
      back='/books'
      find={null}
      zone={<Zone title='搜尋電子書' />}
    >
      <div className='ui-bk-q'>
        <SearchBox
          value={text}
          onChange={setText}
          placeholder='書名或作者'
          autoFocus={!q}
          onSubmit={(word) => {
            search.again(word);
            if (word !== q) router.replace(searchPath(word, sourceId));
          }}
        />
        <LibraryPicker
          label='在哪裡找'
          title='在哪裡找'
          sources={sources.data}
          failed={sources.failed}
          onRetry={sources.load}
          value={sourceId}
          open={picking}
          setOpen={setPicking}
          onPick={(id) => router.replace(searchPath(q, id))}
        />
      </div>

      {!q && (
        <>
          {quick}
          {last && (
            <Sec
              title={`上次找的「${last.q}」`}
              more={searchPath(last.q, last.sourceId)}
              moreText='看結果'
            >
              <FoundBooks
                items={last.result.results.slice(0, 12)}
                shelf={shelf.data}
                withSource
              />
            </Sec>
          )}
        </>
      )}

      {q && (results.length > 0 || search.busy) && (
        <div className='ui-bk-stat' role='status'>
          {results.length > 0 && (
            <b>
              {scope && !search.busy && `在「${scope}」`}找到{' '}
              <span className='ui-num'>{results.length}</span> 本
            </b>
          )}
          {search.busy && (
            <span className='ui-dim'>
              <LoaderCircle className='ui-ic' aria-hidden />
              {progress}
            </span>
          )}
        </div>
      )}
      {q && results.length === 0 && search.busy && <Skel count={6} />}
      {results.length > 0 && (
        <FoundBooks items={results} shelf={shelf.data} withSource={!sourceId} />
      )}

      {search.broken && results.length > 0 && (
        <div className='ui-bk-gap'>
          <Note kind='warn' title='搜尋沒有完成' acts={again}>
            找到一半斷線了，上面只是一部分的結果。
          </Note>
        </div>
      )}
      {search.broken && results.length === 0 && (
        <Empty icon={Unplug} title='搜尋沒有完成' acts={again}>
          網站或書庫沒有回應，可以晚點再試一次。
        </Empty>
      )}
      {q && !search.busy && !search.broken && results.length === 0 && (
        <Empty icon={SearchX} title={`找不到「${q}」`} acts={findAll}>
          只打書名的前兩三個字，或改成作者的名字，比較容易找到。
        </Empty>
      )}
      {missed}
      {q && !search.busy && results.length === 0 && quick}
    </BooksPage>
  );
}
