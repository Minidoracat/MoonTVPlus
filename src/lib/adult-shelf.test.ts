/**
 * @jest-environment node
 */
import type { ApiSite } from '@/lib/config';
import { listCategoryPage } from '@/lib/downstream';
import type { SearchResult } from '@/lib/types';

import {
  type ShelfPicks,
  findOnAdultShelf,
  listAdultShelf,
} from './adult-shelf';

jest.mock('@/lib/config', () => ({ API_CONFIG: { search: { headers: {} } } }));
jest.mock('@/lib/downstream', () => ({ listCategoryPage: jest.fn() }));

const film = (title: string, year = '2026') =>
  ({ id: title, title, year, episodes: ['1'] } as SearchResult);

let site = 0;
/** 每個來源都有里番分類，編號是 6 */
const sourcesWithShelf = () => {
  AbortSignal.timeout ??= () => new AbortController().signal;
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () =>
      JSON.stringify({
        class: [
          { type_id: 2, type_name: '日韩动漫' },
          { type_id: 6, type_name: '里番动漫' },
        ],
      }),
  });
};

/** 清單第一頁放這些片的來源 */
const find = async (names: string[], shelf: SearchResult[]) => {
  sourcesWithShelf();
  jest.mocked(listCategoryPage).mockImplementation(async (_site, id, page) => ({
    results: id === '6' && page === 1 ? shelf : [],
  }));
  // 分類編號會記一天，每次換一個來源
  const api = `https://source-${(site += 1)}.test`;
  const films = await findOnAdultShelf(names, '2026', [{ api } as ApiSite]);
  return films.map(({ title }) => title);
};

const others = [film('村又小姐的爱情'), film('樱春女学院的男优')];

it.each([
  ['樱裂·散落花瓣', '樱花绽裂 飘落的花瓣'],
  ['孤独人妻', '孤独人妻～被绿了就的绿回去……～'],
  ['圣光闪姬波尼塞雷斯', '圣光闪姬波尼塞雷斯'],
])('《%s》認得出來源的《%s》', async (name, title) => {
  expect(await find(['別的名字', name], [...others, film(title)])).toEqual([
    title,
  ]);
});

it.each([
  ['只有一兩個字像的', '女儿的男友', [film('女友催眠')]],
  ['只有一個字一樣的', '妻', [film('夏妻')]],
  ['不是同一年的', '樱裂·散落花瓣', [film('樱花绽裂 飘落的花瓣', '2019')]],
  ['兩部都像的', '不洁之心', [film('不洁之心·紫'), film('不洁之心·黑')]],
])('%s不給，免得播錯', async (_why, name, shelf) => {
  expect(await find([name], [...others, ...shelf])).toEqual([]);
});

it('整份清單用片子最新的那個來源；斷線的那一頁會再問，全部翻完是空的', async () => {
  sourcesWithShelf();
  const old = { key: 'old', api: 'https://old.test' } as ApiSite;
  const fresh = { key: 'fresh', api: 'https://fresh.test' } as ApiSite;
  let tries = 0;
  jest
    .mocked(listCategoryPage)
    .mockImplementation(async ({ key }, _id, page) => {
      if (key === 'old')
        return { results: [film('舊片', '2024')], pageCount: 81 };
      if (page === 1) return { results: [film('新片')], pageCount: 2 };
      return { results: (tries += 1) > 1 ? [film(`第 ${page} 頁`)] : [] };
    });
  const titles = async (page: number) =>
    (await listAdultShelf([old, fresh], page)).map(({ title }) => title);

  expect(await titles(1)).toEqual(['新片', '第 2 頁']);
  expect(await titles(2)).toEqual([]);
});

it('來源沒回應要說，不能當成沒有片；下次會再問', async () => {
  sourcesWithShelf();
  const source = { key: 'down', api: 'https://down.test' } as ApiSite;
  jest.mocked(listCategoryPage).mockResolvedValueOnce({ results: [] });
  await expect(listAdultShelf([source], 1)).rejects.toThrow('沒有回應');
  jest.mocked(listCategoryPage).mockResolvedValue({ results: [film('片')] });
  expect(await listAdultShelf([source], 1)).toHaveLength(1);
});

it('篩類型、年代、集數，排點閱數和年份', async () => {
  sourcesWithShelf();
  const films = [
    { ...film('甲人妻', '2026'), episodes: ['1'], vod_hits: 5 },
    { ...film('乙', '2019'), class: '剧情,熟女', episodes: ['1', '2'] },
    { ...film('丙', '2012'), episodes: ['1', '2', '3', '4'], vod_hits: 90 },
    { ...film('丁', '2020'), episodes: ['1', '2', '3'], vod_hits: 7 },
  ];
  jest.mocked(listCategoryPage).mockResolvedValue({ results: films });
  const source = { key: 'all', api: 'https://all.test' } as ApiSite;
  const pick = async (picks: ShelfPicks) =>
    (await listAdultShelf([source], 1, picks))
      .map(({ title }) => title[0])
      .join('');

  expect(await pick({})).toBe('甲乙丙丁');
  expect(await pick({ genre: '人妻 熟女' })).toBe('甲乙');
  expect(await pick({ year: '2026' })).toBe('甲');
  expect(await pick({ year: '2010年代' })).toBe('乙丙');
  expect(await pick({ episodes: '2' })).toBe('乙');
  expect(await pick({ episodes: '3' })).toBe('丙丁');
  expect(await pick({ sort: 'hits' })).toBe('丙丁甲乙');
  expect(await pick({ sort: 'year', episodes: '3' })).toBe('丁丙');
  // 排過序的不能動到記著的那一份
  expect(await pick({})).toBe('甲乙丙丁');
});
