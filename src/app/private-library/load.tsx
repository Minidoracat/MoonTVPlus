'use client';

import { ArrowUp, RefreshCw } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Btn, Note } from '@/components/ui';

/** 讀不到、送不出去的原因。沒有 status 是根本沒連上 */
export interface ApiError extends Error {
  status?: number;
}

/** 登入過期了沒。片庫的金鑰不對也是 401，所以連內容一起看 */
export const isLoggedOut = ({ status, message }: ApiError) =>
  status === 401 && /^(HTTP 401|Unauthorized|未授权)/.test(message);

/** 去重新登入，登入完回到這一頁 */
export const loginHref = () =>
  `/login?redirect=${encodeURIComponent(
    window.location.pathname + window.location.search
  )}`;

/** 這幾支 API 讀不到時常常回 200 加 error，兩種都要當成讀不到 */
export const getJson = async <T,>(
  url: string,
  init?: RequestInit
): Promise<T> => {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const error: ApiError = new Error(
      [data.error || `HTTP ${response.status}`, data.details]
        .filter(Boolean)
        .join('：')
    );
    error.status = response.status;
    throw error;
  }
  return data;
};

/** 讀一次的資料。url 是 null 就先不讀；重讀時留著上次的內容 */
export function useJson<T>(url: string | null) {
  const [round, setRound] = useState(0);
  const [state, setState] = useState<{
    url: string | null;
    data?: T;
    error?: string;
  }>({ url });

  useEffect(() => {
    if (!url) return undefined;
    const abort = new AbortController();
    setState((now) => (now.url === url ? { url, data: now.data } : { url }));
    getJson<T>(url, { signal: abort.signal })
      .then((data) => !abort.signal.aborted && setState({ url, data }))
      .catch((error: Error) => {
        if (!abort.signal.aborted) {
          setState((now) => ({ ...now, error: error.message }));
        }
      });
    return () => abort.abort();
  }, [url, round]);

  const { data, error } = state.url === url ? state : ({ url } as typeof state);
  return { data, error, retry: () => setRound((now) => now + 1) };
}

export interface Paged<T, D> {
  items: T[];
  /** 最近一次的回應，換條件時留著 */
  data?: D;
  busy: boolean;
  error: string;
  hasMore: boolean;
  more: () => void;
  retry: () => void;
}

/** 往下滑就接著載的清單。url 換了就從第一頁重來；read 要寫在元件外面 */
export function usePaged<T, D>(
  url: string | null,
  read: (data: D) => { items: T[]; pages: number }
): Paged<T, D> {
  const [list, setList] = useState({
    url,
    page: 1,
    pages: 1,
    round: 0,
    items: [] as T[],
    data: undefined as D | undefined,
    busy: true,
    error: '',
  });
  const { page, round } = list;

  // 畫出來之前就清掉，才不會閃一下上一個分類的片
  if (list.url !== url) {
    setList({ ...list, url, page: 1, items: [], busy: true, error: '' });
  }

  useEffect(() => {
    if (!url) return undefined;
    const abort = new AbortController();
    getJson<D>(`${url}${url.includes('?') ? '&' : '?'}page=${page}`, {
      signal: abort.signal,
    })
      .then((data) => {
        if (abort.signal.aborted) return;
        const { items, pages } = read(data);
        setList((now) => ({
          ...now,
          data,
          pages,
          busy: false,
          items: page === 1 ? items : [...now.items, ...items],
        }));
      })
      .catch((error: Error) => {
        if (abort.signal.aborted) return;
        setList((now) => ({ ...now, busy: false, error: error.message }));
      });
    return () => abort.abort();
  }, [url, page, round, read]);

  const hasMore = list.page < list.pages;
  return {
    ...list,
    hasMore,
    more: () =>
      setList((now) => ({ ...now, page: now.page + 1, busy: true, error: '' })),
    retry: () =>
      setList((now) => ({
        ...now,
        round: now.round + 1,
        busy: true,
        error: '',
      })),
  };
}

/** 清單最下面：滑到這裡就載下一頁 */
export function ListEnd<T, D>({ list }: { list: Paged<T, D> }) {
  const ref = useRef<HTMLDivElement>(null);
  const { busy, error, hasMore, items } = list;
  const more = useRef(list.more);
  more.current = list.more;

  useEffect(() => {
    if (!ref.current || busy || error || !hasMore) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && more.current(),
      { threshold: 0.1, rootMargin: '100px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [busy, error, hasMore, items.length]);

  if (error) {
    return (
      <div className='ui-fb-end'>
        <LoadError title='後面的沒有載到' onRetry={list.retry}>
          前面的還在，不用重新整理。
        </LoadError>
      </div>
    );
  }
  let text: ReactNode = (
    <>
      全部 <span className='ui-num'>{items.length}</span> 部都在這裡了
    </>
  );
  if (busy) text = '正在載入後面的…';
  else if (hasMore) {
    text = (
      <>
        已經列出 <span className='ui-num'>{items.length}</span>{' '}
        部，往下滑會繼續載入
      </>
    );
  }
  return (
    <div ref={ref} className='ui-fb-end'>
      <p className='ui-dim' role='status'>
        {text}
      </p>
      {items.length > 12 && (
        <Btn
          kind='q'
          icon={ArrowUp}
          onClick={(event) =>
            event.currentTarget
              .closest('.ui-app')
              ?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          回到最上面
        </Btn>
      )}
    </div>
  );
}

export function LoadError({
  title,
  acts,
  onRetry,
  children,
}: {
  title: string;
  /** 「再試一次」以外的去處 */
  acts?: ReactNode;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <Note
      kind='bad'
      title={title}
      acts={
        <>
          <Btn icon={RefreshCw} onClick={onRetry}>
            再試一次
          </Btn>
          {acts}
        </>
      }
    >
      {children}
    </Note>
  );
}

/** 清單還沒載到時的樣子。pic：每列前面有海報 */
export function RowSkel({ count, pic }: { count: number; pic?: boolean }) {
  return (
    <div
      className={pic ? 'ui-fb-l ui-one ui-sk' : 'ui-list ui-sk'}
      role='status'
      aria-label='載入中'
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={pic ? 'ui-fb-m' : 'ui-li'}>
          {pic && <span className='ui-im ui-p' />}
          <span className='ui-tx ui-li-t'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}
