/**
 * 掃碼登入從頭走到尾：手機按確認 → 電視來拿 → 電視登出。假的只有資料庫和 Next 的外殼。
 * @jest-environment node
 */
import { webcrypto } from 'crypto';
import type { NextRequest } from 'next/server';

import { type AuthInfo, parseAuthInfo } from '@/lib/auth';
import { generateAuthCookieValue } from '@/lib/auth-cookie';
import { createQrLoginSession } from '@/lib/qr-login/store';
import { getUserDevices } from '@/lib/refresh-token';

import { middleware } from '@/middleware';

import { GET } from './route';
import { POST as confirm } from '../confirm/route';
import { POST as logout } from '../../../logout/route';

jest.mock('next/server', () => {
  class NextResponse {
    status: number;
    login = '';
    cookies = {
      set: (_: string, value: string) => {
        this.login = value;
      },
    };
    constructor(readonly body: unknown, init?: { status: number }) {
      this.status = init?.status ?? 200;
    }
    static json(body: unknown, init?: { status: number }) {
      return new NextResponse(body, init);
    }
    static next() {
      return new NextResponse(null);
    }
  }
  return { NextResponse };
});

// 它一載入就決定要不要分裝置，載入前要先設好
jest.mock('@/lib/auth-cookie', () => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  return jest.requireActual('@/lib/auth-cookie');
});

const mockHashes = new Map<string, Map<string, string>>();
jest.mock('@/lib/db', () => {
  const hash = (key: string) => {
    if (!mockHashes.has(key)) mockHashes.set(key, new Map());
    return mockHashes.get(key) as Map<string, string>;
  };
  return {
    getStorage: () => ({
      adapter: {
        hSet: async (key: string, id: string, value: string) =>
          hash(key).set(id, value),
        hGet: async (key: string, id: string) => hash(key).get(id) ?? null,
        hGetAll: async (key: string) => Object.fromEntries(hash(key)),
        hDel: async (key: string, id: string) => hash(key).delete(id),
      },
    }),
  };
});

/** cookie、authorization 放登入，其他是一般標頭 */
const request = (
  path: string,
  { cookie, ...headers }: Record<string, string>,
  body = {}
) => {
  const url = new URL(path, 'http://localhost');
  return {
    url: url.href,
    nextUrl: url,
    headers: { get: (name: string) => headers[name] ?? null },
    cookies: { get: () => cookie && { value: cookie } },
    json: async () => body,
  } as unknown as NextRequest;
};

/** 手機按「讓電視登入」；和實際一樣先過 middleware */
const press = async (token: string, login: Record<string, string>) => {
  const pressed = request('/api/auth/qr/confirm', login, { token });
  expect((await middleware(pressed)).status).toBe(200);
  expect((await confirm(pressed)).status).toBe(200);
};
const pickUp = async (token: string) => {
  const { body, login } = (await GET(
    request(`/api/auth/qr/status?token=${token}`, {
      'user-agent': 'Mozilla/5.0 (Linux; Android 12; BRAVIA) Chrome/120.0',
    })
  )) as unknown as { body: { status: string }; login: string };
  return { status: body.status, login };
};
const canOpen = async (login: string) =>
  (await middleware(request('/api/favorites', { cookie: login }))).status ===
  200;
const signOut = (login: string) =>
  logout(request('/api/logout', { cookie: login }));
const devices = async () =>
  (await getUserDevices('ming')).map(({ deviceInfo }) => deviceInfo);

/** 手機用帳號密碼登入拿到的那一份 */
const phoneLogin = () =>
  generateAuthCookieValue({
    username: 'ming',
    role: 'user',
    deviceInfo: 'Safari on iOS',
  });

const env = { ...process.env };
beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
});
beforeEach(() => {
  mockHashes.clear();
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  process.env.PASSWORD = 'secret';
  jest.spyOn(console, 'log').mockImplementation();
});
afterEach(() => {
  process.env = { ...env };
});

it('電視和手機各算一台：電視登出，手機照常用', async () => {
  const phone = await phoneLogin();
  const { token } = await createQrLoginSession();
  await press(token, { cookie: phone });
  const { status, login: tv } = await pickUp(token);

  expect(status).toBe('confirmed');
  expect(parseAuthInfo(tv)).toMatchObject({ username: 'ming', role: 'user' });
  expect(await devices()).toEqual(['Safari on iOS', 'Chrome on TV']);
  expect([await canOpen(phone), await canOpen(tv)]).toEqual([true, true]);

  await signOut(tv);
  expect(await devices()).toEqual(['Safari on iOS']);
  expect([await canOpen(phone), await canOpen(tv)]).toEqual([true, false]);
  // 同一張票不能再拿第二次
  expect(await pickUp(token)).toEqual({ status: 'used', login: '' });
});

it('電視來拿之前手機先登出了，電視就拿不到', async () => {
  const phone = await phoneLogin();
  const { token } = await createQrLoginSession();
  await press(token, { cookie: phone });
  await signOut(phone);

  expect(await pickUp(token)).toEqual({ status: 'expired', login: '' });
  expect(await devices()).toEqual([]);
});

it('標頭放自己的登入、cookie 填成站長，電視還是只拿到自己的身分', async () => {
  const mine = await phoneLogin();
  const fake: AuthInfo = { ...parseAuthInfo(mine), role: 'owner' };
  const { token } = await createQrLoginSession();
  await press(token, {
    authorization: `Bearer ${mine}`,
    cookie: encodeURIComponent(JSON.stringify(fake)),
  });

  const { login: tv } = await pickUp(token);
  expect(parseAuthInfo(tv)?.role).toBe('user');
});

it('只用密碼的站台不分裝置，電視拿到能用的同一份', async () => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'localstorage';
  const phone = encodeURIComponent(
    JSON.stringify({ role: 'owner', password: 'secret', username: 'default' })
  );
  const { token } = await createQrLoginSession();
  await press(token, { cookie: phone });

  const { login: tv } = await pickUp(token);
  expect(tv).toBe(phone);
  expect(await canOpen(tv)).toBe(true);
});
