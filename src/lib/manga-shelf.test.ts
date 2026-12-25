import type { MangaShelfItem } from '@/lib/manga.types';
import {
  type ShelfTab,
  findStaleShelf,
  selectShelfEntries,
  shelfLines,
  staleSubtitle,
} from '@/lib/manga-shelf';

function item(
  key: string,
  overrides: Partial<MangaShelfItem> = {}
): MangaShelfItem {
  return {
    title: key,
    cover: '',
    sourceId: 'source',
    sourceName: 'S',
    mangaId: key,
    saveTime: 0,
    ...overrides,
  };
}

function shelf(
  ...items: [string, Partial<MangaShelfItem>][]
): Record<string, MangaShelfItem> {
  return Object.fromEntries(
    items.map(([key, overrides]) => [key, item(key, overrides)])
  );
}

const keysOf = (shelfMap: Record<string, MangaShelfItem>, tab: ShelfTab) =>
  selectShelfEntries(shelfMap, tab).map(([key]) => key);

describe('selectShelfEntries 排序', () => {
  it('未读置顶并按 updateTime 排序，其余按 updateTime ?? saveTime 排序', () => {
    const data = shelf(
      ['save-old', { saveTime: 10 }],
      ['unread-none', { unreadChapterCount: 3, saveTime: 999 }],
      ['unread-old', { unreadChapterCount: 1, updateTime: 100 }],
      ['update-wins', { updateTime: 700, saveTime: 1 }],
      ['zero-unread', { unreadChapterCount: 0, saveTime: 400 }],
      ['save-new', { saveTime: 500 }],
      ['unread-new', { unreadChapterCount: 2, updateTime: 500 }]
    );
    expect(keysOf(data, 'all')).toEqual([
      'unread-new',
      'unread-old',
      'unread-none',
      'update-wins',
      'save-new',
      'zero-unread',
      'save-old',
    ]);
  });
});

describe('selectShelfEntries 筛选', () => {
  it('favorite 只留 favorite === true', () => {
    const data = shelf(
      ['fav', { favorite: true }],
      ['not-fav', { favorite: false }],
      ['unset', {}]
    );
    expect(keysOf(data, 'favorite')).toEqual(['fav']);
  });

  it('正确区分未完结与已完结状态', () => {
    const data = shelf(
      ['ongoing-zh-cn', { status: '未完结' }],
      ['ongoing-zh-tw', { status: '未完結' }],
      ['ongoing-en', { status: 'UNFINISHED' }],
      ['ongoing-anilist', { status: 'NOT_COMPLETED' }],
      ['completed-zh-cn', { status: '已完结' }],
      ['completed-en', { status: 'COMPLETED' }],
      ['completed-anilist', { status: 'PUBLISHING_FINISHED' }]
    );
    expect(keysOf(data, 'ongoing').sort()).toEqual([
      'ongoing-anilist',
      'ongoing-en',
      'ongoing-zh-cn',
      'ongoing-zh-tw',
    ]);
    expect(keysOf(data, 'completed').sort()).toEqual([
      'completed-anilist',
      'completed-en',
      'completed-zh-cn',
    ]);
  });
});

describe('findStaleShelf', () => {
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const now = Date.UTC(2026, 11, 25);
  const ago = (ms: number) => now - ms;
  const stale = (
    books: Record<string, { read?: number; saved?: number }>
  ) =>
    findStaleShelf(
      shelf(
        ...Object.entries(books).map(
          ([key, { saved = ago(400 * DAY) }]) =>
            [key, { saveTime: saved }] as [string, Partial<MangaShelfItem>]
        )
      ),
      Object.fromEntries(
        Object.entries(books).flatMap(([key, { read }]) =>
          read === undefined ? [] : [[key, read]]
        )
      ),
      now
    );

  it('比書架上最近一次成功落後滿 3 天才標，差一毫秒不標', () => {
    const newest = ago(HOUR);
    expect(
      stale({
        ok: { read: newest },
        edge: { read: newest - 3 * DAY },
        almost: { read: newest - 3 * DAY + 1 },
      })
    ).toEqual({ edge: newest - 3 * DAY });
  });

  it('剛收藏的書從收藏起算，滿 3 天都讀不到才標；從沒讀到過回 0', () => {
    expect(
      stale({
        ok: { read: ago(HOUR) },
        fresh: { read: ago(82 * DAY), saved: ago(HOUR) },
        never: { read: 0, saved: ago(4 * DAY) },
        neverFresh: { read: 0, saved: ago(2 * DAY) },
      })
    ).toEqual({ never: 0 });
  });

  it('整個書架都很久沒讀到時一本都不標', () => {
    expect(
      stale({ a: { read: ago(5 * DAY) }, b: { read: ago(50 * DAY) } })
    ).toEqual({});
    expect(stale({ only: { read: ago(82 * DAY) } })).toEqual({});
    expect(stale({})).toEqual({});
  });

  it('漫畫伺服器沒有記錄的書不判斷', () => {
    expect(stale({ ok: { read: ago(HOUR) }, unknown: {} })).toEqual({});
  });

  it('失效分頁只列還在書架上的書', () => {
    const books = shelf(['ok', {}], ['dead', {}]);
    expect(
      selectShelfEntries(books, 'stale', { dead: 1, removed: 1 }).map(
        ([key]) => key
      )
    ).toEqual(['dead']);
  });

  it('副標題寫出最後讀得到的本地日期', () => {
    expect(staleSubtitle(new Date(2026, 10, 3, 0, 30).getTime())).toBe(
      '11-03 後讀不到'
    );
    expect(staleSubtitle(0)).toBe('一直讀不到章節');
  });
});

describe('shelfLines', () => {
  const read = { lastChapterName: '第3话' };
  const latest = { latestChapterName: '第9话' };

  it('看到哪、最新到哪各一行，已完結的寫全部到哪', () => {
    expect(shelfLines(item('k', { ...read, ...latest }))).toEqual([
      '看到第 3 話',
      '最新第 9 話',
    ]);
    expect(shelfLines(item('k', { ...latest, status: '已完结' }))).toEqual([
      '全部到第 9 話',
    ]);
  });

  it('閱讀紀錄比書架記的新，以傳進來的為準', () => {
    expect(shelfLines(item('k', read), '第5话')).toEqual(['看到第 5 話']);
  });

  it('兩個都不知道就寫作者，連作者都沒有就不寫', () => {
    expect(shelfLines(item('k', { author: '尾田' }))).toEqual(['尾田']);
    expect(shelfLines(item('k'))).toEqual([]);
  });
});
