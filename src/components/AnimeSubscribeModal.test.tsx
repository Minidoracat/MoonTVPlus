import { episodeRanges, hasWords, toggleWords } from './AnimeSubscribeModal';

describe('要跳過哪些', () => {
  const PREVIEW = ['预告', 'PV'];

  it('可以同時開好幾個，關掉一個不動到其他的', () => {
    const both = toggleWords(toggleWords('', PREVIEW, true), ['720'], true);
    expect(both).toBe('预告|PV|720');
    expect(toggleWords(both, PREVIEW, false)).toBe('720');
  });

  it('自己另外打的字留著，用逗號寫的也看得懂', () => {
    expect(toggleWords('合集,PV', PREVIEW, true)).toBe('合集|预告|PV');
    expect(toggleWords('(合集&4K)|预告|PV', PREVIEW, false)).toBe('(合集&4K)');
  });

  it('整組字都在才算打開', () => {
    expect(hasWords('PV', PREVIEW)).toBe(false);
    expect(hasWords('PV|合集|预告', PREVIEW)).toBe(true);
  });
});

it('集數寫成範圍，只有兩集連著時不寫範圍', () => {
  expect(episodeRanges([1, 2, 3, 5, 8, 9])).toBe('1–3、5、8、9');
  expect(episodeRanges([])).toBe('');
});
