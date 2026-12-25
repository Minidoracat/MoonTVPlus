import { mangaChapterNumber, mangaReadRatio } from '@/lib/manga-chapter-name';

describe('mangaChapterNumber', () => {
  it.each([
    ['第72話', 72],
    ['第 72 话 燈塔熄了', 72],
    ['第072回', 72],
    ['第11卷 第77話', 77],
    ['第10.5話', 10.5],
    ['第1-3話', 3],
    ['Vol.3 Ch.20', 20],
    ['Chapter 8', 8],
    ['72', 72],
    ['#072', 72],
    ['第7話 四季之歌', 7],
  ])('%s 是第 %d 話', (name, expected) => {
    expect(mangaChapterNumber(name)).toBe(expected);
  });

  it.each([
    undefined,
    '',
    '番外篇',
    '第3卷',
    '單行本 3',
    '大决战篇-混沌灵王 2',
    '請假條 2026-07-12',
    '第2季 第5話',
    'S2 第5話',
  ])('%s 推不出話數', (name) => {
    expect(mangaChapterNumber(name)).toBeNull();
  });
});

it('兩邊都推得出話數才有進度', () => {
  expect(mangaReadRatio('第27話', '第108話')).toBe(0.25);
  expect(mangaReadRatio('第108話', '108')).toBe(1);
  expect(mangaReadRatio('第5話', '番外篇')).toBeNull();
  expect(mangaReadRatio(undefined, '第5話')).toBeNull();
  // 換過來源，兩邊的話數對不起來
  expect(mangaReadRatio('第9話', '第5話')).toBeNull();
  expect(mangaReadRatio('第0話', '第0話')).toBeNull();
});
