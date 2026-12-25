import { isMangaVolumeChapter } from '@/lib/manga-reader';

/** 「第72話」「第 1-3 话」「72.5回」；一話合併好幾話時取最後那一話 */
const MARKED =
  /(\d+(?:\.\d+)?)(?:\s*[-~～–]\s*(\d+(?:\.\d+)?))?\s*[話话回章]|\bch(?:apter)?\.?\s*(\d+(?:\.\d+)?)/i;
/** 整個章名就是數字：「72」「#072」「第 72」 */
const BARE = /^\s*[#＃第]?\s*(\d+(?:\.\d+)?)\s*$/;
/** 分季的每一季都從第 1 話重新算，不能拿來比 */
const SEASON = /第\s*[\d一二三四五六七八九十]+\s*[季部]|\bs(?:eason)?\s*\d/i;

/**
 * 從章名推算是第幾話；推不出來回 null，呼叫端就不畫進度。
 * 只認有寫「話／回／章／Ch.」或整個是數字的章名：「混沌灵王 2」的 2 不是話數。
 */
export function mangaChapterNumber(name: string | undefined): number | null {
  if (!name || isMangaVolumeChapter(name) || SEASON.test(name)) return null;
  const [, from, to, chapter] = MARKED.exec(name) ?? [];
  const text = to ?? from ?? chapter ?? BARE.exec(name)?.[1];
  return text === undefined ? null : Number(text);
}

/** 讀到的話占最新話的比例（0 到 1）；任一邊推不出話數，或讀得比最新還後面，回 null */
export function mangaReadRatio(
  read: string | undefined,
  latest: string | undefined
): number | null {
  const at = mangaChapterNumber(read);
  const total = mangaChapterNumber(latest);
  if (at === null || !total || at > total) return null;
  return at / total;
}
