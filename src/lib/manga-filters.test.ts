import type {
  MangaFilterSelection,
  MangaSourceFilterOption,
} from '@/lib/manga.types';
import {
  listMangaConditions,
  litMangaOptions,
  toggleMangaFilter,
} from '@/lib/manga-filters';

const sort: MangaSourceFilterOption = {
  position: 0,
  kind: 'sort',
  name: '排序',
  values: ['最多人看', '最近更新'],
};
const status: MangaSourceFilterOption = {
  position: 1,
  kind: 'select',
  name: '進度',
  values: ['全部', '連載中', '已完結'],
};
const genre: MangaSourceFilterOption = {
  position: 2,
  kind: 'group',
  name: '類型',
  options: [
    { name: '懸疑', position: 3 },
    { name: '推理', position: 5 },
  ],
};
const color: MangaSourceFilterOption = {
  position: 4,
  kind: 'checkbox',
  name: '只看全彩',
};
const filters = [sort, status, genre, color];

const press = (steps: [MangaSourceFilterOption, number][]) =>
  steps.reduce<MangaFilterSelection[]>(
    (prev, [filter, position]) => toggleMangaFilter(prev, filter, position),
    []
  );

it('單選換過去；沒有「全部」的那組再按一次就取消', () => {
  const picked = press([
    [sort, 0],
    [sort, 1],
  ]);
  expect(litMangaOptions(sort, picked)).toEqual([1]);
  expect(toggleMangaFilter(picked, sort, 1)).toEqual([]);
});

it('選「全部」等於沒選：亮著，但不算條件也不送出去', () => {
  expect(litMangaOptions(status, [])).toEqual([0]);
  const picked = press([[status, 2]]);
  expect(litMangaOptions(status, picked)).toEqual([2]);
  expect(toggleMangaFilter(picked, status, 0)).toEqual([]);
});

it('多選可以選好幾個，全部拿掉後不留空的一組', () => {
  const picked = press([
    [genre, 5],
    [genre, 3],
  ]);
  expect(picked).toEqual([{ position: 2, kind: 'group', positions: [5, 3] }]);
  expect(
    toggleMangaFilter(toggleMangaFilter(picked, genre, 3), genre, 5)
  ).toEqual([]);
});

it('已選的條件照畫面順序列出，拿掉一個不影響別的', () => {
  const picked = press([
    [color, 0],
    [genre, 5],
    [genre, 3],
    [status, 1],
  ]);
  const conditions = listMangaConditions(filters, picked);
  expect(conditions.map((item) => item.name)).toEqual([
    '連載中',
    '懸疑',
    '推理',
    '只看全彩',
  ]);
  const { filter, position } = conditions[1];
  expect(
    listMangaConditions(
      filters,
      toggleMangaFilter(picked, filter, position)
    ).map((item) => item.name)
  ).toEqual(['連載中', '推理', '只看全彩']);
});
