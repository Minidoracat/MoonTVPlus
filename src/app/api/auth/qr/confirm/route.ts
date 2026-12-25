import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import {
  getQrLoginSession,
  qrLoginUser,
  readQrLoginToken,
  saveQrLoginSession,
} from '@/lib/qr-login/store';

export const runtime = 'nodejs';

/** 電視每兩秒來拿一次；一分鐘沒來就不留手機的登入 */
const PICKUP_MS = 60_000;

/** 手機按了「讓電視登入」。手機的登入由 middleware 先驗過 */
export async function POST(request: NextRequest) {
  const token = await readQrLoginToken(request);
  if (!token) return NextResponse.json({ error: '缺少 token' }, { status: 400 });
  const session = await getQrLoginSession(token);
  if (!session || session.status === 'expired') return NextResponse.json({ error: '二维码已过期' }, { status: 410 });
  if (session.status !== 'pending' && session.status !== 'scanned') return NextResponse.json({ error: '二维码不可用' }, { status: 400 });

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo) return NextResponse.json({ error: '请先在手机端登录后再确认' }, { status: 401 });

  if (session.claimedBy && session.claimedBy !== qrLoginUser(authInfo)) {
    return NextResponse.json({ error: '这组号码是别的账号输入的' }, { status: 403 });
  }

  session.status = 'confirmed';
  session.expiresAt = Date.now() + PICKUP_MS;
  // 存 middleware 驗過的這一份，不能直接拿 cookie：有帶 Authorization 時只驗標頭，cookie 可以亂填
  session.authToken = encodeURIComponent(JSON.stringify(authInfo));
  session.userAgent = request.headers.get('user-agent') || '';
  await saveQrLoginSession(session);
  return NextResponse.json({ ok: true, status: 'confirmed' });
}
