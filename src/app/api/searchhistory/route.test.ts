import type { NextRequest } from 'next/server';

import { POST } from './route';

let mockSaved: string[];

jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'me' }),
}));
jest.mock('@/lib/db', () => ({
  db: {
    getUserInfoV2: async () => ({ banned: false }),
    getSearchHistory: async () => [...mockSaved],
    // 和 kvrocks 一樣分兩步，兩台同時搜會有兩筆一樣的
    addSearchHistory: async (_user: string, word: string) => {
      mockSaved = mockSaved.filter((text) => text !== word);
      await Promise.resolve();
      mockSaved = [word, ...mockSaved];
    },
    deleteSearchHistory: async (_user: string, word: string) => {
      mockSaved = mockSaved.filter((text) => text !== word);
    },
  },
}));

const add = async (keyword: string) =>
  (await POST({ json: async () => ({ keyword }) } as NextRequest)).json();

it('同一個詞的繁體、簡體寫法只留剛找的那個', async () => {
  mockSaved = ['庆余年', '繁花'];
  expect(await add('慶餘年')).toEqual(['慶餘年', '繁花']);
  expect(await add('庆余年')).toEqual(['庆余年', '繁花']);
  expect(mockSaved).toEqual(['庆余年', '繁花']);
});

it('兩台裝置同時搜，會留下一個，不會都不見', async () => {
  mockSaved = [];
  await Promise.all([add('庆余年'), add('慶餘年')]);
  expect(mockSaved).toEqual(['慶餘年']);
  mockSaved = [];
  await Promise.all([add('慶餘年'), add('慶餘年')]);
  expect(mockSaved).toContain('慶餘年');
});
