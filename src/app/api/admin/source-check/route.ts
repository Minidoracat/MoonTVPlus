/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { packSourceCheck, readSourceCheck } from '@/lib/source-check';

export const runtime = 'nodejs';

const SAVE_KEY = 'source_check';
const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

async function isAdmin(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) return false;
  if (username === process.env.USERNAME) return true;
  const user = await db.getUserInfoV2(username);
  return !!user && user.role === 'admin' && !user.banned;
}

const run = async (
  request: NextRequest,
  work: () => Promise<NextResponse>
): Promise<NextResponse> => {
  try {
    if (!(await isAdmin(request))) {
      return NextResponse.json({ error: '權限不足' }, { status: 401 });
    }
    return await work();
  } catch (error) {
    console.error('影片來源的檢查結果讀寫失敗:', error);
    return NextResponse.json(
      { error: '檢查結果讀寫失敗，請稍後再試' },
      { status: 500 }
    );
  }
};

/** 上次檢查影片來源的結果 */
export async function GET(request: NextRequest) {
  return run(request, async () => {
    const { SourceConfig } = await getConfig();
    return NextResponse.json(
      readSourceCheck(await db.getGlobalValue(SAVE_KEY), SourceConfig),
      NO_STORE
    );
  });
}

/** 檢查完把結果存起來。body：{ results: Record<來源代號, 'ok' | 'empty' | 'bad'> } */
export async function POST(request: NextRequest) {
  return run(request, async () => {
    const body = await request.json().catch(() => null);
    const results = body?.results;
    if (!results || typeof results !== 'object' || Array.isArray(results)) {
      return NextResponse.json({ error: '參數格式錯誤' }, { status: 400 });
    }
    const { SourceConfig } = await getConfig();
    const raw = packSourceCheck(results, SourceConfig, Date.now());
    await db.setGlobalValue(SAVE_KEY, raw);
    return NextResponse.json(readSourceCheck(raw, SourceConfig), NO_STORE);
  });
}
