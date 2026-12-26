import { NextRequest, NextResponse } from 'next/server';

import { findOnAdultShelf } from '@/lib/adult-shelf';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getAvailableApiSites } from '@/lib/config';
import { canSeeAdultVideo } from '@/lib/permissions';
import { findOtherNames } from '@/lib/title-alias';

export const runtime = 'nodejs';

/**
 * 這部片別的中文名。每個來源都沒有同名的，播放頁和電視版拿這些再找一次。
 * films 是已經在來源找到的同一部，片名也放在 names 裡
 */
export async function GET(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title')?.trim() ?? '';
  const year = searchParams.get('year') ?? '';
  if (!title || title.length > 200 || !/^\d{4}$/.test(year)) {
    return NextResponse.json({ error: '片名或年份格式錯誤' }, { status: 400 });
  }
  const { names, isAdult } = await findOtherNames(
    title,
    Number(year),
    await canSeeAdultVideo(username)
  );
  const films = isAdult
    ? await findOnAdultShelf(
        [title, ...names],
        year,
        await getAvailableApiSites(username)
      )
    : [];
  return NextResponse.json(
    { names: [...films.map((film) => film.title), ...names], films },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
