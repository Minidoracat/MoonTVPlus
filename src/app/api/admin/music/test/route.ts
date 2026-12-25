import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { db } from '@/lib/db';
import { unwrapLxArray } from '@/lib/music-v2';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

/**
 * 測試 lxserver 連不連得上。用畫面上填的值，沒儲存也能測。
 * 只拿榜單名稱（lxserver 內建的固定清單，不會連到音樂平台）；
 * 不可以改成搜尋或取播放網址：來源會因為請求太多封 IP。
 */
export async function POST(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (username !== process.env.USERNAME) {
    const userInfo = await db.getUserInfoV2(username);
    if (!userInfo || userInfo.role !== 'admin' || userInfo.banned) {
      return NextResponse.json({ error: '權限不足' }, { status: 401 });
    }
  }

  const { BaseUrl, Token } = (await request.json()) as {
    BaseUrl?: string;
    Token?: string;
  };
  const baseUrl = normalizeApiBaseUrl(BaseUrl);
  if (!/^https?:\/\//i.test(baseUrl)) {
    return NextResponse.json(
      { error: '網址要用 http:// 或 https:// 開頭' },
      { status: 400 }
    );
  }

  let error = '這個網址沒有回應，檢查網址和伺服器有沒有開著';
  try {
    const response = await fetch(
      `${baseUrl}/api/music/leaderboard/boards?source=kw`,
      {
        headers: {
          Accept: 'application/json',
          ...(Token?.trim() && { 'x-user-token': Token.trim() }),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      }
    );
    if (response.status === 401 || response.status === 403) {
      error = '伺服器不接受這組存取金鑰';
    } else if (!response.ok) {
      error = `伺服器回應 ${response.status}，檢查網址對不對`;
    } else {
      const boards = unwrapLxArray(await response.json().catch(() => null));
      if (boards.length) {
        return NextResponse.json({ success: true, boards: boards.length });
      }
      error = '這個網址有回應，但不是 lxserver';
    }
  } catch {
    // 連不上或等太久，用上面那句
  }
  return NextResponse.json({ success: false, error }, { status: 502 });
}
