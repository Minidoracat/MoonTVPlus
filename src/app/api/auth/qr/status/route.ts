import { NextRequest, NextResponse } from 'next/server';

import { parseAuthInfo } from '@/lib/auth';
import {
  generateAuthCookieValue,
  getDeviceInfoFromUserAgent,
} from '@/lib/auth-cookie';
import { getQrLoginSession, saveQrLoginSession } from '@/lib/qr-login/store';
import { verifyRefreshToken } from '@/lib/refresh-token';

export const runtime = 'nodejs';

/**
 * 電視拿自己的一份登入，不和手機共用：電視登出不影響手機，「登入中的裝置」也各算一台。
 * 手機按完到電視來拿之間被登出或停用，就不給。
 */
async function tvLogin(phone: string, userAgent: string) {
  // 只用密碼的站台不分裝置
  if ((process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage') return phone;
  const { username = '', role, tokenId = '', refreshToken = '' } = parseAuthInfo(phone) ?? {};
  if (!(await verifyRefreshToken(username, tokenId, refreshToken))) return null;
  return generateAuthCookieValue({ username, role, deviceInfo: `${getDeviceInfoFromUserAgent(userAgent)} on TV` });
}

export async function GET(request: NextRequest) {
  const token = new URL(request.url).searchParams.get('token');
  const session = await getQrLoginSession(token);
  if (!session) return NextResponse.json({ status: 'expired' });

  const { authToken } = session;
  if (session.status === 'confirmed' && authToken) {
    session.status = 'used';
    session.authToken = undefined;
    await saveQrLoginSession(session);
    const login = await tvLogin(authToken, request.headers.get('user-agent') || '');
    if (!login) return NextResponse.json({ status: 'expired' });
    const response = NextResponse.json({ status: 'confirmed' });
    const expires = new Date();
    expires.setDate(expires.getDate() + 60);
    response.cookies.set('auth', login, {
      path: '/',
      expires,
      sameSite: 'lax',
      httpOnly: false,
      secure: false,
    });
    return response;
  }

  return NextResponse.json({ status: session.status, expiresAt: session.expiresAt });
}
