import { NextRequest, NextResponse } from 'next/server';

import { markQrLoginScanned } from '@/lib/qr-login/store';

export const runtime = 'nodejs';

/** 手機打開確認頁時說一聲，電視才會寫「手機掃到了」 */
export async function POST(request: NextRequest) {
  const { token } = await request.json();
  await markQrLoginScanned(token);
  return NextResponse.json({ ok: true });
}
