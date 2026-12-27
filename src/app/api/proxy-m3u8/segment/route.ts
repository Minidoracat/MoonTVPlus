/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { limitDevice } from '@/lib/server/device-limit';
import { verifyPlaybackToken } from '@/lib/server/playback-token';
import { validateProxyUrlServerSide } from '@/lib/server/ssrf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REDIRECTS = 5;

const FORWARDED_HEADERS = [
  'content-type',
  'content-range',
  'accept-ranges',
  'last-modified',
  'etag',
];

/**
 * AirPlay 免 Cookie 全量代理的分片 / 密钥 / EXT-X-MAP 流式转发
 * GET /api/proxy-m3u8/segment?url=<原始地址>&source=<播放源>&pt=<签名令牌>
 */
export async function GET(request: NextRequest) {
  return limitDevice(request, () => proxySegment(request));
}

async function proxySegment(request: NextRequest): Promise<Response> {
  const { searchParams } = request.nextUrl;

  if (!verifyPlaybackToken(searchParams.get('pt'))) {
    return NextResponse.json({ error: '无效或已过期的播放令牌' }, { status: 401 });
  }

  const url = searchParams.get('url');
  if (!url) {
    return NextResponse.json({ error: '缺少必要参数: url' }, { status: 400 });
  }

  if (!(await validateProxyUrlServerSide(url))) {
    return NextResponse.json(
      { error: 'Proxy request to local or invalid network is forbidden' },
      { status: 403 }
    );
  }

  const target = new URL(url);
  const upstreamHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: '*/*',
    // 禁止压缩：fetch 会自动解压，透传的 Content-Length 将与实际字节数不符
    'Accept-Encoding': 'identity',
    Referer: `${target.protocol}//${target.host}/`,
  };
  const range = request.headers.get('range');
  if (range) upstreamHeaders.Range = range;

  // 接收端断开时立即中止上游请求，避免继续拉取分片
  const controller = new AbortController();
  request.signal.addEventListener('abort', () => controller.abort(), { once: true });

  let upstream: Response;
  try {
    // 手动跟随重定向：每一跳都重新做 SSRF 校验，防止经公网地址跳转到内网
    let currentUrl = url;
    for (let hop = 0; ; hop++) {
      upstream = await fetch(currentUrl, {
        headers: upstreamHeaders,
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'manual',
      });
      const location =
        upstream.status >= 300 && upstream.status < 400
          ? upstream.headers.get('location')
          : null;
      if (!location) break;

      await upstream.body?.cancel().catch(() => undefined);
      currentUrl = new URL(location, currentUrl).href;
      if (hop >= MAX_REDIRECTS || !(await validateProxyUrlServerSide(currentUrl))) {
        return NextResponse.json(
          { error: 'Proxy redirect rejected' },
          { status: 502 }
        );
      }
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    console.error('[Proxy-M3U8 Segment] 上游请求失败:', (error as Error).message);
    return NextResponse.json({ error: '获取分片失败' }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel().catch(() => undefined);
    return NextResponse.json(
      { error: '获取分片失败', status: upstream.status },
      { status: 502 }
    );
  }

  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('content-type')) headers.set('Content-Type', 'video/mp2t');
  const contentEncoding = upstream.headers.get('content-encoding');
  const contentLength = upstream.headers.get('content-length');
  if (contentLength && (!contentEncoding || contentEncoding === 'identity')) {
    headers.set('Content-Length', contentLength);
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}
