/** @jest-environment node */
import type { NextRequest } from 'next/server';

import { castShareKey } from '@/lib/tv-cast';
import { registerCastTV } from '@/lib/tv-cast-hub';

import { GET, PATCH, POST } from './route';
import { DELETE, GET as SHARES, POST as SHARE } from './share/route';
import { POST as SAVE } from '../playrecords/route';

let mockMe: string;
/** 開著安全模式、看不到成人片的人 */
let mockSafe: string[];
/** 登入著的裝置 */
let mockDevices: Record<string, string[]>;
let mockValues: Record<string, string>;
let mockUsers: Record<
  string,
  { role: string; banned: boolean; created_at: number }
>;
let mockSaved: string[];

jest.mock('server-only', () => ({}), { virtual: true });
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status: number }) => ({
      status: init?.status ?? 200,
      json: async () => JSON.parse(JSON.stringify(body)),
    }),
  },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: mockMe }),
}));
jest.mock('@/lib/refresh-token', () => ({
  getUserDevices: async (name: string) =>
    (mockDevices[name] ?? []).map((tokenId) => ({ tokenId })),
}));
jest.mock('@/lib/config', () => ({
  getConfig: async () => ({ SpecialSourceApis: ['special'] }),
}));
jest.mock('@/lib/permissions', () => ({
  canSeeAdultVideo: async (name: string) => !mockSafe.includes(name),
  hideAdultVideos: async () => () => true,
}));
jest.mock('@/lib/db', () => ({
  db: {
    getGlobalValue: async (key: string) => mockValues[key] ?? null,
    setGlobalValue: async (key: string, value: string) => {
      mockValues[key] = value;
    },
    getUserInfoV2: async (name: string) => mockUsers[name] ?? null,
    getAllUsers: async () => Object.keys(mockUsers),
    savePlayRecord: async (name: string, source: string, id: string) => {
      mockSaved.push(`${name} ${source}+${id}`);
    },
    storage: { cleanupOldPlayRecords: async () => undefined },
  },
}));

const call = async (
  run: (
    request: NextRequest
  ) => Promise<{ status: number; json: () => Promise<any> }>,
  who: string,
  body?: object
) => {
  mockMe = who;
  const response = await run({ json: async () => body } as NextRequest);
  return { code: response.status, ...(await response.json()) };
};

const KEY = 'src+1';
const media = (id: string, key = KEY) => ({
  id,
  key,
  source: '',
  url: 'https://x/a.m3u8',
  start: 0,
  record: { title: '片' },
});

/** 主人的電視：收到就回報正在播那一部 */
const plug = (adult?: boolean) => {
  const got: any[] = [];
  let tell: (now: unknown) => void;
  registerCastTV(
    {
      once: () => undefined,
      on: (_event: string, run: typeof tell) => (tell = run),
      timeout: () => ({
        emitWithAck: async (event: string, sent: any) => {
          got.push(sent);
          if (event === 'tv-cast:play') {
            const { id, key, by, record } = sent;
            tell({
              id,
              key,
              by,
              adult,
              title: record.title,
              episode: '第 1 集',
              at: 0,
              status: 'playing',
            });
          }
          return { success: true };
        },
      }),
    } as any,
    { username: 'dad', tokenId: 'tv1' },
    { name: '客廳', shares: true, now: null }
  );
  return got;
};

const tvsOf = async (who: string) => (await call(GET, who)).tvs;

beforeEach(() => {
  delete (globalThis as Record<string, unknown>).__moonTvCastHub;
  process.env.USERNAME = 'dad';
  process.env.PLAYBACK_PROXY_SECRET = 'test';
  mockSafe = [];
  mockDevices = { dad: ['tv1'], mom: ['p1'], kid: ['p2'] };
  mockValues = {};
  mockSaved = [];
  mockUsers = {
    mom: { role: 'admin', banned: false, created_at: 5 },
    kid: { role: 'user', banned: false, created_at: 7 },
  };
});
afterEach(() => jest.useRealTimers());

test('授權才看得到、投得到、遙控得到；到期、收回、停用、刪掉重建都不行', async () => {
  const got = plug(false);
  const [{ id, device }] = await tvsOf('dad');
  expect(device).toBe('tv1');
  const blocked = async () => {
    expect(await tvsOf('kid')).toEqual([]);
    expect(await call(POST, 'kid', { id, media: media('x') })).toMatchObject({
      status: 'missing',
    });
    expect(
      await call(PATCH, 'kid', { id, cast: 'a', set: { stop: true } })
    ).toMatchObject({ status: 'offline' });
    expect(got).toEqual([]);
  };
  const allowed = async () => expect(await tvsOf('kid')).toHaveLength(1);
  await blocked();

  jest.useFakeTimers();
  await call(SHARE, 'dad', { user: 'kid', days: 1 });
  await allowed();
  // 家人拿不到登入的代號
  expect(JSON.stringify(await tvsOf('kid'))).not.toContain('tv1');
  expect((await tvsOf('kid'))[0]).toMatchObject({
    id,
    owner: 'dad',
    name: '客廳',
  });
  jest.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
  await blocked();

  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  await call(SHARE, 'dad', { user: 'mom', days: 7 });
  await allowed();
  mockUsers.kid.banned = true;
  await blocked();
  mockUsers.kid = { role: 'user', banned: false, created_at: 99 };
  await blocked();
  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  await allowed();
  // 電視登出了
  mockDevices.dad = ['phone'];
  await blocked();
});

test('收回只收那一個人；找不到的帳號、期限不對的不收', async () => {
  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  await call(SHARE, 'dad', { user: 'mom', days: 7 });
  expect(await call(SHARES, 'dad')).toMatchObject({ people: ['kid', 'mom'] });
  // 一般帳號看不到網站上有誰
  expect((await call(SHARES, 'kid')).people).toBeUndefined();
  expect((await call(SHARES, 'mom')).people).toEqual(['dad', 'kid']);
  expect(await call(SHARE, 'dad', { user: 'nobody', days: 0 })).toMatchObject({
    code: 404,
  });
  expect(await call(SHARE, 'dad', { user: 'dad', days: 0 })).toMatchObject({
    code: 400,
  });
  expect(await call(SHARE, 'dad', { user: 'kid', days: 2 })).toMatchObject({
    code: 400,
  });
  const { shares } = await call(DELETE, 'dad', { user: 'kid' });
  expect(shares).toMatchObject([{ user: 'mom' }]);
  expect(JSON.parse(mockValues[castShareKey('dad')])).toHaveLength(1);
});

test('家人投的寫進家人的紀錄，票換一部、換一個主人、改過都不收', async () => {
  const got = plug(false);
  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  const [{ id }] = await tvsOf('dad');
  // 手機說自己是誰不算
  await call(POST, 'kid', {
    id,
    media: { ...media('a'), by: 'dad', ticket: '' },
  });
  const { by, ticket } = got[0];
  expect(by).toBe('kid');

  const record = { title: '片', source_name: '來源', index: 1, play_time: 9 };
  const save = (who: string, key: string, pass?: string) =>
    call(SAVE as any, who, { key, record, ticket: pass });
  expect(await save('dad', KEY, ticket)).toMatchObject({
    code: 200,
    shared: true,
  });
  expect(mockSaved).toEqual(['kid src+1']);
  expect(await save('dad', 'src+2', ticket)).toMatchObject({ code: 403 });
  expect(await save('mom', KEY, ticket)).toMatchObject({ code: 403 });
  expect(await save('dad', KEY, `${ticket}x`)).toMatchObject({ code: 403 });
  // 收回以後這一集照樣寫，但跟電視說不要再接下一集；主人自己的不會說
  await call(DELETE, 'dad', { user: 'kid' });
  expect(await save('dad', KEY, ticket)).toMatchObject({
    code: 200,
    shared: false,
  });
  expect((await save('dad', KEY)).shared).toBeUndefined();
  expect(mockSaved.splice(1)).toEqual(['kid src+1', 'dad src+1']);
  // 帳號刪掉後有人用同名註冊，舊的票寫不進去
  mockUsers.kid = { role: 'user', banned: false, created_at: 99 };
  expect(await save('dad', KEY, ticket)).toMatchObject({ code: 403 });
  expect(mockSaved).toHaveLength(1);

  // 主人自己投的沒有票，照舊寫主人的
  await call(POST, 'dad', { id, over: 'a', media: media('b') });
  expect(got[1]).toMatchObject({ id: 'b', by: 'dad', ticket: '' });
  await save('dad', KEY, '');
  expect(mockSaved[1]).toBe('dad src+1');
});

test('主人的登入紀錄一時讀不到，下次還看得到他的電視', async () => {
  plug(false);
  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  mockDevices.dad = [];
  expect(await tvsOf('kid')).toEqual([]);
  mockDevices.dad = ['tv1'];
  expect(await tvsOf('kid')).toHaveLength(1);
});

test('成人片：別人只知道電視使用中，還是能停；問要不要換的時候也看不到片名', async () => {
  const got = plug(true);
  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  const [{ id }] = await tvsOf('dad');
  await call(POST, 'dad', { id, media: media('a') });

  const seen = (await tvsOf('kid'))[0].now;
  expect(seen).toMatchObject({
    id: 'a',
    by: 'dad',
    hidden: true,
    title: '',
    key: '',
    episode: '',
  });
  expect(seen.adult).toBeUndefined();
  const busy = await call(POST, 'kid', { id, media: media('b', 'src+2') });
  expect(busy).toMatchObject({
    status: 'busy',
    tv: { now: { hidden: true, title: '' } },
  });
  const stop = await call(PATCH, 'kid', { id, cast: 'a', set: { stop: true } });
  expect(stop).toMatchObject({ status: 'ok', tv: { now: { title: '' } } });
  expect(got).toHaveLength(2);

  expect((await tvsOf('dad'))[0].now).toMatchObject({ title: '片', key: KEY });
  mockSafe = ['dad'];
  expect((await tvsOf('dad'))[0].now).toMatchObject({
    hidden: true,
    title: '',
  });
});

test('舊版 App 不會說是不是成人片，不確定就不給別人看；特殊來源一律當成是', async () => {
  plug();
  await call(SHARE, 'dad', { user: 'kid', days: 0 });
  const [{ id }] = await tvsOf('dad');
  await call(POST, 'dad', { id, media: media('a') });
  expect((await tvsOf('kid'))[0].now.hidden).toBe(true);
  expect((await tvsOf('dad'))[0].now.title).toBe('片');

  plug(false);
  await call(POST, 'dad', { id, media: media('a', 'special+1') });
  expect((await tvsOf('kid'))[0].now.hidden).toBe(true);
  // 先播別集時不寫紀錄，key 是空的：送出前就要跟電視說
  const got = plug(false);
  const film = { ...media('a', ''), source: 'special' };
  await call(POST, 'dad', { id, media: film });
  await call(POST, 'dad', { id, over: 'a', media: media('b') });
  expect(got.map(({ adult }) => adult)).toEqual([true, false]);
  expect((await tvsOf('kid'))[0].now).toMatchObject({ title: '片', by: 'dad' });
});
