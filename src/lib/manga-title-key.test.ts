/** @jest-environment node */
import { loadTraditionalToSimplifiedConverter } from './danmaku/traditional-to-simplified';
import {
  isSimilarMangaTitle,
  mangaBareTitle,
  mangaTitleFragments,
  mangaTitleNames,
} from './manga-title-key';

let toSimplified = (text: string) => text;

beforeAll(async () => {
  toSimplified = (await loadTraditionalToSimplifiedConverter()) ?? toSimplified;
});

const names = (title: string) => mangaTitleNames(title, toSimplified);
const sameWork = (a: string, b: string) =>
  names(a).some((name) => names(b).includes(name));
const similar = (a: string, b: string) =>
  isSimilarMangaTitle(names(a), names(b));

describe('mangaTitleNames 找同一部', () => {
  it.each([
    ['作者與版本註記', '甜點騎士', '[山田] あまい｜甜点骑士 [中国翻訳] [DL版]'],
    ['短書名加版本', '迷宫饭', '迷宮飯（全彩版）'],
    ['作者名有「部」、版本有「集」', '[服部] 甜点骑士', '甜點騎士（合集版）'],
    ['全形分隔號', '黑帮千金', '黑幫千金／刺龍的女友'],
    ['小型與直排括號', '︻作者︼甜点骑士', '甜點騎士﹙全彩版﹚'],
    ['書架書名本身有兩個名字', '[汉化组] 半龙骑士长/異世界團長', '异世界团长'],
  ])('%s', (_name, a, b) => {
    expect(sameWork(a, b)).toBe(true);
  });

  it.each([
    ['共用的英文短字', 'Fate/Zero', 'Fate/Apocrypha'],
    ['只剩短英文', '[作者甲] LOVE [DL版]', '[作者乙] LOVE [漢化]'],
    ['外傳', '葬送的芙莉莲（外传）', '葬送的芙莉莲'],
    ['第幾集', '鸣潮根传（ 2 ）', '鸣潮根传（ 3 ）'],
    ['第幾話', '鸣潮根传（第1话）', '鸣潮根传（第2话）'],
    ['第幾卷', '一目惚系列【第二巻】', '一目惚系列【第三巻】'],
    ['上下集', '残炉篇章（上）', '残炉篇章（下）'],
  ])('%s不當成同一部', (_name, a, b) => {
    expect(sameWork(a, b)).toBe(false);
  });

  it('沒有書名時不產生任何寫法', () => {
    expect(names('？！')).toEqual([]);
    expect(names('未命名漫画')).toEqual([]);
  });
});

it.each([
  ['[作者] LOVE騎士 [DL版][漢化]', 'LOVE騎士'],
  ['Re：甜點騎士（全彩版）', 'Re：甜點騎士'],
  ['甜點騎士（第２季）', '甜點騎士（第２季）'],
  ['【甜點騎士】', ''],
])('mangaBareTitle 拿掉註記、留下分冊與原本的標點：%s', (title, bare) => {
  expect(mangaBareTitle(title)).toBe(bare);
});

describe('isSimilarMangaTitle 可能是同一部', () => {
  it.each([
    ['譯名不同、簡繁不同', '在寂靜森林的深處中', '幽静森林的深处', true],
    ['只有 4 個字相同', '我推的孩子', '卧推的孩子', false],
    ['5 個字相同但整體不到一半', '异世界悠闲农家', '异世界悠闲荒野求生钓鱼物语', false],
  ])('%s', (_name, a, b, expected) => {
    expect(similar(a, b)).toBe(expected);
  });

  it('資料庫粗篩的片段撈得到判定為相近的書', () => {
    const stored = '隱秘森林的深處';
    expect(similar('在秘森林的深处中', stored)).toBe(true);
    expect(
      mangaTitleFragments(names('在秘森林的深处中'), toSimplified).some(
        (fragment) => stored.includes(fragment)
      )
    ).toBe(true);
  });
});
