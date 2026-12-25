import type { NextRequest } from 'next/server';

import { config, middleware } from './middleware';

jest.mock('next/server', () => ({
  NextResponse: class {
    status: number;
    constructor(_: string, { status }: { status: number }) {
      this.status = status;
    }
    static next() {
      return { status: 200 };
    }
  },
}));

/** 沒登入的人打開這個路徑 */
const open = async (pathname: string) => {
  // Next 用同一條規則決定要不要叫 middleware
  if (!new RegExp(`^${config.matcher[0]}$`).test(pathname)) return '沒經過';
  const response = await middleware({
    nextUrl: { pathname },
    headers: { get: () => null },
    cookies: { get: () => undefined },
  } as unknown as NextRequest);
  return response.status;
};

describe('電視版的路徑', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.PASSWORD = 'secret';
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it.each([
    '/tv',
    '/tv/detail',
    '/tv-code',
    '/api/tv-code',
    '/api/tv-remote/key',
    '/api/auth/qr/create',
    '/api/auth/qr/confirm',
  ])('站長關掉電視版，%s 就是 404', async (pathname) => {
    process.env.ENABLE_TV_MODE = 'false';
    expect(await open(pathname)).toBe(404);
  });

  it('電視沒登入也拿得到 QR 碼；手機要登入才能按確認', async () => {
    expect(await open('/api/auth/qr/create')).toBe(200);
    expect(await open('/api/auth/qr/status')).toBe(200);
    expect(await open('/api/auth/qr/confirm')).toBe(401);
    expect(await open('/api/tv-code')).toBe(401);
  });
});
