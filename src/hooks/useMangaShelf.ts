import { useCallback, useEffect, useRef, useState } from 'react';

import {
  deleteMangaShelf,
  getAllMangaShelf,
  saveMangaShelf,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import type { MangaShelfItem } from '@/lib/manga.types';

import { toast } from '@/components/ui';

type Shelf = Record<string, MangaShelfItem>;

export interface MangaShelfActions {
  /** null 是還沒讀到 */
  shelf: Shelf | null;
  /** 讀不到 */
  failed: boolean;
  reload: () => void;
  /**
   * 加入書架，回傳有沒有存成功。這一頁移出過的整筆放回去，最愛和讀到哪都還在。
   * 書架還沒讀到時不存：不知道原本有沒有，存下去會把最愛和讀到哪洗掉。
   */
  add: (item: MangaShelfItem) => Promise<boolean>;
  /** 移出，成功後可以復原 */
  remove: (item: MangaShelfItem) => Promise<void>;
}

/**
 * 漫畫書架：讀取、加入、移出（可以復原）。
 * live：別的地方改了書架要不要跟著變；不跟的話只補上這裡沒有的書。
 */
export function useMangaShelf({ live = true } = {}) {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [failed, setFailed] = useState(false);
  const removedRef = useRef<Shelf>({});

  const load = useCallback(() => {
    setFailed(false);
    getAllMangaShelf({ throwOnError: true }).then(setShelf, () =>
      setFailed(true)
    );
  }, []);

  useEffect(() => {
    load();
    return subscribeToDataUpdates<Shelf>('mangaShelfUpdated', (next) =>
      setShelf((prev) => (live ? next : { ...next, ...prev }))
    );
  }, [live, load]);

  /** 整筆換掉。先改畫面再存；存不成 db.client 會提示，這裡把畫面改回伺服器上的樣子 */
  const put = async (item: MangaShelfItem) => {
    setShelf((prev) => ({
      ...prev,
      [`${item.sourceId}+${item.mangaId}`]: item,
    }));
    try {
      await saveMangaShelf(item.sourceId, item.mangaId, item);
      return true;
    } catch {
      load();
      return false;
    }
  };

  const add: MangaShelfActions['add'] = async (item) =>
    shelf !== null &&
    put(removedRef.current[`${item.sourceId}+${item.mangaId}`] ?? item);

  const remove: MangaShelfActions['remove'] = async (item) => {
    const key = `${item.sourceId}+${item.mangaId}`;
    removedRef.current[key] = item;
    setShelf((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      await deleteMangaShelf(item.sourceId, item.mangaId);
    } catch {
      load();
      return;
    }
    // 復原是把原本那一筆整個放回去，最愛和讀到哪都還在
    toast(`已把「${item.title}」移出書架`, {
      act: '復原',
      onAct: async () => {
        if (await put(item)) toast('已放回書架');
      },
    });
  };

  return { shelf, setShelf, failed, reload: load, put, add, remove };
}
