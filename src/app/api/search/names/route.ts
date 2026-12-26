import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { findOtherNames } from '@/lib/title-alias';

export const runtime = 'nodejs';

/** 這部片別的中文名。每個來源都沒有同名的，播放頁和電視版拿這些再找一次 */
export async function GET(request: NextRequest) {
  if (!getAuthInfoFromCookie(request)?.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title')?.trim() ?? '';
  const year = searchParams.get('year') ?? '';
  if (!title || title.length > 200 || !/^\d{4}$/.test(year)) {
    return NextResponse.json({ error: '片名或年份格式錯誤' }, { status: 400 });
  }
  return NextResponse.json({
    names: await findOtherNames(title, Number(year)),
  });
}
