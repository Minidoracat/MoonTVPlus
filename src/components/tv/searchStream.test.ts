import type { SearchResult } from '@/lib/types';

import { namedLike } from './searchStream';

const films = (...titles: string[]) =>
  titles.map((title) => ({ title } as SearchResult));
const simplify = (text: string) => text.replace(/鬼滅/g, '鬼灭');
const names = (...args: Parameters<typeof namedLike>) =>
  namedLike(...args).map(({ title }) => title);

beforeEach(() => localStorage.clear());

it('只留片名對得上的，空格、標點和繁簡不同都算對得上', () => {
  const found = films('鬼灭之刃：无限城篇', '鬼滅之刃 无限城篇', '繁花');
  expect(names(found, '鬼灭之刃 无限城篇', simplify)).toEqual([
    '鬼灭之刃：无限城篇',
    '鬼滅之刃 无限城篇',
  ]);
});

it('都對不上時，要放寬才列出對到一部分的', () => {
  const found = films('流浪地球', '繁花');
  expect(names(found, '流浪地秋', simplify)).toEqual([]);
  expect(names(found, '流浪地秋', simplify, true)).toEqual(['流浪地球']);
});

it('關掉「只顯示片名相符」的裝置全部都列', () => {
  localStorage.setItem('exactSearch', 'false');
  expect(names(films('繁花'), '流浪地球', simplify)).toEqual(['繁花']);
});
