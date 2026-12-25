import { NextRequest, NextResponse } from 'next/server';

import { bookProvider } from '@/lib/book-provider';

import type { LibraryInfo } from '@/components/books/books';

import { getAuthorizedBooksUsername } from '../_utils';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const username = await getAuthorizedBooksUsername(request);
  if (username instanceof NextResponse) return username;

  try {
    // 帳密、網址和抓取規則只留在伺服器，用挑的不用刪的，日後多了設定也不會跟著送出去
    const sources = (await bookProvider.getSources()).map(
      ({ id, name, type, capabilities }): LibraryInfo => ({
        id,
        name,
        type,
        capabilities: capabilities && {
          searchSupported: capabilities.searchSupported,
          catalogSupported: capabilities.catalogSupported,
          lastError: capabilities.lastError,
        },
      })
    );
    return NextResponse.json({ sources });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
