import { NextRequest, NextResponse } from 'next/server';

import { db, mangaSearchedStoreKey } from '@/lib/db';
import { findStaleShelf } from '@/lib/manga-shelf';
import { suwayomiClient } from '@/lib/suwayomi.client';

import { getMangaViewer, hideAdultRecords, mangaErrorResponse } from '../../_utils';

export const runtime = 'nodejs';

const SEARCH_AGAIN_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** 7 天內去各來源找過的書：`成人檢視:來源+作品` → 時間。安全模式開著時只查得到一部分來源，所以分開記 */
async function readSearched(username: string): Promise<Record<string, number>> {
  const saved: Record<string, number> = JSON.parse(
    (await db.getGlobalValue(mangaSearchedStoreKey(username))) ?? '{}'
  );
  return Object.fromEntries(
    Object.entries(saved).filter(
      ([, at]) => Date.now() - at < SEARCH_AGAIN_AFTER_MS
    )
  );
}

/** 自己書架上已失效的書，和其中找過其他來源的；只讀記下的時間，不會對來源網站發請求 */
export async function GET(request: NextRequest) {
  const viewer = await getMangaViewer(request);
  if (viewer instanceof NextResponse) return viewer;

  try {
    const shelf = await hideAdultRecords(
      await db.getAllMangaShelf(viewer.username),
      viewer.adult
    );
    const stale = findStaleShelf(
      shelf,
      await suwayomiClient.getChapterFetchTimes(
        Object.values(shelf).map((item) => item.mangaId)
      )
    );
    // 讀不到紀錄就當沒找過，不能連失效標示一起弄丟
    const searched = await readSearched(viewer.username).catch((error) => {
      console.warn('[MangaShelf] Failed to read searched records:', error);
      return {};
    });
    return NextResponse.json({
      stale,
      searched: Object.keys(stale).filter(
        (key) => `${viewer.adult}:${key}` in searched
      ),
    });
  } catch (error) {
    return mangaErrorResponse(error);
  }
}

/** 記下這本去各來源找過了 */
export async function POST(request: NextRequest) {
  const viewer = await getMangaViewer(request);
  if (viewer instanceof NextResponse) return viewer;

  try {
    const { key, adult } = await request.json();
    if (typeof key !== 'string') {
      return NextResponse.json({ error: 'Missing key' }, { status: 400 });
    }
    // 搜尋途中在別的裝置切換了安全模式：查過的不是現在這個範圍，不能記
    if (adult !== viewer.adult) {
      return NextResponse.json({ error: '安全模式已切换' }, { status: 409 });
    }

    const [sourceId, mangaId] = key.split('+');
    const itemKey = `${sourceId}+${mangaId}`;
    const item = await db.getMangaShelf(viewer.username, sourceId, mangaId);
    const visible = await hideAdultRecords(
      item ? { [itemKey]: item } : {},
      viewer.adult
    );
    if (!(itemKey in visible)) {
      return NextResponse.json({ error: '书架上没有这本' }, { status: 404 });
    }

    // 讀失敗就整個失敗，不能拿空的蓋掉原本的紀錄
    const searched = await readSearched(viewer.username);
    await db.setGlobalValue(
      mangaSearchedStoreKey(viewer.username),
      JSON.stringify({ ...searched, [`${adult}:${itemKey}`]: Date.now() })
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    return mangaErrorResponse(error);
  }
}
