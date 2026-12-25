import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { claimQrLoginCode } from '@/lib/qr-login/store';

export const runtime = 'nodejs';

/**
 * 用電視上的六位數字換那張 QR 登入票。
 * 沒有放在 /api/auth/qr 底下：那裡不檢查登入，這裡要先由 middleware 驗過帳號才能猜號碼。
 */
export async function POST(request: NextRequest) {
  const auth = getAuthInfoFromCookie(request);
  if (!auth) {
    return NextResponse.json({ error: '請先登入' }, { status: 401 });
  }
  const { code } = await request.json();
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: '號碼要六位數字' }, { status: 400 });
  }
  // 只用密碼的站台沒有帳號名稱，全站共用一份次數
  const result = await claimQrLoginCode(code, auth.username || 'default');
  if ('token' in result) return NextResponse.json(result);
  if ('left' in result) return NextResponse.json(result, { status: 404 });
  return NextResponse.json(
    { error: '試太多次了' },
    { status: 429, headers: { 'Retry-After': String(result.waitSeconds) } }
  );
}
