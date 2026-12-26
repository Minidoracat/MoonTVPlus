/**
 * @jest-environment node
 */
import type { ApiSite } from '@/lib/config';
import { listCategoryPage } from '@/lib/downstream';
import type { SearchResult } from '@/lib/types';

import { findOnAdultShelf, listAdultShelf } from './adult-shelf';

jest.mock('@/lib/config', () => ({ API_CONFIG: { search: { headers: {} } } }));
jest.mock('@/lib/downstream', () => ({ listCategoryPage: jest.fn() }));

const film = (title: string, year = '2026') =>
  ({ id: title, title, year } as SearchResult);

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

it('整份清單用片子最新的那個來源；翻完是空的，來源沒回應要說', async () => {
  sourcesWithShelf();
  const old = { key: 'old', api: 'https://old.test' } as ApiSite;
  const fresh = { key: 'fresh', api: 'https://fresh.test' } as ApiSite;
  let down = false;
  jest
    .mocked(listCategoryPage)
    .mockImplementation(async ({ key }, _id, page) => {
      if (key === 'old')
        return { results: [film('舊片', '2024')], pageCount: 81 };
      if (page === 1) return { results: [film('新片')], pageCount: 2 };
      return { results: down ? [] : [film(`新片第 ${page} 頁`)] };
    });
  const titles = async (page: number) =>
    (await listAdultShelf([old, fresh], page)).map(({ title }) => title);

  expect(await titles(1)).toEqual(['新片']);
  expect(await titles(2)).toEqual(['新片第 2 頁']);
  expect(await titles(3)).toEqual([]);
  down = true;
  await expect(titles(2)).rejects.toThrow('沒有回應');
});
