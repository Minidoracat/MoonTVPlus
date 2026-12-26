/* eslint-disable no-console */
import { NextRequest, NextResponse } from 'next/server';

import { listAdultShelf } from '@/lib/adult-shelf';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getAvailableApiSites } from '@/lib/config';
import { canSeeAdultVideo } from '@/lib/permissions';

export const runtime = 'nodejs';

/** 動漫頁「里番」分頁的清單，可以篩選和排序。看不到成人內容的帳號和安全模式直接擋 */
export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!(await canSeeAdultVideo(username))) {
    return NextResponse.json(
      { error: '這個帳號看不到成人內容' },
      { status: 403, headers }
    );
  }
  const params = new URL(request.url).searchParams;
  const page = Number(params.get('page') ?? 1);
  if (!Number.isInteger(page) || page < 1) {
    return NextResponse.json({ error: '頁碼格式錯誤' }, { status: 400 });
  }
  try {
    const sites = await getAvailableApiSites(username);
    return NextResponse.json(
      {
        results: await listAdultShelf(sites, page, {
          genre: params.get('genre')?.trim(),
          year: params.get('year') ?? undefined,
          episodes: params.get('episodes') ?? undefined,
          sort: params.get('sort') ?? undefined,
        }),
      },
      { headers }
    );
  } catch (error) {
    console.error('讀不到里番清單:', error);
    return NextResponse.json(
      { error: '來源沒有回應' },
      { status: 502, headers }
    );
  }
}
