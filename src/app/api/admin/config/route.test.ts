import type { NextRequest } from 'next/server';

import { PATCH } from './route';

let mockSaved: Record<string, unknown>;
let mockDegraded = false;
const mockSave = jest.fn();

jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: 'boss' }),
}));
jest.mock('@/lib/config', () => ({
  getConfig: async () => mockSaved,
  isDegradedConfigObject: () => mockDegraded,
  configSelfCheck: (config: unknown) => config,
  setCachedConfig: async () => undefined,
}));
jest.mock('@/lib/db', () => ({
  db: {
    getUserInfoV2: async () => ({ role: 'admin', banned: false }),
    saveAdminConfig: (config: unknown) => mockSave(config),
  },
}));

const send = async (body: unknown) =>
  (await PATCH({ json: async () => body } as unknown as NextRequest)).status;

beforeAll(() => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
});
beforeEach(() => {
  mockSave.mockClear();
  mockDegraded = false;
  mockSaved = {
    SiteConfig: { SiteName: '新名稱', EnableMovieRequest: true },
    OPDSConfig: {
      Enabled: true,
      Sources: [{ id: 'a' }],
      LegadoSubscriptions: [{ url: '別人剛匯入的' }],
    },
    SuwayomiConfig: { ServerURL: 'old', SourceIds: ['s'] },
    EmbyConfig: { ServerURL: '剛存的' },
  };
});

it('只送自己那一段：別的段、同一段裡別頁的欄位都留著', async () => {
  expect(await send({ SiteConfig: { EnableMovieRequest: false } })).toBe(200);
  expect(mockSave).toHaveBeenLastCalledWith({
    ...mockSaved,
    SiteConfig: { SiteName: '新名稱', EnableMovieRequest: false },
  });
  expect(await send({ OPDSConfig: { Sources: [] } })).toBe(200);
  expect(mockSave).toHaveBeenLastCalledWith({
    ...mockSaved,
    OPDSConfig: {
      Enabled: true,
      Sources: [],
      LegadoSubscriptions: [{ url: '別人剛匯入的' }],
    },
  });
});

it('漫畫來源的白名單、黑名單不收送來的', async () => {
  await send({ SuwayomiConfig: { ServerURL: 'new', SourceIds: [] } });
  expect(mockSave.mock.lastCall[0].SuwayomiConfig).toEqual({
    ServerURL: 'new',
    SourceIds: ['s'],
    DisabledSourceIds: [],
  });
});

it('讀不到資料庫時不存，才不會用預設值蓋掉真的設定', async () => {
  mockDegraded = true;
  expect(await send({ SiteConfig: { SiteName: 'x' } })).toBe(503);
  expect(mockSave).not.toHaveBeenCalled();
});
