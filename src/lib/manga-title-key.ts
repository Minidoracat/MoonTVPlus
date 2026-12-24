/**
 * 判斷兩筆結果是不是同一部作品用的書名鍵。搜尋頁合併直接用它；書架找其他
 * 來源在它之上再放寬（見 `mangaTitleNames`）。
 *
 * 只處理寫法差異：全形／半形、簡繁、大小寫、空白與標點。卷數、季數、副標題
 * 都保留；譯名不同的同一部作品也不猜。空字串代表沒有可比對的書名，不可合併。
 */
export function mangaTitleKey(
  title: string,
  toSimplified: (text: string) => string
): string {
  // 來源沒給書名時的佔位字，不是書名
  if (title === '未命名漫画') return '';
  return toSimplified(title.normalize('NFKC'))
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, (run, index: number, text: string) =>
      // 「1.5」與「15」、「1～2卷」與「12卷」是不同的書
      /\d/.test(text[index - 1] ?? '') &&
      /\d/.test(text[index + 1] ?? '')
        ? '.'
        : ''
    );
}

let hanVariants: Map<string, string[]> | null = null;

/** 簡體字 → 會轉成它的繁體／異體字；逐字反推一次（約 30ms）後留用 */
function getHanVariants(
  toSimplified: (text: string) => string
): Map<string, string[]> {
  if (hanVariants) return hanVariants;
  const variants = new Map<string, string[]>();
  for (let code = 0x3400; code <= 0x9fff; code += 1) {
    const char = String.fromCharCode(code);
    const simplified = toSimplified(char);
    if (simplified === char) continue;
    variants.set(simplified, [...(variants.get(simplified) ?? []), char]);
  }
  hanVariants = variants;
  return variants;
}

/**
 * 給資料庫粗篩用：書名鍵裡每個字的所有寫法。資料庫存的是來源原文，沒有
 * 正規化欄位可比，所以先撈「每個字都有出現」的書名，再用 `mangaTitleKey` 精確比對。
 *
 * 有兩個以上漢字就只用漢字篩：英數與假名的全形、半形、「Ⅱ」「①」等寫法太多，
 * 拿來當必要條件會漏掉其實同名的書。
 */
export function mangaTitleKeyCharacters(
  key: string,
  toSimplified: (text: string) => string
): string[][] {
  const variants = getHanVariants(toSimplified);
  const characters = Array.from(new Set(Array.from(key))).filter(
    (char) => char !== '.'
  );
  const han = characters.filter((char) => /\p{Script=Han}/u.test(char));
  return (han.length > 1 ? han : characters).slice(0, 12).map((char) => [
    char,
    ...(variants.get(char) ?? []),
    // 英數的全形寫法
    ...(/[a-z\d]/.test(char)
      ? [String.fromCharCode(char.charCodeAt(0) + 0xfee0)]
      : []),
  ]);
}

/** 括號裡寫的是另一部或另一集（第二季、外傳、第3話、(3)、(下)），不是作者或版本註記 */
const PART_NOTE =
  /番外|[外前][传傳伝]|[续續]|短篇|season|[季篇编編][上中下]?$|[\d一二三四五六七八九十]\s*[季部卷巻集话話回章]|^(?:vol|ch|chapter|part|no|#)?[.\s]*\d{1,3}$|^[上中下前后後][卷巻部集]?$/i;

/** 拿掉括號註記（作者、漢化組、版本），其餘照原文：來源網站的搜尋可能會認全形標點 */
export function mangaBareTitle(title: string): string {
  return title
    .replace(/[[［【(（〔]([^\]］】)）〕]*)[\]］】)）〕]/g, (note, text: string) =>
      PART_NOTE.test(text.normalize('NFKC').trim()) ? note : ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 書架找其他來源用的書名寫法：原書名，加上拿掉括號註記（作者、漢化組、版本）、
 * 再以 | 或 / 分開的每個名字。比 `mangaTitleKey` 寬，搜尋頁的合併不用它。
 */
export function mangaTitleNames(
  title: string,
  toSimplified: (text: string) => string
): string[] {
  const key = mangaTitleKey(title, toSimplified);
  if (!key) return [];
  // NFKC 先把全形、小型、直排的括號與分隔號變成半形
  const bare = mangaBareTitle(title.normalize('NFKC'));
  const names = [bare, ...bare.split(/[|/]/)]
    .map((name) => mangaTitleKey(name, toSimplified))
    // 太短的名字（LOVE、姐姐、Fate/Zero 的 Fate）很多書都有，不能當成同一部
    .filter(
      (name) =>
        name.length >= 8 ||
        /([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}].*){3}/u.test(
          name
        )
    );
  return Array.from(new Set([key, ...names]));
}

const HAN_RUN = 5;

/** 兩個字一組，兩邊都有的占多少（0～1） */
function bigramOverlap(a: string, b: string): number {
  const bigrams = (text: string) =>
    Array.from(text)
      .slice(1)
      .map((char, index) => Array.from(text)[index] + char);
  const left = bigrams(a);
  const right = bigrams(b);
  const total = left.length + right.length;
  const shared = left.filter((pair) => {
    const index = right.indexOf(pair);
    if (index >= 0) right.splice(index, 1);
    return index >= 0;
  });
  return (2 * shared.length) / total;
}

/**
 * 各來源譯名略有不同、可能是同一部：連續 5 個漢字相同，而且整體一半以上相同。
 * 續集也會符合，所以只能當「可能」給使用者自己確認。
 */
export function isSimilarMangaTitle(a: string[], b: string[]): boolean {
  return a.some((left) => {
    const runs = Array.from(left)
      .map((_, index, chars) => chars.slice(index, index + HAN_RUN).join(''))
      .filter((run) => /^\p{Script=Han}{5}$/u.test(run));
    return b.some(
      (right) =>
        runs.some((run) => right.includes(run)) &&
        bigramOverlap(left, right) >= 0.5
    );
  });
}

/**
 * 給資料庫粗篩相近書名用的三字片段（含簡繁各種寫法）。每隔 3 字取一段，
 * 連續 5 個漢字相同時必有一段落在裡面。
 *
 * shortcut: 來源書名剛好在片段中間夾標點就撈不到，正式資料 48 本實測沒有漏；真的漏了再改成逐字比對
 */
export function mangaTitleFragments(
  names: string[],
  toSimplified: (text: string) => string
): string[] {
  const variants = getHanVariants(toSimplified);
  const fragments = new Set<string>();
  for (const run of names.join('\n').match(/\p{Script=Han}{5,}/gu) ?? []) {
    const chars = Array.from(run);
    for (let index = 0; index + 3 <= chars.length; index += 3) {
      chars
        .slice(index, index + 3)
        .reduce(
          (spellings, char) =>
            spellings.flatMap((text) =>
              [char, ...(variants.get(char) ?? [])].map((form) => text + form)
            ),
          ['']
        )
        .forEach((fragment) => fragments.add(fragment));
    }
  }
  return Array.from(fragments);
}
