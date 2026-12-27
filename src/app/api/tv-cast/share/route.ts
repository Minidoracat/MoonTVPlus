import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { db } from '@/lib/db';
import { lockManager } from '@/lib/lock';
import {
  accountSince,
  canCastToTV,
  getCastShares,
} from '@/lib/server/tv-cast-policy';
import { type CastShare, castShareKey } from '@/lib/tv-cast';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** 0 是一直可以 */
const DAYS = [0, 1, 7, 30];
const DAY_MS = 24 * 60 * 60 * 1000;

/** 站長、管理員本來就看得到全部帳號，直接給名單選；其他人自己打帳號名 */
const peopleFor = async (me: string) => {
  if (me !== process.env.USERNAME) {
    const info = await db.getUserInfoV2(me);
    if (info?.role !== 'admin' || info.banned) return undefined;
  }
  const names = new Set(await db.getAllUsers());
  if (process.env.USERNAME) names.add(process.env.USERNAME);
  names.delete(me);
  return Array.from(names).sort();
};

/** 改自己的名單，回改完的 */
const change = async (
  me: string,
  edit: (shares: CastShare[]) => CastShare[]
) => {
  const release = await lockManager.acquire(castShareKey(me));
  try {
    const shares = edit(await getCastShares(me));
    await db.setGlobalValue(castShareKey(me), JSON.stringify(shares));
    return NextResponse.json({ shares });
  } finally {
    release();
  }
};

/** 誰能用我的電視 → { shares, people? } */
export async function GET(request: NextRequest) {
  const me = getAuthInfoFromCookie(request)?.username;
  if (!me) return fail('未登录', 401);
  const [shares, people] = await Promise.all([
    getCastShares(me),
    peopleFor(me),
  ]);
  return NextResponse.json({ shares, people });
}

/** 授權：{ user, days }，已經在名單上的就是改期限 → { shares } */
export async function POST(request: NextRequest) {
  const me = getAuthInfoFromCookie(request)?.username;
  if (!me) return fail('未登录', 401);
  if (!(await canCastToTV(me))) return fail('站長沒有開放投到電視', 403);

  const { user, days } = (await request.json().catch(() => null)) ?? {};
  if (typeof user !== 'string' || !DAYS.includes(days)) {
    return fail('参数错误', 400);
  }
  if (user === me) return fail('這是你自己的帳號', 400);
  const since = user ? await accountSince(user) : null;
  if (since === null) {
    return fail('找不到這個帳號，大小寫也要一樣', 404);
  }
  const until = days && Date.now() + days * DAY_MS;
  return change(me, (shares) => [
    ...shares.filter((share) => share.user !== user),
    { user, until, since },
  ]);
}

/** 收回：{ user } → { shares }。正在播的不會停 */
export async function DELETE(request: NextRequest) {
  const me = getAuthInfoFromCookie(request)?.username;
  if (!me) return fail('未登录', 401);
  const { user } = (await request.json().catch(() => null)) ?? {};
  return change(me, (shares) => shares.filter((share) => share.user !== user));
}
