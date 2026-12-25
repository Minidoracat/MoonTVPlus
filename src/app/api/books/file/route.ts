import { NextRequest, NextResponse } from 'next/server';

import { bookProvider } from '@/lib/book-provider';
import { db } from '@/lib/db';
import { fetchBookSource, isImage, mimeOf, proxyHeaders } from '@/lib/server/book-fetch';

import { getAuthorizedBooksUsername } from '../_utils';

export const runtime = 'nodejs';

const BOOK_TYPES = ['application/epub+zip', 'application/pdf'];
const KEPT_HEADERS = ['Content-Length', 'Accept-Ranges', 'Content-Range', 'Content-Disposition'];

type FilePayload = {
  sourceId?: string;
  bookId?: string;
  href?: string;
  format?: 'epub' | 'pdf' | 'chapters' | null;
};

async function resolveFileHref(username: string, payload: FilePayload): Promise<{ sourceId: string; href: string }> {
  const sourceId = payload.sourceId?.trim();
  if (!sourceId) throw new Error('缺少 sourceId');
  if (payload.format === 'chapters') throw new Error('章节型书源不提供文件下载');

  if (payload.href?.trim()) {
    return { sourceId, href: payload.href.trim() };
  }

  const bookId = payload.bookId?.trim();
  if (!bookId) throw new Error('缺少 bookId 或 href');

  const shelfItem = await db.getBookShelf(username, sourceId, bookId);
  const readRecord = await db.getBookReadRecord(username, sourceId, bookId);
  const directHref = shelfItem?.acquisitionHref || readRecord?.acquisitionHref;
  if (directHref) {
    return { sourceId, href: directHref };
  }

  const detailHref = shelfItem?.detailHref || readRecord?.detailHref;
  if (!detailHref) throw new Error('找不到可下载文件');

  const preferred = await bookProvider.getPreferredAcquisition(sourceId, detailHref);
  if (preferred.format === 'chapters') throw new Error('章节型书源不提供文件下载');
  if (payload.format && preferred.format !== payload.format) {
    const detail = await bookProvider.getBookDetail(sourceId, detailHref);
    const matched = detail.acquisitionLinks.find((item) => (payload.format === 'pdf' ? item.type.toLowerCase().includes('pdf') : item.type.toLowerCase().includes('epub')));
    if (!matched?.href) throw new Error('找不到对应格式文件');
    return { sourceId, href: matched.href };
  }

  return { sourceId, href: preferred.href };
}

async function proxyFile(request: NextRequest, sourceId: string, href: string) {
  const source = await bookProvider.getSourceById(sourceId);
  const range = request.headers.get('range');

  const response = await fetchBookSource(source, href, { headers: range ? { Range: range } : {} });

  if (!response.ok) {
    return NextResponse.json({ error: `文件代理失败: ${response.status}` }, { status: response.status });
  }

  const normalizedHref = href.toLowerCase();
  const mime = mimeOf(response) || (normalizedHref.endsWith('.pdf') ? 'application/pdf' : normalizedHref.endsWith('.epub') ? 'application/epub+zip' : '');
  // 照抄對方說的類型，網頁就會在本站的權限下跑程式。圖片要放行：OPDS 書庫的封面也走這裡
  const headers = proxyHeaders(BOOK_TYPES.includes(mime) || isImage(mime) ? mime : 'application/octet-stream');
  headers['Cache-Control'] = 'private, max-age=300';
  for (const name of KEPT_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers[name] = value;
  }

  return new NextResponse(response.body, { status: response.status, headers });
}

export async function GET(request: NextRequest) {
  const username = await getAuthorizedBooksUsername(request);
  if (username instanceof NextResponse) return username;

  try {
    const { searchParams } = new URL(request.url);
    const resolved = await resolveFileHref(username, {
      sourceId: searchParams.get('sourceId') || undefined,
      bookId: searchParams.get('bookId') || undefined,
      href: searchParams.get('href') || undefined,
      format: (searchParams.get('format')?.trim() as 'epub' | 'pdf' | 'chapters' | null) || null,
    });
    return await proxyFile(request, resolved.sourceId, resolved.href);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const username = await getAuthorizedBooksUsername(request);
  if (username instanceof NextResponse) return username;

  try {
    const payload = await request.json() as FilePayload;
    const resolved = await resolveFileHref(username, payload);
    return await proxyFile(request, resolved.sourceId, resolved.href);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
