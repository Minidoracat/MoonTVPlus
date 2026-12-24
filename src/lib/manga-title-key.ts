/**
 * 判斷兩筆結果是不是同一部作品用的書名鍵。瀏覽器（搜尋頁合併）與伺服器
 * （書架找其他來源）必須共用同一份，否則兩頁會對「同名」有不同答案。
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
