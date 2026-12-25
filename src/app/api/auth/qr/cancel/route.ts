import { NextRequest, NextResponse } from 'next/server';

import {
  getQrLoginSession,
  readQrLoginToken,
  saveQrLoginSession,
} from '@/lib/qr-login/store';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const token = await readQrLoginToken(request);
  if (!token)
    return NextResponse.json({ error: '缺少 token' }, { status: 400 });
  const session = await getQrLoginSession(token);
  if (session) {
    session.status = 'cancelled';
    session.authToken = undefined;
    await saveQrLoginSession(session);
  }
  return NextResponse.json({ ok: true });
}
