import { useEffect, useState } from 'react';

export interface TVItem {
  id: string;
  title: string;
  poster?: string;
  year?: string;
  rate?: string;
  type?: 'movie' | 'tv';
}

/** 一列片單去豆瓣哪裡拿：有 type 是熱門榜，沒有就是照條件挑近期熱門的 */
export interface TVList {
  title: string;
  kind: 'movie' | 'tv';
  find: {
    category?: string;
    type?: string;
    format?: string;
    region?: string;
    label?: string;
  };
}

/** items 是 null 還在拿，failed 是拿不到 */
export interface TVListState {
  items: TVItem[] | null;
  failed?: boolean;
}

/** 只知道片名的介紹頁 */
export const detailHref = (item: Pick<TVItem, 'title' | 'year' | 'type'>) => {
  const query = new URLSearchParams({ title: item.title });
  if (item.year) query.set('year', item.year);
  if (item.type) query.set('stype', item.type);
  return `/tv/detail?${query}`;
};

/** 紀錄、收藏的 key 是「來源+代號」，代號裡可能也有加號 */
export const savedHref = (
  page: 'play' | 'detail',
  {
    key,
    ...item
  }: { key: string; title: string; year?: string; origin?: string }
) => {
  const split = key.indexOf('+');
  const source = key.slice(0, split);
  const id = key.slice(split + 1);
  if (item.origin === 'live') {
    return `/tv/live/play?${new URLSearchParams({
      source: source.replace(/^live_/, ''),
      id: id.replace(/^live_/, ''),
    })}`;
  }
  const query = new URLSearchParams({ source, id, title: item.title });
  if (item.year) query.set('year', item.year);
  return `/tv/${page}?${query}`;
};

const KEEP_MS = 30 * 60 * 1000;
/** 從詳情返回時不用重拿，焦點才能馬上回到原本那張 */
const kept = new Map<string, { at: number; items: Promise<TVItem[]> }>();

const loadList = ({ kind, find }: TVList) => {
  const query = new URLSearchParams({ kind, limit: '12', start: '0', ...find });
  if (!find.type) query.set('sort', 'U');
  const url = `/api/douban/${find.type ? 'categories' : 'recommends'}?${query}`;
  const old = kept.get(url);
  if (old && Date.now() - old.at < KEEP_MS) return old.items;
  const items = fetch(url, { cache: 'no-store' }).then(async (response) => {
    if (!response.ok) throw new Error(`douban ${response.status}`);
    const { list } = (await response.json()) as { list?: TVItem[] };
    return (list ?? []).map((item) => ({ ...item, type: kind }));
  });
  kept.set(url, { at: Date.now(), items });
  // 空的多半是豆瓣一時不給，不留著，再來時重拿
  items.then(
    (list) => list.length || kept.delete(url),
    () => kept.delete(url)
  );
  return items;
};

/** 幾列片單各自拿，一列慢或失敗不影響其他列。lists 要是固定的陣列 */
export const useTVLists = (lists: TVList[]) => {
  const [round, setRound] = useState(0);
  const [states, setStates] = useState<TVListState[]>(() =>
    lists.map(() => ({ items: null }))
  );
  useEffect(() => {
    let alive = true;
    const put = (at: number, state: TVListState) => {
      if (!alive) return;
      setStates((now) => now.map((old, i) => (i === at ? state : old)));
    };
    lists.forEach((list, at) => {
      loadList(list).then(
        (items) => put(at, { items }),
        () => put(at, { items: null, failed: true })
      );
    });
    return () => {
      alive = false;
    };
  }, [lists, round]);
  const first = states.find(({ items }) => items?.length !== 0);
  const bare = states.every(({ items }) => !items?.length);
  return {
    states,
    /** 最上面那列好了才放焦點；先到的若是下面那列，一進頁就會被捲下去 */
    ready: Boolean(first?.items || first?.failed),
    /** 每一列都拿不到 */
    failed: states.every((state) => state.failed),
    /** 重拿失敗的和空的；有別列可看時，空的那幾列先不佔位子 */
    retry: () => {
      setStates((now) =>
        now.map((state) => (state.failed || bare ? { items: null } : state))
      );
      setRound((value) => value + 1);
    },
  };
};
