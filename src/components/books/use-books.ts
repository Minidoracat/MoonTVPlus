'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  deleteBookReadRecord,
  deleteBookShelf,
  getAllBookReadRecords,
  getAllBookShelf,
  saveBookReadRecord,
  saveBookShelf,
} from '@/lib/book.db.client';
import type { BookReadRecord, BookShelfItem } from '@/lib/book.types';
import { fetchWithAuth, subscribeToDataUpdates } from '@/lib/db.client';

import { toast } from '@/components/ui';

import { type LibraryInfo, splitKey } from './books';

/** 讀 API；不成功就丟錯，畫面才分得出「沒資料」和「讀不到」 */
export const getJson = async <T>(url: string, init?: RequestInit) =>
  (await (await fetchWithAuth(url, init)).json()) as T;

/** data 還沒讀到是 null；failed 是讀取失敗 */
function useLoad<T>(read: () => Promise<T>) {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({
    data: null,
    failed: false,
  });
  const load = useCallback(() => {
    setState({ data: null, failed: false });
    read()
      .then((data) => setState({ data, failed: false }))
      .catch(() => setState({ data: null, failed: true }));
  }, [read]);
  useEffect(load, [load]);
  const update = useCallback(
    (change: (data: T) => T) =>
      setState((prev) =>
        prev.data ? { ...prev, data: change(prev.data) } : prev
      ),
    []
  );
  return { ...state, load, update };
}

const readSources = async () =>
  (await getJson<{ sources?: LibraryInfo[] }>('/api/books/sources')).sources ??
  [];

/** 站上接了哪些書庫，每個都標了能不能分類、能不能搜尋、連不連得上 */
export const useSources = () => useLoad(readSources);

type Stored<T> = Record<string, T>;

/** 書架和紀錄：鍵都是「書庫+書」。先改畫面再存，存不進去就改回來 */
function useStored<T>(
  read: () => Promise<Stored<T>>,
  save: (sourceId: string, bookId: string, item: T) => Promise<void>,
  remove: (sourceId: string, bookId: string) => Promise<void>
) {
  const stored = useLoad(read);
  const { data, update } = stored;

  const show = (key: string, item?: T) =>
    update((all) => {
      const next = { ...all };
      if (item) next[key] = item;
      else delete next[key];
      return next;
    });

  const put = async (key: string, item: T) => {
    show(key, item);
    try {
      await save(...splitKey(key), item);
    } catch {
      show(key, data?.[key]);
      toast('沒有存進去，再試一次', { bad: true });
    }
  };

  const drop = async (key: string, message: string) => {
    const item = data?.[key];
    if (!item) return;
    show(key);
    try {
      await remove(...splitKey(key));
      toast(message, {
        act: '復原',
        // 這時手上的 data 還是刪掉以前的，存失敗要回到「已經刪掉」
        onAct: async () => {
          show(key, item);
          try {
            await save(...splitKey(key), item);
          } catch {
            show(key);
            toast('沒有復原，再試一次', { bad: true });
          }
        },
      });
    } catch {
      show(key, item);
      toast('網站沒有回應，書還在，再試一次', { bad: true });
    }
  };

  return { ...stored, put, drop };
}

export const useShelf = () =>
  useStored<BookShelfItem>(getAllBookShelf, saveBookShelf, deleteBookShelf);

export function useRecords() {
  const stored = useStored<BookReadRecord>(
    getAllBookReadRecords,
    saveBookReadRecord,
    deleteBookReadRecord
  );
  const { update } = stored;
  // 先拿到的是這台裝置存的，伺服器的比較晚到
  useEffect(
    () =>
      subscribeToDataUpdates<Stored<BookReadRecord>>(
        'bookHistoryUpdated',
        (records) => update(() => records)
      ),
    [update]
  );
  return stored;
}
