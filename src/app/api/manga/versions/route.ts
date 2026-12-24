import { NextRequest, NextResponse } from 'next/server';

import { MAX_KEYWORD_LENGTH } from '@/lib/manga-search-params';
import { suwayomiClient } from '@/lib/suwayomi.client';

import { getMangaViewer, mangaErrorResponse } from '../_utils';

export const runtime = 'nodejs';

/** 同名（沒有才列相近）的作品在其他來源的版本；只查已知作品，不會對來源網站發請求 */
export async function GET(request: NextRequest) {
  const viewer = await getMangaViewer(request);
  if (viewer instanceof NextResponse) return viewer;

  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title')?.trim();
  if (!title || title.length > MAX_KEYWORD_LENGTH) {
    return NextResponse.json({ error: 'title 参数无效' }, { status: 400 });
  }

  try {
    return NextResponse.json(
      await suwayomiClient.findSameTitleManga(
        title,
        viewer.adult,
        searchParams.get('exclude') ?? undefined
      )
    );
  } catch (error) {
    return mangaErrorResponse(error);
  }
}
