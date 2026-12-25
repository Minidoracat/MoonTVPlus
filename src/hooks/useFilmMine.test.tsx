import { act, renderHook, waitFor } from '@testing-library/react';

import { saveFavorite, savePlayRecord } from '@/lib/db.client';
import type { SavedRecord } from '@/hooks/useMine';

import { toast } from '@/components/ui';

import { type FilmInfo, removeRecord, useFilmMine } from './useFilmMine';

jest.mock('@/lib/db.client', () => ({
  deleteFavorite: jest.fn(),
  deletePlayRecord: jest.fn(),
  saveFavorite: jest.fn(() => Promise.resolve()),
  savePlayRecord: jest.fn(),
}));
let mockFavorites: object[] = [];
let mockRecords: object[] = [];
jest.mock('@/hooks/useMine', () => ({
  useFavorites: () => mockFavorites,
  usePlayRecords: () => mockRecords,
}));
jest.mock('@/components/ui', () => ({ toast: jest.fn() }));

const merged: FilmInfo = {
  title: '星海',
  doubanId: 123,
  sample: { source: 'special', id: '9', source_name: '特殊站' },
};

afterEach(() => {
  mockFavorites = [];
  mockRecords = [];
  jest.clearAllMocks();
  window.history.pushState(null, '', '/');
});

const favorite = async (path: string, film: FilmInfo) => {
  window.history.pushState(null, '', path);
  const { result } = renderHook(() => useFilmMine(film));
  await act(() => result.current.toggleFavorite());
  return result.current.canFavorite;
};

it('特殊來源合成一張的片，收藏記在特殊來源，看收藏也去特殊來源的', async () => {
  expect(await favorite('/under?q=x', merged)).toBe(true);
  expect(saveFavorite).toHaveBeenCalledWith(
    'special',
    '9',
    expect.objectContaining({ source_name: '特殊站' })
  );
  expect(toast).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ href: '/mine?tab=fav&special=1' })
  );
});

it('特殊來源裡只有資料站編號的片不給收藏，才不會跑到一般收藏', async () => {
  expect(await favorite('/under', { title: '星海', doubanId: 123 })).toBe(
    false
  );
  expect(saveFavorite).not.toHaveBeenCalled();
});

it('換成正確的片之後，看到哪裡認換過的那部，收藏還是原本那張卡', () => {
  const saved = (key: string, title: string) => ({ key, title, year: '' });
  mockRecords = [saved('a+1', '星海'), saved('a+2', '星海二')];
  mockFavorites = [saved('douban+5', '星海')];
  const film = { title: '星海', doubanId: 5 };
  const { result } = renderHook(() => useFilmMine(film, { title: '星海二' }));
  expect(result.current.record?.key).toBe('a+2');
  expect(result.current.favorited).toBe(true);
});

/** 按提示上的按鈕，等它說出結果 */
const press = async (result: string) => {
  const { calls } = jest.mocked(toast).mock;
  calls[calls.length - 1][1]?.onAct?.();
  await waitFor(() => expect(calls[calls.length - 1][0]).toBe(result));
};

it('取消收藏後復原會留著「來源沒了」的標記，沒寫成功可以再試', async () => {
  const saved = { title: '星海', is_invalid: true };
  mockFavorites = [{ ...saved, key: 'a+1' }];
  await favorite('/search', { title: '星海', source: 'a', id: '1' });

  jest.mocked(saveFavorite).mockRejectedValueOnce(new Error('連不上'));
  await press('《星海》沒有復原');
  await press('已復原《星海》');
  expect(saveFavorite).toHaveBeenCalledTimes(2);
  expect(saveFavorite).toHaveBeenLastCalledWith('a', '1', saved, {
    restore: true,
  });
});

it('移除紀錄後復原，沒寫成功可以再試', async () => {
  const saved = { title: '星海', index: 3 };
  await removeRecord({ ...saved, key: 'a+1' } as SavedRecord);

  jest.mocked(savePlayRecord).mockRejectedValueOnce(new Error('連不上'));
  await press('《星海》沒有復原');
  await press('已復原《星海》');
  expect(savePlayRecord).toHaveBeenCalledTimes(2);
  expect(savePlayRecord).toHaveBeenLastCalledWith('a', '1', saved, {
    restore: true,
  });
});

it.each<[string, string, Partial<FilmInfo>, number]>([
  // 國語、粵語各算一集的電影，定時檢查看到的也是 2
  ['來源有幾集就存幾集', '/search', { type: 'movie', episodes: 2 }, 2],
  ['不知道有幾集就存 0', '/search', { type: 'tv' }, 0],
  [
    '合成一張的存那個來源自己的集數',
    '/under',
    {
      source: undefined,
      type: 'tv',
      episodes: 12,
      sample: { source: 's', id: '9', source_name: '特殊站', vod_total: 6 },
    },
    6,
  ],
  [
    '只有資料站編號的電影一律是 1，才會分到電影',
    '/search',
    { source: undefined, doubanId: 5, type: 'movie', episodes: 2 },
    1,
  ],
])('%s', async (_, path, film, total) => {
  await favorite(path, { title: '星海', source: 'a', id: '1', ...film });
  expect(saveFavorite).toHaveBeenCalledWith(
    expect.any(String),
    expect.any(String),
    expect.objectContaining({ total_episodes: total })
  );
});

it('一般入口照舊記在資料站', async () => {
  expect(await favorite('/search', merged)).toBe(true);
  expect(saveFavorite).toHaveBeenCalledWith(
    'douban',
    '123',
    expect.objectContaining({ source_name: '豆瓣' })
  );
  expect(toast).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ href: '/mine?tab=fav' })
  );
});
