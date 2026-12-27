import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getUserDevices } from '@/lib/refresh-token';
import { issueCastTicket } from '@/lib/server/playback-token';
import {
  type HubTV,
  accountSince,
  canCastToTV,
  canUseTVOf,
  castTVFor,
  isSpecialSource,
} from '@/lib/server/tv-cast-policy';
import { isCastMedia, isCastOrder } from '@/lib/tv-cast';
import {
  castOwners,
  castToTV,
  controlTV,
  getCastTV,
  listCastTVs,
} from '@/lib/tv-cast-hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

const devicesOf = async (username: string) =>
  new Set((await getUserDevices(username)).map(({ tokenId }) => tokenId));

/** me 現在能用的電視：自己的，或主人授權過；電視登出了就不行 */
const reach = async (me: string, id: unknown) => {
  const tv = typeof id === 'string' ? getCastTV(id) : undefined;
  if (!tv || !(await canUseTVOf(tv.owner, me))) return null;
  return (await devicesOf(tv.owner)).has(tv.device) ? tv : null;
};

/** 回覆裡的電視也要遮過 */
const answer = async (
  me: string,
  { tv, ...reply }: { status: string; error?: string; tv?: HubTV }
) => NextResponse.json({ ...reply, tv: tv && (await castTVFor(me, tv)) });

/** 自己帳號登入過的電視，和別人授權給自己的 → { tvs } */
export async function GET(request: NextRequest) {
  const me = getAuthInfoFromCookie(request)?.username;
  if (!me) return fail('未登录', 401);
  if (!(await canCastToTV(me))) return fail('站長沒有開放投到電視', 403);

  const mine = await devicesOf(me);
  // 至少有正在用的這一台；一台都沒有是讀不到資料庫
  if (!mine.size) return fail('讀不到登入紀錄，請再試一次', 500);
  const tvs = listCastTVs(me, mine);
  for (const owner of castOwners()) {
    if (owner === me || !(await canUseTVOf(owner, me))) continue;
    const alive = await devicesOf(owner);
    // 一台都沒有也可能是一時讀不到，不能把他的電視從名單拿掉
    if (alive.size) tvs.push(...listCastTVs(owner, alive));
  }
  return NextResponse.json(
    { tvs: await Promise.all(tvs.map((tv) => castTVFor(me, tv))) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * 把一部片送到電視：{ id, media, over? } → { status, error?, tv? }，status 的意思寫在 castToTV。
 * 電視在播別的會回 busy，問過以後 over 帶它的 now.id 再送
 */
export async function POST(request: NextRequest) {
  const me = getAuthInfoFromCookie(request)?.username;
  if (!me) return fail('未登录', 401);
  if (!(await canCastToTV(me))) return fail('站長沒有開放投到電視', 403);

  const { id, media, over } = (await request.json().catch(() => null)) ?? {};
  if (!isCastMedia(media)) return fail('参数错误', 400);
  const tv = await reach(me, id);
  if (!tv) return NextResponse.json({ status: 'missing' });

  const { owner } = tv;
  const { key, source, record } = media;
  const ticket =
    owner !== me
      ? issueCastTicket({ by: me, since: await accountSince(me), owner, key })
      : '';
  if (ticket === null) return fail('PLAYBACK_PROXY_SECRET 未配置', 500);
  // key 可能是空的，之後就看不出是哪個來源，所以送出前先判斷
  const adult = Boolean(record.is_adult) || (await isSpecialSource(source));
  const full = { ...media, by: me, ticket, adult };
  return answer(me, await castToTV(tv.id, full, over));
}

/** 遙控：{ id, cast, set } → { status, error?, tv? }，status 的意思寫在 controlTV */
export async function PATCH(request: NextRequest) {
  const me = getAuthInfoFromCookie(request)?.username;
  if (!me) return fail('未登录', 401);
  if (!(await canCastToTV(me))) return fail('站長沒有開放投到電視', 403);

  const { id, cast, set } = (await request.json().catch(() => null)) ?? {};
  if (typeof cast !== 'string' || !isCastOrder(set)) {
    return fail('参数错误', 400);
  }
  const tv = await reach(me, id);
  if (!tv) return NextResponse.json({ status: 'offline' });
  return answer(me, await controlTV(tv.id, cast, set));
}
