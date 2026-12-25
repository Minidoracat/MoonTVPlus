/** @jest-environment <rootDir>/jest.node-fetch-env.js */
import { webcrypto } from 'crypto';

import { orchestrateDataSources } from '@/lib/ai-orchestrator';
import { fetchDoubanData } from '@/lib/douban';

jest.mock('@/lib/douban', () => ({
  fetchDoubanData: jest.fn(() => Promise.resolve({ items: [] })),
}));

const web = jest.fn((_url: string) =>
  Promise.resolve(new Response('<rss><channel/></rss>'))
);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  Object.assign(globalThis, { crypto: webcrypto, fetch: web });
});

const ask = (question: string) =>
  orchestrateDataSources(question, undefined, {
    enableWebSearch: true,
    webSearchProvider: 'bing',
  });

it('用繁體問推薦，跟簡體一樣會去查對的豆瓣分類', async () => {
  for (const question of ['推薦幾部綜藝', '推荐几部综艺']) {
    await ask(question);
    expect(fetchDoubanData).toHaveBeenLastCalledWith(
      expect.stringContaining('/recent_hot/variety')
    );
  }
  expect(fetchDoubanData).toHaveBeenCalledTimes(2);
});

it.each([
  ['推薦幾部影集', 'tv'],
  ['推薦幾部動畫影集', 'anime'],
])('「%s」查的是 %s 分類', async (question, kind) => {
  await ask(question);
  expect(fetchDoubanData).toHaveBeenCalledWith(
    expect.stringContaining(`/recent_hot/${kind}?`)
  );
});

it('用繁體問演員會上網查，搜尋字是原本那句', async () => {
  await ask('夜航燈塔的導演是誰');
  expect(web).toHaveBeenCalledTimes(1);
  expect(decodeURIComponent(web.mock.calls[0][0])).toContain(
    'q=夜航燈塔的導演是誰'
  );
});
