/**
 * @jest-environment node
 */
import type { NextRequest } from 'next/server';

import { findOnAdultShelf } from '@/lib/adult-shelf';
import { findOtherNames } from '@/lib/title-alias';

import { GET } from './route';

jest.mock('next/server', () => ({
  NextResponse: { json: (body: object) => body },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'bob' }),
}));
jest.mock('@/lib/config', () => ({ getAvailableApiSites: async () => [] }));
jest.mock('@/lib/permissions', () => ({ canSeeAdultVideo: async () => true }));
jest.mock('@/lib/adult-shelf', () => ({ findOnAdultShelf: jest.fn() }));
jest.mock('@/lib/title-alias', () => ({ findOtherNames: jest.fn() }));

it('確定是成人動畫才翻里番分類；一般片不能配到成人片', async () => {
  const petals = { title: '樱花绽裂 飘落的花瓣' };
  jest.mocked(findOnAdultShelf).mockResolvedValue([petals] as never);
  const ask = (isAdult: boolean) => {
    jest
      .mocked(findOtherNames)
      .mockResolvedValue({ names: ['樱裂·散落花瓣'], isAdult });
    return GET({
      url: 'https://site.test/api/search/names?title=花びら&year=2026',
    } as NextRequest);
  };

  expect(await ask(false)).toEqual({ names: ['樱裂·散落花瓣'], films: [] });
  expect(findOnAdultShelf).not.toHaveBeenCalled();
  expect(await ask(true)).toEqual({
    names: ['樱花绽裂 飘落的花瓣', '樱裂·散落花瓣'],
    films: [petals],
  });
});
