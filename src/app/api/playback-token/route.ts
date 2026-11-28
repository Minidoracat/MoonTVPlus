import { NextResponse } from 'next/server';

import { issuePlaybackToken } from '@/lib/server/playback-token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 签发 AirPlay 代理用的短期播放令牌（Cookie 鉴权由 middleware 负责）
 * GET /api/playback-token → { token, expiresAt }（expiresAt 为 Unix 秒）
 */
export async function GET() {
  const issued = issuePlaybackToken();
  if (!issued) {
    return NextResponse.json(
      { error: 'PLAYBACK_PROXY_SECRET 未配置' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(issued, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
