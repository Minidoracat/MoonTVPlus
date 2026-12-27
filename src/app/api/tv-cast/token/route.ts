import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { verifyRefreshToken } from '@/lib/refresh-token';
import { issuePlaybackToken } from '@/lib/server/playback-token';
import { canCastToTV } from '@/lib/server/tv-cast-policy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 短一點：網站重啟會忘記誰登出過，到期後就換不到新的 */
const TTL_SECONDS = 30 * 60;

/** 電視換播放通行碼 → { token, ttl }（ttl 是秒，電視的時鐘不一定準） */
export async function GET(request: NextRequest) {
  const { username, tokenId, refreshToken } =
    getAuthInfoFromCookie(request) ?? {};
  // 登入的簽章沒有包含裝置代號，要對資料庫裡那份才算數
  if (
    !username ||
    !tokenId ||
    !refreshToken ||
    !(await verifyRefreshToken(username, tokenId, refreshToken))
  ) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }
  if (!(await canCastToTV(username))) {
    return NextResponse.json({ error: '站長沒有開放投到電視' }, { status: 403 });
  }
  const issued = issuePlaybackToken(TTL_SECONDS, { username, tokenId });
  if (!issued) {
    return NextResponse.json(
      { error: 'PLAYBACK_PROXY_SECRET 未配置' },
      { status: 500 }
    );
  }
  return NextResponse.json(
    { token: issued.token, ttl: TTL_SECONDS },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
