/** 電子書各頁共用的整理：時間、大小、章名、檔案格式、書庫分類。只算資料，不碰畫面 */

import type {
  BookAcquisitionLink,
  BookListItem,
  BookNavLink,
  BookReadRecord,
  BookShelfItem,
  BookSource,
  BookSourceCapabilities,
} from '@/lib/book.types';

/** 瀏覽器看得到的書庫資料；完整設定（網址、帳密、抓取規則）只在伺服器 */
export type LibraryInfo = Pick<BookSource, 'id' | 'name' | 'type'> & {
  capabilities?: Pick<
    BookSourceCapabilities,
    'searchSupported' | 'catalogSupported' | 'lastError'
  >;
};

/** 書架和紀錄的鍵是「書庫+書」；書的編號自己可能也有加號，只切第一個。沒有加號時第二段是空的 */
export const splitKey = (key: string): [string, string] => {
  const [sourceId, ...rest] = key.split('+');
  return [sourceId, rest.join('+')];
};

export type RecordRow = BookReadRecord & { storageKey: string };

/** 閱讀紀錄排成新的在前。早期的紀錄少記了幾欄，用鍵和書架補回來 */
export const recordRows = (
  records: Record<string, BookReadRecord>,
  shelf: Record<string, BookShelfItem> | null
): RecordRow[] =>
  Object.entries(records)
    .map(([storageKey, record]) => {
      const [sourceId, bookId] = splitKey(storageKey);
      const saved = shelf?.[storageKey];
      return {
        ...record,
        storageKey,
        sourceId: record.sourceId || sourceId,
        bookId: record.bookId || bookId,
        sourceName: record.sourceName || saved?.sourceName || '',
        detailHref: record.detailHref || saved?.detailHref,
        acquisitionHref: record.acquisitionHref || saved?.acquisitionHref,
        cover: record.cover || saved?.cover,
        author: record.author || saved?.author,
        format: record.format || saved?.format || 'epub',
      };
    })
    .sort((a, b) => b.saveTime - a.saveTime);

const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** 0 今天、1 昨天。跨過日光節約時間那天不是剛好 24 小時，所以四捨五入 */
export const daysAgo = (time: number, now = Date.now()) =>
  Math.max(0, Math.round((midnight(now) - midnight(time)) / 86400000));

/** 今天早上、昨天晚上、星期五、7 月 20 日 */
export const whenText = (time: number, now = Date.now()) => {
  const date = new Date(time);
  const days = daysAgo(time, now);
  if (days < 2) {
    const hour = date.getHours();
    let part = '晚上';
    if (hour < 5) part = '凌晨';
    else if (hour < 11) part = '早上';
    else if (hour < 13) part = '中午';
    else if (hour < 18) part = '下午';
    return `${days ? '昨天' : '今天'}${part}`;
  }
  if (days < 7) return `星期${'日一二三四五六'[date.getDay()]}`;
  const day = `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  return date.getFullYear() === new Date(now).getFullYear()
    ? day
    : `${date.getFullYear()} 年 ${day}`;
};

export const sizeText = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export const percentOf = (record: Pick<BookReadRecord, 'progressPercent'>) =>
  Math.max(0, Math.min(100, Math.round(record.progressPercent || 0)));

/** 有些 EPUB 沒有章名，存下來的是檔名，那不是給人看的 */
const looksLikeFile = (text: string) =>
  /\.(xhtml|html|htm|xml)(#.*)?$/i.test(text) || /^nav\b/i.test(text);

/** 讀到哪一章；沒有章名就是空字串 */
export const chapterOf = (record: BookReadRecord) =>
  [record.chapterTitle, record.locator?.chapterTitle]
    .map((title) => (title || '').trim())
    .find((title) => title && !looksLikeFile(title)) || '';

/** 章名裡的「第五章」；沒寫就是空字串 */
export const chapterMark = (title: string) =>
  title.match(
    /第\s*[\d〇零一二三四五六七八九十百千两兩]+\s*[章回节節话話卷集]/
  )?.[0] || '';

/** 這個檔案在站上怎麼讀；打不開的是 undefined */
export const linkKind = ({
  type,
  rel,
}: BookAcquisitionLink): BookReadRecord['format'] | undefined => {
  const mime = type.toLowerCase();
  if (mime.includes('pdf')) return 'pdf';
  if (mime.includes('legado-chapters') || rel === 'legado:chapters')
    return 'chapters';
  return mime.includes('epub') ? 'epub' : undefined;
};

const FORMATS: [RegExp, string][] = [
  [/epub/, 'EPUB'],
  [/pdf/, 'PDF'],
  [/mobi8|azw|amazon/, 'AZW3'],
  [/mobi/, 'MOBI'],
  [/cbz|comicbook\+zip/, 'CBZ'],
  [/cbr|comicbook[-+]rar/, 'CBR'],
  [/fictionbook|fb2/, 'FB2'],
  [/text\/plain/, 'TXT'],
];

/** EPUB、PDF、MOBI；認不出來時看網址的副檔名 */
export const formatName = ({ type, href }: BookAcquisitionLink) => {
  const mime = type.toLowerCase();
  const known = FORMATS.find(([pattern]) => pattern.test(mime));
  if (known) return known[1];
  const extension = href.split(/[?#]/)[0].match(/\.([a-z\d]{2,5})$/i)?.[1];
  return extension ? extension.toUpperCase() : '其他格式';
};

/** 書庫換頁時常把同一本再給一次 */
export const mergeBooks = (shown: BookListItem[], next: BookListItem[]) => {
  const key = (item: BookListItem) =>
    [
      item.sourceId,
      item.id,
      item.detailHref || item.acquisitionLinks[0]?.href || '',
    ].join('::');
  const seen = new Set(shown.map(key));
  return shown.concat(
    next.filter((item) => !seen.has(key(item)) && seen.add(key(item)))
  );
};

/** 書庫的一個分類。children 只有連載書庫一開始就給，其他要打開那一類才知道 */
export interface Category {
  title: string;
  href: string;
  children?: Category[];
}

/** 不是分類，只是同一份清單的前後頁或回首頁 */
const NOT_CATEGORY = ['next', 'previous', 'prev', 'start', 'self', 'up'];

/**
 * 書庫回傳的連結整理成分類。known 是已經列在上面幾層的網址：很多書庫每一頁都會把
 * 上層分類再附一次，不排掉就會變成自己的下一層。
 */
export const toCategories = (links: BookNavLink[], known: string[] = []) => {
  const seen = new Set(known);
  const list: Category[] = [];
  let group: Category[] | undefined;
  links.forEach((link) => {
    const title = (link.title || '').trim();
    const rel = (link.rel || '').toLowerCase();
    if (!title || title === '目录') return;
    if (rel === 'legado:group') {
      group = [];
      list.push({ title, href: '', children: group });
      return;
    }
    if (!link.href || NOT_CATEGORY.includes(rel) || seen.has(link.href)) return;
    seen.add(link.href);
    (group ?? list).push({ title, href: link.href });
  });
  // 群組只是一個標題，自己沒有頁面：按下去就是它的第一個分類
  return list
    .filter((item) => !item.children || item.children.length > 0)
    .map((item) =>
      item.children ? { ...item, href: item.children[0].href } : item
    );
};

/** 網址裡的每一層對回分類樹：補上在哪個群組、群組裡有哪些、叫什麼名字 */
export const locate = (tree: Category[], path: Category[]) => {
  if (!path.length) return path;
  const [{ href }, ...rest] = path;
  if (rest.length) {
    const group = tree.find((item) => item.children && item.href === href);
    return group ? [group, ...rest] : path;
  }
  for (const item of tree) {
    const child = item.children?.find((entry) => entry.href === href);
    if (child) return [item, child];
    if (item.href === href) return [item];
  }
  return path;
};

/** 目錄的網址帶著從最上層走到這裡的每一層，重新整理或分享後一樣回得去 */
export const catalogPath = (sourceId: string, path: Category[] = []) => {
  const params = new URLSearchParams({ sourceId });
  if (path.length) {
    params.set(
      'path',
      JSON.stringify(path.map(({ title, href }) => [title, href]))
    );
  }
  return `/books/catalog?${params}`;
};

export const readPath = (params: Pick<URLSearchParams, 'get'>): Category[] => {
  try {
    const path: unknown = JSON.parse(params.get('path') || '');
    if (
      Array.isArray(path) &&
      path.every(
        (level) =>
          Array.isArray(level) &&
          typeof level[0] === 'string' &&
          typeof level[1] === 'string'
      )
    )
      return path.map(([title, href]) => ({ title, href }));
  } catch {
    // 沒有 path 或被改壞了，看下面的舊網址
  }
  // 以前存下來的網址只有 href
  const href = params.get('href');
  return href ? [{ title: '', href }] : [];
};
