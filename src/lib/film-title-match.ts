import { chineseNumberToInt } from './season-parser';

/** 比片名用：全形半形、大小寫、空格和標點都不算，哪一國的字都留著。一個字都沒有時是空字串，不能拿來比 */
export const titleKey = (title = '') =>
  title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

/**
 * 寫明第幾季、第幾部分的，換成同一種寫法：第7季＝第七季、Part 2＝第2部分。
 * 片名後面只寫一個 2 的不算，可能是電影第二集。
 */
const seasonKey = (title = '') =>
  titleKey(
    title
      .normalize('NFKC')
      .replace(
        /第\s*([\d一二三四五六七八九十]{1,3})\s*(季|部分)/g,
        (_, no: string, unit: string) => `第${chineseNumberToInt(no)}${unit}`
      )
      .replace(/(^|[^a-z])part\.?\s*(\d{1,2})(?!\d)/gi, '$1第$2部分')
  );

/** 從搜到的挑出同一部：片名一樣的優先，一個都沒有才認季數寫法不同的（第一季常常不寫） */
export const sameTitles = <T extends { title: string }>(
  items: T[],
  title: string
): T[] => {
  const loose = (name: string) => seasonKey(name).replace('第1季', '');
  for (const key of [titleKey, loose]) {
    const wanted = key(title);
    const same = items.filter((item) => wanted && key(item.title) === wanted);
    if (same.length) return same;
  }
  return [];
};

/** 相鄰兩個字一組，季數不算（不然每個「第二季」都有點像）；只有一個字的就是那個字 */
const pairs = (key: string) => {
  const name = key.replace(/第\d+(?:季|部分)/g, '');
  return new Set(
    name.length > 1
      ? Array.from(name.slice(1), (char, at) => name[at] + char)
      : [name]
  );
};

interface Named {
  title: string;
  year?: string;
}

/**
 * 沒有一模一樣的片名時，搜到的這部有多像要找的那部。score 拿來排先後；
 * near 是像到可以問「是不是這部」。真的是不是同一部要讓人自己看，不能直接播：
 * 《魂环》和《夺命魂环车》是兩部，《侦探已经死了》和《侦探已死》是同一部。
 */
export const closeness = (found: Named, wanted: Named) => {
  const [one, other] = [found, wanted].map(({ title }) => seasonKey(title));
  const [left, right] = [pairs(one), pairs(other)];
  let shared = 0;
  left.forEach((pair) => {
    if (pair && right.has(pair)) shared += 1;
  });
  const like = (2 * shared) / (left.size + right.size);

  const [season, wantedSeason] = [one, other].map(
    (key) => key.match(/第(\d+)季/)?.[1]
  );
  const otherSeason = season && wantedSeason && season !== wantedSeason;
  // 哪一邊沒寫年份，就不拿年份加減分
  const year = found.year && wanted.year ? found.year === wanted.year : null;
  return {
    score: like + (year === null ? 0 : year ? 0.15 : -0.15),
    near: like >= 0.4 && !otherSeason && (year ?? !wanted.year),
  };
};
