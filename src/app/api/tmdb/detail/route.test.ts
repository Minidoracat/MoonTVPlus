/**
 * @jest-environment node
 */
import type { NextRequest } from 'next/server';

import { canSeeAdultVideo } from '@/lib/permissions';
import { getTMDBTVDetails } from '@/lib/tmdb.client';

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
jest.mock('@/lib/tmdb.client', () => ({
  getTMDBMovieDetails: jest.fn(),
  getTMDBTVDetails: jest.fn(),
}));

it('未開放成人內容的帳號直接拿 TMDB 成人編號查詳情回 404', async () => {
  jest.mocked(getTMDBTVDetails).mockResolvedValue({
    code: 200,
    details: { id: 330479, name: '独守空房的妻子', adult: true },
  });

  jest.mocked(canSeeAdultVideo).mockResolvedValue(false);
  const blocked = (await GET({
    url: 'https://site.test/api/tmdb/detail?id=330479&type=tv',
  } as NextRequest)) as unknown as {
    status?: number;
    headers: Record<string, string>;
  };
  expect(blocked.status).toBe(404);
  expect(blocked.headers['Cache-Control']).toBe('private, no-store');

  jest.mocked(canSeeAdultVideo).mockResolvedValue(true);
  const allowed = (await GET({
    url: 'https://site.test/api/tmdb/detail?id=330479&type=tv',
  } as NextRequest)) as unknown as {
    body: { id: number };
    headers: Record<string, string>;
  };
  expect(allowed.body.id).toBe(330479);
  expect(allowed.headers['Cache-Control']).toBe('private, no-store');
});
