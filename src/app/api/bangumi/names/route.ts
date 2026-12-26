import { NextRequest, NextResponse } from 'next/server';

import { findBangumiNames, NamedFilm } from '@/lib/bangumi-names.server';

const MAX_FILMS = 40;
const MAX_TITLE = 200;

const isFilm = (film: NamedFilm | null) =>
  typeof film?.title === 'string' &&
  film.title.trim() !== '' &&
  film.title.length <= MAX_TITLE &&
  (film.year === undefined || Number.isInteger(film.year));

/** 時刻表的日文片名查中文名，照送來的順序回 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const films: NamedFilm[] | undefined = body?.films;
  if (
    !Array.isArray(films) ||
    films.length > MAX_FILMS ||
    !films.every(isFilm)
  ) {
    return NextResponse.json({ error: '片名格式錯誤' }, { status: 400 });
  }
  return NextResponse.json({ names: await findBangumiNames(films) });
}
