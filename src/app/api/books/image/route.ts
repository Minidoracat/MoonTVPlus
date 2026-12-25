import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { legadoClient } from '@/lib/legado.client';
import { fetchBookSource, isImage, mimeOf, proxyHeaders } from '@/lib/server/book-fetch';
import { validateProxyUrlServerSide } from '@/lib/server/ssrf';

import { getAuthorizedBooksUsername } from '../_utils';

export const runtime = 'nodejs';

const imageCache = new Map<string, { expiresAt: number; contentType: string; data: Uint8Array }>();

function asObjectHeader(value?: string | Record<string, string>): Record<string, string> {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return value.split('\n').reduce<Record<string, string>>((headers, line) => {
      const index = line.indexOf(':');
      if (index > 0) headers[line.slice(0, index).trim()] = line.slice(index + 1).trim();
      return headers;
    }, {});
  }
}

export async function GET(request: NextRequest) {
  const username = await getAuthorizedBooksUsername(request);
  if (username instanceof NextResponse) return username;

  try {
    const { searchParams } = new URL(request.url);
    const sourceId = searchParams.get('sourceId') || '';
    const url = searchParams.get('url') || '';
    if (!sourceId || !url) return NextResponse.json({ error: '缺少 sourceId 或 url' }, { status: 400 });
    if (!(await validateProxyUrlServerSide(url))) return NextResponse.json({ error: '图片地址未通过安全校验' }, { status: 400 });
    const source = await legadoClient.getSourceById(sourceId);
    let imageOptions: any = {};
    try {
      const rawOptions = searchParams.get('options') || '';
      imageOptions = rawOptions ? JSON.parse(rawOptions) : {};
    } catch {
      imageOptions = {};
    }
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
      Referer: source.legado?.bookSourceUrl || source.url,
      ...asObjectHeader(source.legado?.header),
    };
    const cacheKey = crypto.createHash('sha1').update(`${sourceId}|${url}|${JSON.stringify(imageOptions)}`).digest('hex');
    const cached = imageCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && !request.headers.get('range')) {
      return new NextResponse(cached.data, { headers: { ...proxyHeaders(cached.contentType), 'Cache-Control': 'public, max-age=86400' } });
    }
    const range = request.headers.get('range');
    if (range) headers.Range = range;
    const res = await fetchBookSource(source, url, {
      method: imageOptions.method || 'GET',
      headers,
      urlHeaders: imageOptions.headers && typeof imageOptions.headers === 'object' ? imageOptions.headers : {},
      body: imageOptions.body,
    });
    if (!res.ok) return NextResponse.json({ error: `图片请求失败: ${res.status}` }, { status: res.status });
    const contentType = mimeOf(res) || 'image/jpeg';
    // 有些圖床把圖片標成 octet-stream；這種類型直接打開只會下載，不會跑程式
    if (!isImage(contentType) && contentType !== 'application/octet-stream') {
      await res.body?.cancel().catch(() => undefined);
      return NextResponse.json({ error: '对方传来的不是图片' }, { status: 415 });
    }
    const data = new Uint8Array(await res.arrayBuffer());
    if (!range) imageCache.set(cacheKey, { data, contentType, expiresAt: Date.now() + 86400_000 });
    return new NextResponse(data, {
      status: res.status,
      headers: {
        ...proxyHeaders(contentType),
        'Cache-Control': 'public, max-age=86400',
        ...(res.headers.get('content-range') ? { 'Content-Range': res.headers.get('content-range') as string } : {}),
        ...(res.headers.get('accept-ranges') ? { 'Accept-Ranges': res.headers.get('accept-ranges') as string } : {}),
      },
    });
  } catch {
    // 標頭設錯時原訊息會帶著標頭的內容
    return NextResponse.json({ error: '图片代理失败' }, { status: 500 });
  }
}
