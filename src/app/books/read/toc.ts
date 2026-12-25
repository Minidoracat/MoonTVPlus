export interface TocItem {
  id?: string;
  label: string;
  href: string;
  subitems?: TocItem[];
}

export function normalizeHrefForMatch(href?: string) {
  if (!href) return '';
  const clean = (value: string) =>
    value
      .split('#')[0]
      .split('?')[0]
      .replace(/^\.\//, '')
      .replace(/^\//, '')
      .trim();
  try {
    return clean(decodeURIComponent(href).replace(/\\/g, '/').trim());
  } catch {
    return clean(href);
  }
}

export function isSameTocTarget(currentHref?: string, tocHref?: string) {
  const current = normalizeHrefForMatch(currentHref);
  const target = normalizeHrefForMatch(tocHref);
  if (!current || !target) return false;
  // 要整段路徑相同才算，不然 11.xhtml 會被當成 1.xhtml
  return (
    current === target ||
    current.endsWith(`/${target}`) ||
    target.endsWith(`/${current}`)
  );
}

export function flattenToc(items: TocItem[]): TocItem[] {
  return items.flatMap((item) => [item, ...flattenToc(item.subitems || [])]);
}

/** 真的是一章的那些，不含「第一部」這種只用來分組的 */
export const tocChapters = (items: TocItem[]) =>
  flattenToc(items).filter((item) => !item.subitems?.length);

/** 上一章、下一章會停的地方：一個檔案一筆，卷名和第一章同一檔時留第一章 */
export function chapterStops(items: TocItem[]): TocItem[] {
  const byFile = new Map<string, TocItem>();
  for (const item of flattenToc(items)) {
    const file = normalizeHrefForMatch(item.href);
    const known = byFile.get(file);
    if (file && (!known || known.subitems?.length)) byFile.set(file, item);
  }
  return Array.from(byFile.values());
}

/** 這個檔案屬於哪一章；長章常拆成好幾檔而目錄只列第一檔，後面的算前一章 */
export function stopAt(
  stops: TocItem[],
  files: { href: string }[],
  href?: string
): TocItem | undefined {
  for (let i = files.findIndex((file) => file.href === href); i >= 0; i--) {
    const found = stops.find((item) =>
      isSameTocTarget(files[i].href, item.href)
    );
    if (found) return found;
  }
  return undefined;
}
