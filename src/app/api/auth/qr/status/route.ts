import { NextRequest, NextResponse } from 'next/server';

import { getQrLoginSession, saveQrLoginSession } from '@/lib/qr-login/store';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const token = new URL(request.url).searchParams.get('token');
  const session = await getQrLoginSession(token);
  if (!session) return NextResponse.json({ status: 'expired' });

  const { authToken } = session;
  if (session.status === 'confirmed' && authToken) {
    session.status = 'used';
    session.authToken = undefined;
    await saveQrLoginSession(session);
    const response = NextResponse.json({ status: 'confirmed' });
    const expires = new Date();
    expires.setDate(expires.getDate() + 60);
    response.cookies.set('auth', authToken, {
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
