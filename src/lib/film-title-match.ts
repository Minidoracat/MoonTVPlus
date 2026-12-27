import { splitDub } from './dub';
import { chineseNumberToInt } from './season-parser';

interface Named {
  title: string;
  year?: string;
}

interface Found extends Named {
  episodes?: number;
}

/** 比片名用：全形半形、大小寫、空格和標點都不算，哪一國的字都留著。一個字都沒有時是空字串，不能拿來比 */
export const titleKey = (title = '') =>
  title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

/**
 * 寫明第幾季、第幾部分的，換成同一種寫法：第七季＝第7季、Part 2＝第2部分。
 * 片名後面只寫一個 2 的不算，可能是電影第二集。
 */
export const sameSeasonStyle = (title = '') =>
  title
    .normalize('NFKC')
    .replace(
      /第\s*([\d一二三四五六七八九十]{1,3})\s*(季|部分)/g,
      (_, no: string, unit: string) => `第${chineseNumberToInt(no)}${unit}`
    )
    .replace(/(^|[^a-z])part\.?\s*(\d{1,2})(?!\d)/gi, '$1第$2部分');

/** 比片名用：第幾季的寫法不同也算一樣 */
export const seasonKey = (title = '') => titleKey(sameSeasonStyle(title));

/** 拿掉假名、諺文、泰文這些，只留中文和英數；沒有中文的整個留著 */
const chineseOf = (key: string) => {
  const rest = key.replace(/[^\w\u4e00-\u9fa5]/g, '');
  return /[\u4e00-\u9fa5]/.test(rest) ? rest : key;
};

/**
 * 來源會在中文名後面加原文：「对比的我和你 コントラスト」就是「对比的我和你」。
 * 兩邊都有原文時要整個一樣，不然《名探偵プリキュア》和《名探偵コナン》會變成同一部。
 */
const isSame = (one: string, other: string) =>
  one === other || chineseOf(one) === other || one === chineseOf(other);

const isSameYear = (one: Named, other: Named) =>
  /^\d{4}$/.test(one.year ?? '') && one.year === other.year;

/**
 * 從搜到的挑出同一部：片名一樣的優先；沒有才認季數寫法不同的；再沒有才認「第一季」有寫沒寫的。
 * 最後這種要兩邊都寫明同一年：《小小世界》和《小小世界 第一季》真的是兩部。
 */
export const sameTitles = <T extends Named>(items: T[], wanted: Named): T[] => {
  const rounds: [(title: string) => string, T[]][] = [
    [titleKey, items],
    [seasonKey, items],
    [
      (title) => seasonKey(title).replace(/第1季$/, ''),
      items.filter((item) => isSameYear(item, wanted)),
    ],
  ];
  for (const [keyOf, from] of rounds) {
    const key = keyOf(wanted.title);
    const same = from.filter((item) => key && isSame(keyOf(item.title), key));
    if (same.length) return same;
  }
  return [];
};

/**
 * 同一部的配音版：片名只差最後的「国语」「(普通话版)」，兩邊都寫明同一年。
 * 正在看「普通话版」時，別家的「国语」也要找得到
 */
export const otherDubs = <T extends Named>(items: T[], wanted: Named): T[] => {
  const mine = splitDub(wanted.title);
  const key = seasonKey(mine.title);
  return items.filter((item) => {
    const { title, dub } = splitDub(item.title);
    return (
      (dub || mine.dub) && isSameYear(item, wanted) && seasonKey(title) === key
    );
  });
};

const withoutSeason = (key: string) => key.replace(/第\d+(?:季|部分)/g, '');

/** 相鄰兩個字一組，季數不算（不然每個「第二季」都有點像）；只有一個字的就是那個字 */
const pairs = (key: string) => {
  const name = withoutSeason(key);
  return new Set(
    name.length > 1
      ? Array.from(name.slice(1), (char, at) => name[at] + char)
      : [name]
  );
};

/** 一個片名整個包在另一個裡面：《扭曲仙境》和《迪士尼 扭曲仙境 EPISODE of …》。太短的容易碰巧，不算 */
const isInside = (one: string, other: string) => {
  const [short, long] = [one, other]
    .map(withoutSeason)
    .sort((a, b) => a.length - b.length);
  return (
    short.length > 3 &&
    short.replace(/[^\u4e00-\u9fa5]/g, '').length > 2 &&
    long.includes(short)
  );
};

/** 標點都換成一個空格，看得出字從哪裡斷開 */
const spaced = (title: string) =>
  sameSeasonStyle(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/** 片名後面只多寫了第幾季、第幾部、哪一篇。「篇」前面要斷開：《武神》不是《武神主宰 大威篇》的整套 */
const PART_ONLY = /^(?: ?第\d+(?:季|部分)| ?\d{1,2}| \S{1,8}篇)+$/;

/** 來源把整部放在同一筆，不分季：要找《武神主宰 大威篇》，來源只有 720 集的《武神主宰》 */
const isWhole = (
  { title, year = '', episodes = 0 }: Found,
  { title: asked, year: askedYear = '' }: Named
) => {
  const [one, other] = [title, asked].map(spaced);
  return (
    // 一季很少超過 26 集
    episodes > 26 &&
    /^\d{4}$/.test(year) &&
    year < askedYear &&
    one.length > 1 &&
    other.startsWith(one) &&
    PART_ONLY.test(other.slice(one.length))
  );
};

/**
 * 沒有一模一樣的片名時，搜到的這部有多像要找的那部。score 拿來排先後；
 * near 是像到可以問「是不是這部」，whole 是整部不分季放在一筆的。
 * 真的是不是同一部要讓人自己看，不能直接播：
 * 《侦探已经死了》和《侦探已死》是同一部，《龙珠超》和《龙珠GT》不是。
 */
export const closeness = (found: Found, wanted: Named) => {
  const [one, other] = [found, wanted].map(({ title }) => seasonKey(title));
  const [left, right] = [pairs(one), pairs(other)];
  let shared = 0;
  left.forEach((pair) => {
    if (pair && right.has(pair)) shared += 1;
  });
  const like = (2 * shared) / (left.size + right.size);

  // 兩邊都寫了第幾季或第幾部分，又不一樣
  const apart = [/第(\d+)季/, /第(\d+)部分/].some((part) => {
    const [no, wantedNo] = [one, other].map((key) => key.match(part)?.[1]);
    return no && wantedNo && no !== wantedNo;
  });
  const sameYear = isSameYear(found, wanted);
  // 哪一邊沒寫年份，就不拿年份加減分
  const yearScore = found.year && wanted.year ? (sameYear ? 0.15 : -0.15) : 0;
  const whole = isWhole(found, wanted);
  return {
    score: like + yearScore,
    near:
      whole ||
      (sameYear &&
        !apart &&
        // 只有一組字一樣的太容易碰巧：《魂环》和《夺命魂环车》
        ((shared > 1 && like >= 0.4) || isInside(one, other))),
    whole,
  };
};
