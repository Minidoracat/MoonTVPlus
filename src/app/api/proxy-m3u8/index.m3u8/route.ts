import { NextRequest } from 'next/server';

import { limitDevice } from '@/lib/server/device-limit';
import { handleProxyM3u8 } from '@/lib/server/proxy-m3u8';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const maxDuration = 60;

/**
 * AirPlay 免 Cookie 全量代理入口（路径以 .m3u8 结尾，方便接收端识别 HLS）
 * GET /api/proxy-m3u8/index.m3u8?url=<原始m3u8地址>&source=<播放源>&pt=<签名令牌>
 */
export async function GET(request: NextRequest) {
  return limitDevice(request, () =>
    handleProxyM3u8(request, { requirePlaybackToken: true })
  );
}
