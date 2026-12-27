import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getAvailableApiSites } from '@/lib/config';
import { canListen, hearDub } from '@/lib/server/dub-listen';

export const runtime = 'nodejs';

/**
 * 這個影片檔在說哪種語言：{ source, url } → { lang }。聽不出來是 null，現在抓不到回 503。
 * 收網址不收編號：清單上的那一列播的就是這個網址，伺服器自己再查一次可能查到別的檔。
 */
export async function POST(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) {
    return NextResponse.json({ error: '請先登入' }, { status: 401 });
  }
  if (!canListen()) {
    return NextResponse.json({ error: '沒有開這個功能' }, { status: 404 });
  }
  const { source, url } = (await request.json().catch(() => null)) ?? {};
  if (typeof url !== 'string' || !/^https?:\/\/.{1,2000}$/i.test(url)) {
    return NextResponse.json({ error: '沒有影片網址' }, { status: 400 });
  }
  const sites = [
    ...(await getAvailableApiSites(username)),
    ...(await getAvailableApiSites(username, true)),
  ];
  if (!sites.some((site) => site.key === source)) {
    return NextResponse.json({ error: '沒有這個來源' }, { status: 403 });
  }
  const lang = await hearDub(url);
  return lang === undefined
    ? NextResponse.json({ error: '現在聽不到，等一下再試' }, { status: 503 })
    : NextResponse.json({ lang });
}
