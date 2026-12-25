import { act, renderHook } from '@testing-library/react';

import { saveFavorite } from '@/lib/db.client';

import { toast } from '@/components/ui';

import { type FilmInfo, useFilmMine } from './useFilmMine';

jest.mock('@/lib/db.client', () => ({
  deleteFavorite: jest.fn(),
  deletePlayRecord: jest.fn(),
  saveFavorite: jest.fn(() => Promise.resolve()),
  savePlayRecord: jest.fn(),
}));
jest.mock('@/hooks/useMine', () => ({
  useFavorites: () => [],
  usePlayRecords: () => [],
}));
jest.mock('@/components/ui', () => ({ toast: jest.fn() }));

const merged: FilmInfo = {
  title: '星海',
  doubanId: 123,
  sample: { source: 'special', id: '9', source_name: '特殊站' },
};

afterEach(() => {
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
