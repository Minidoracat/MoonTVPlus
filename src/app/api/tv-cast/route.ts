import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getUserDevices } from '@/lib/refresh-token';
import { canCastToTV } from '@/lib/server/tv-cast-policy';
import { isCastMedia, isCastOrder } from '@/lib/tv-cast';
import { castToTV, controlTV, listCastTVs } from '@/lib/tv-cast-hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** 自己帳號登入過的電視 → { tvs } */
export async function GET(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) return fail('未登录', 401);
  if (!(await canCastToTV(username))) return fail('站長沒有開放投到電視', 403);

  const devices = await getUserDevices(username);
  // 至少有正在用的這一台；一台都沒有是讀不到資料庫
  if (!devices.length) return fail('讀不到登入紀錄，請再試一次', 500);
  const tvs = listCastTVs(
    username,
    new Set(devices.map((device) => device.tokenId))
  );
  return NextResponse.json(
    { tvs },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/** 把一部片送到電視：{ id, media } → { status, error?, tv? }，status 的意思寫在 castToTV */
export async function POST(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) return fail('未登录', 401);
  if (!(await canCastToTV(username))) return fail('站長沒有開放投到電視', 403);

  const { id, media } = (await request.json().catch(() => null)) ?? {};
  if (typeof id !== 'string' || !isCastMedia(media)) {
    return fail('参数错误', 400);
  }
  return NextResponse.json(await castToTV(username, id, media));
}

/** 遙控：{ id, cast, set } → { status, error?, tv? }，status 的意思寫在 controlTV */
export async function PATCH(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) return fail('未登录', 401);
  if (!(await canCastToTV(username))) return fail('站長沒有開放投到電視', 403);

  const { id, cast, set } = (await request.json().catch(() => null)) ?? {};
  if (typeof id !== 'string' || typeof cast !== 'string' || !isCastOrder(set)) {
    return fail('参数错误', 400);
  }
  return NextResponse.json(await controlTV(username, id, cast, set));
}
