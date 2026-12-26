import { cookies } from 'next/headers';

import { parseAuthInfo } from '@/lib/auth';
import { getMangaAdultView } from '@/lib/permissions';
import { SPECIAL_SOURCE_COOKIE } from '@/lib/special-source.client';

/** 特殊來源整站都是成人片，看不到成人內容的帳號當作沒有這個功能 */
export async function seesSpecialSource() {
  const username = parseAuthInfo(cookies().get('auth')?.value)?.username;
  return (await getMangaAdultView(username)) === 'shown';
}

/** 特殊來源的頁面能不能打開：帳號看得到，這台裝置也在 /sp 打開了 */
export const isSpecialSourceOpen = async () =>
  cookies().get(SPECIAL_SOURCE_COOKIE)?.value === '1' && seesSpecialSource();
