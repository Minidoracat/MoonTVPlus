import { NextRequest } from 'next/server';

import { handleProxyM3u8 } from '@/lib/server/proxy-m3u8';

export const runtime = 'nodejs';

export const maxDuration = 60; // 设置最大执行时间为 60 秒

/**
 * M3U8 代理接口
 * 用于外部播放器访问,会执行去广告逻辑并处理相对链接
 * GET /api/proxy-m3u8?url=<原始m3u8地址>&source=<播放源>&token=<鉴权token>
 */
export async function GET(request: NextRequest) {
  return handleProxyM3u8(request, { requirePlaybackToken: false });
}
