/**
 * @jest-environment node
 */
import type { NextRequest } from 'next/server';

import { canSeeAdultVideo } from '@/lib/permissions';
import { searchTMDBMulti } from '@/lib/tmdb.client';

import { GET } from './route';

jest.mock('next/server', () => ({
  NextResponse: { json: (body: object, init?: object) => ({ body, ...init }) },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'alice' }),
}));
jest.mock('@/lib/config', () => ({
  getConfig: async () => ({ SiteConfig: { TMDBApiKey: 'k' } }),
}));
jest.mock('@/lib/permissions', () => ({ canSeeAdultVideo: jest.fn() }));
jest.mock('@/lib/tmdb.client', () => ({ searchTMDBMulti: jest.fn() }));

it('只有看得到成人內容的帳號才帶 includeAdult=true，並防止共用快取', async () => {
  jest.mocked(searchTMDBMulti).mockResolvedValue({
    code: 200,
    results: [
      { id: 1, media_type: 'tv', name: '一般番', adult: false },
      { id: 330479, media_type: 'tv', name: 'ヒトリ妻', adult: true },
    ],
  });

  jest.mocked(canSeeAdultVideo).mockResolvedValue(false);
  const hidden = (await GET({
    url: 'https://site.test/api/tmdb/search?query=ヒトリ妻',
  } as NextRequest)) as unknown as {
    body: { results: { id: number }[] };
    headers: Record<string, string>;
  };
  expect(searchTMDBMulti).toHaveBeenLastCalledWith(
    'k',
    'ヒトリ妻',
    undefined,
    undefined,
    false
  );
  expect(hidden.body.results.map((r) => r.id)).toEqual([1]);
  expect(hidden.headers['Cache-Control']).toBe('private, no-store');

  jest.mocked(canSeeAdultVideo).mockResolvedValue(true);
  const shown = (await GET({
    url: 'https://site.test/api/tmdb/search?query=ヒトリ妻',
  } as NextRequest)) as unknown as {
    body: { results: { id: number }[] };
    headers: Record<string, string>;
  };
  expect(searchTMDBMulti).toHaveBeenLastCalledWith(
    'k',
    'ヒトリ妻',
    undefined,
    undefined,
    true
  );
  expect(shown.body.results.map((r) => r.id)).toEqual([1, 330479]);
  expect(shown.headers['Cache-Control']).toBe('private, no-store');
});
