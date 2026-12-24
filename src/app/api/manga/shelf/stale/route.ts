import { NextRequest, NextResponse } from 'next/server';

import { db } from '@/lib/db';
import { findStaleShelf } from '@/lib/manga-shelf';
import { suwayomiClient } from '@/lib/suwayomi.client';

import { getMangaViewer, hideAdultRecords, mangaErrorResponse } from '../../_utils';

export const runtime = 'nodejs';

/** 自己書架上已失效的書；只讀漫畫伺服器記下的時間，不會對來源網站發請求 */
export async function GET(request: NextRequest) {
  const viewer = await getMangaViewer(request);
  if (viewer instanceof NextResponse) return viewer;

  try {
    const shelf = await hideAdultRecords(
      await db.getAllMangaShelf(viewer.username),
      viewer.adult
    );
    return NextResponse.json({
      stale: findStaleShelf(
        shelf,
        await suwayomiClient.getChapterFetchTimes(
          Object.values(shelf).map((item) => item.mangaId)
        )
      ),
    });
  } catch (error) {
    return mangaErrorResponse(error);
  }
}
