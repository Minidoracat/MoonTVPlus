import type { NextRequest } from 'next/server';

import {
  claimQrLoginCode,
  createQrLoginSession,
  getQrLoginSession,
  qrLoginUser,
} from '@/lib/qr-login/store';

import { POST } from './route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (_: unknown, init?: { status: number }) => ({
      status: init?.status ?? 200,
    }),
  },
}));

const cookieOf = (username: string) =>
  encodeURIComponent(JSON.stringify({ username }));
const confirm = async (token: unknown, username: string) => {
  const response = await POST({
    json: async () => {
      if (token === undefined) throw new SyntaxError('壞的 JSON');
      return { token };
    },
    cookies: { get: () => ({ value: cookieOf(username) }) },
    headers: { get: () => null },
  } as unknown as NextRequest);
  return response.status;
};

describe('手機按讓電視登入', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('只有輸入號碼的帳號能確認，確認過就不能再換成別人', async () => {
    const { token, code } = await createQrLoginSession();
    await claimQrLoginCode(code, qrLoginUser({ username: 'ming' }));
    expect(await confirm(token, 'other')).toBe(403);
    expect(await confirm(token, 'ming')).toBe(200);
    expect(await confirm(token, 'ming')).toBe(400);
    expect((await getQrLoginSession(token))?.authToken).toBe(cookieOf('ming'));
  });

  it('掃 QR 碼的沒有輸入過號碼，誰都能確認，但只能一次', async () => {
    const { token } = await createQrLoginSession();
    expect(await confirm(token, 'ming')).toBe(200);
    expect(await confirm(token, 'other')).toBe(400);
    expect((await getQrLoginSession(token))?.authToken).toBe(cookieOf('ming'));
  });

  it('只用密碼的站台不看帳號名稱，隨便填都算同一個人', async () => {
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'localstorage';
    const { token, code } = await createQrLoginSession();
    await claimQrLoginCode(code, qrLoginUser({ username: '隨便填' }));
    expect(await confirm(token, '又換一個')).toBe(200);
  });

  it.each([undefined, null, 5, ''])('送來 %p 回 400', async (token) => {
    expect(await confirm(token, 'ming')).toBe(400);
  });
});
