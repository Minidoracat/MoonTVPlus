/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { NextResponse } from "next/server";

import { getConfig } from "@/lib/config";
import { buildProxyStreamHeaders } from '@/lib/server/proxy-headers';
import { fetchVodUpstream } from '@/lib/server/vod-proxy-fetch';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');
  const source = searchParams.get('source');

  if (!url) {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 });
  }

  if (!source) {
    return NextResponse.json({ error: 'Missing source' }, { status: 400 });
  }

  // 沒開代理模式的來源也給：瀏覽器直接連不上時，播放頁會改走這裡
  const config = await getConfig();
  const videoSource = config.SourceConfig?.find((s: any) => s.key === source);

  if (!videoSource) {
    return NextResponse.json({ error: 'Source not found' }, { status: 404 });
  }

  try {
    const decodedUrl = decodeURIComponent(url);
    const upstream = await fetchVodUpstream(decodedUrl);
    if (!upstream.ok) {
      if (upstream.reason === 'forbidden') {
        return NextResponse.json(
          { error: 'Proxy request to local or invalid network is forbidden' },
          { status: 403 }
        );
      }
      return NextResponse.json({ error: 'Failed to fetch key' }, { status: 500 });
    }
    const response = upstream.response;

    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to fetch key' }, { status: 500 });
    }

    const headers = buildProxyStreamHeaders(
      response.headers.get('Content-Type') || 'application/octet-stream'
    );

    return new Response(response.body, { headers });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch key' }, { status: 500 });
  }
}
