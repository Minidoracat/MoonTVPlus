import { act, fireEvent, render, screen } from '@testing-library/react';

import type { MangaShelfItem } from '@/lib/manga.types';
import { useMangaShelf } from '@/hooks/useMangaShelf';

import MangaSwapSheet from '@/components/manga/MangaSwapSheet';

type Shelf = Record<string, MangaShelfItem>;

let arrive: (shelf: Shelf) => void;
let fail: () => void;
let broadcast: (shelf: Shelf) => void;
const mockSave = jest.fn((..._args: unknown[]) => Promise.resolve());

jest.mock('@/lib/db.client', () => ({
  getAllMangaShelf: () =>
    new Promise((resolve, reject) => {
      arrive = resolve;
      fail = () => reject(new Error('offline'));
    }),
  subscribeToDataUpdates: (_event: string, callback: typeof broadcast) => {
    broadcast = callback;
    return () => undefined;
  },
  saveMangaShelf: (...args: unknown[]) => mockSave(...args),
  deleteMangaShelf: () => Promise.resolve(),
  fetchMangaVersions: () => Promise.resolve({ versions: [], similar: false }),
  fetchMangaChapterSummaries: () => Promise.resolve({}),
}));

/** 書架上那一筆：最愛、讀到第幾話都在裡面 */
const saved: MangaShelfItem = {
  title: '霧港',
  cover: '',
  sourceId: '7',
  sourceName: '包子',
  mangaId: '42',
  saveTime: 1,
  favorite: true,
  lastChapterId: 'c9',
  lastChapterName: '第 9 話',
  unreadChapterCount: 2,
};

function Swap({ live }: { live?: boolean }) {
  const books = useMangaShelf({ live });
  return (
    <MangaSwapSheet
      {...books}
      current={{
        id: '42',
        sourceId: '7',
        sourceName: '包子',
        title: '霧港',
        cover: '',
      }}
      hrefFor={() => '/manga/detail'}
      onClose={() => undefined}
    />
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const settle = (run: () => void) =>
  act(async () => {
    run();
    await Promise.resolve();
  });

beforeEach(() => {
  mockSave.mockClear();
  Object.assign(global, {
    fetch: () => Promise.resolve({ json: () => Promise.resolve({}) }),
    // jsdom 沒有
    ResizeObserver: class {
      observe = () => undefined;
      disconnect = () => undefined;
    },
  });
});

test('書架還沒讀到時不能加入；讀到以後移出再加回來，最愛和進度都還在', async () => {
  render(<Swap />);
  await settle(() => undefined);
  expect(button('包子：加入書架')).toBeDisabled();
  fireEvent.click(button('包子：加入書架'));
  expect(mockSave).not.toHaveBeenCalled();

  await settle(() => arrive({ '7+42': saved }));
  await settle(() => fireEvent.click(button('包子：已在書架')));
  await settle(() => fireEvent.click(button('包子：加入書架')));
  expect(mockSave.mock.calls).toEqual([['7', '42', saved]]);
});

test('書架讀不到時說明原因，重新讀到才能加入', async () => {
  render(<Swap />);
  await settle(() => fail());
  expect(button('包子：加入書架')).toBeDisabled();
  await settle(() => fireEvent.click(button('重新讀取書架')));
  await settle(() => arrive({}));
  expect(button('包子：加入書架')).toBeEnabled();
  expect(screen.queryByRole('button', { name: '重新讀取書架' })).toBeNull();
});

test('不跟著更新的頁面：別的裝置加的書要補上，自己這份不被改掉', async () => {
  render(<Swap live={false} />);
  await settle(() => arrive({}));
  await settle(() => broadcast({ '7+42': saved }));
  // 沒補上的話這裡還是「加入書架」，一按就把最愛和進度蓋掉
  await settle(() =>
    broadcast({ '7+42': { ...saved, unreadChapterCount: 0 } })
  );
  await settle(() => fireEvent.click(button('包子：已在書架')));
  await settle(() => fireEvent.click(button('包子：加入書架')));
  expect(mockSave.mock.calls).toEqual([['7', '42', saved]]);
});
