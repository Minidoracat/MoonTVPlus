import { NextRequest, NextResponse } from 'next/server';

import { MAX_KEYWORD_LENGTH } from '@/lib/manga-search-params';
import { suwayomiClient } from '@/lib/suwayomi.client';

import { getMangaViewer, mangaErrorResponse } from '../_utils';

export const runtime = 'nodejs';

/** 同名作品在各來源的版本；只查已知作品，不會對來源網站發請求 */
export async function GET(request: NextRequest) {
  const viewer = await getMangaViewer(request);
  if (viewer instanceof NextResponse) return viewer;

  const title = new URL(request.url).searchParams.get('title')?.trim();
  if (!title || title.length > MAX_KEYWORD_LENGTH) {
    return NextResponse.json({ error: 'title 参数无效' }, { status: 400 });
  }

  try {
    return NextResponse.json({
      versions: await suwayomiClient.findSameTitleManga(title, viewer.adult),
    });
  } catch (error) {
    return mangaErrorResponse(error);
  }
}
