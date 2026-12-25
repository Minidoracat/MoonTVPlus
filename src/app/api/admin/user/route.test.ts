import type { NextRequest } from 'next/server';

import { POST } from './route';

interface User {
  role: string;
  banned?: boolean;
  tags?: string[];
}

let mockMe: string;
let mockUsers: Record<string, User>;
let mockTags: { name: string }[];

jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/auth', () => ({
  getAuthInfoFromCookie: () => ({ username: mockMe }),
}));
jest.mock('@/lib/refresh-token', () => ({
  revokeAllRefreshTokens: async () => undefined,
}));
jest.mock('@/lib/config', () => ({
  getConfig: async () => ({ UserConfig: { Users: [], Tags: mockTags } }),
}));
jest.mock('@/lib/db', () => ({
  db: {
    getUserInfoV2: async (name: string) => mockUsers[name] ?? null,
    updateUserInfoV2: async (name: string, patch: Partial<User>) => {
      Object.assign(mockUsers[name], patch);
    },
    getUsersByTag: async (tag: string) =>
      Object.keys(mockUsers).filter((name) =>
        mockUsers[name].tags?.includes(tag)
      ),
    saveAdminConfig: async () => undefined,
  },
}));

const send = async (body: unknown) =>
  (await POST({ json: async () => body } as unknown as NextRequest)).status;

beforeAll(() => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  process.env.USERNAME = 'boss';
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
beforeEach(() => {
  mockMe = 'boss';
  mockTags = [{ name: '家人' }, { name: '朋友' }];
  mockUsers = {
    boss: { role: 'owner', tags: ['家人'] },
    helper: { role: 'admin' },
    amy: { role: 'user', tags: ['家人', '朋友'] },
  };
});

it('刪群組只把人移出那一個群組，其他的留著', async () => {
  expect(
    await send({
      action: 'userGroup',
      groupAction: 'delete',
      groupName: '家人',
    })
  ).toBe(200);
  expect(mockUsers.amy.tags).toEqual(['朋友']);
  expect(mockUsers.boss.tags).toEqual([]);
  expect(mockTags).toEqual([{ name: '朋友' }]);
});

it('管理員改不了站長的群組、來源和密碼，也不能整批帶到他', async () => {
  mockMe = 'helper';
  for (const body of [
    { action: 'updateUserGroups', userGroups: [] },
    { action: 'updateUserApis', enabledApis: ['x'] },
    { action: 'changePassword', targetPassword: 'x' },
  ]) {
    expect(await send({ targetUsername: 'boss', ...body })).toBe(400);
  }
  const batch = (usernames: string[]) =>
    send({ action: 'batchUpdateUserGroups', usernames, userGroups: ['朋友'] });
  expect(await batch(['amy', 'boss'])).toBe(400);
  expect(mockUsers.boss.tags).toEqual(['家人']);
  expect(await batch(['amy', 'helper'])).toBe(200);
  mockMe = 'boss';
  expect(
    await send({
      action: 'updateUserGroups',
      targetUsername: 'boss',
      userGroups: ['朋友'],
    })
  ).toBe(200);
  expect(mockUsers.boss.tags).toEqual(['朋友']);
});
