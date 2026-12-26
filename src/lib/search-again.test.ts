import { mainPart, searchAgain } from './search-again';
import type { SearchResult } from './types';

const film = (title: string, year = '2026', source = 'a') =>
  ({ title, year, source, id: title } as SearchResult);

/** 資料站給的別名，和每個字搜得到什麼 */
const again = (
  title: string,
  names: string[] | null,
  results: Record<string, SearchResult[]>,
  {
    year = '2026',
    first = [] as SearchResult[],
    films = [] as SearchResult[],
    fits = (_item: SearchResult): boolean => true,
  } = {}
) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: names !== null,
    json: async () => ({ names, films }),
  });
  const search = jest.fn(async (query: string) => results[query] ?? []);
  return {
    search,
    done: searchAgain({ title, year, first, fits }, search),
    asked: () => search.mock.calls.map(([query]) => query),
  };
};

it.each([
  ['迪士尼 扭曲仙境 EPISODE of SAVANACLAW 第二季', '扭曲仙境'],
  ['PSYREN -决战游戏-', '决战游戏'],
  ['小哥斯拉的逆袭 第四季', '小哥斯拉的逆袭'],
  ['光阴之外2', '光阴之外'],
  ['哆啦A梦 新番', '哆啦A梦'],
  ['Ghost Meets Gal!', ''],
  ['ガールズ＆パンツァー もっとらぶらぶ作戦です！', ''],
])('《%s》最好認的是「%s」', (title, part) => {
  expect(mainPart(title)).toBe(part);
});

it('一個一個問別的名字，找到就停', async () => {
  const mask = film('朱色的面具');
  const { done, asked } = again(
    '朱色假面',
    ['朱红的假面', '朱色的面具', '朱面具传说'],
    { 朱色的面具: [mask, film('朱色的面具', '2019'), film('红色的面具')] }
  );
  expect((await done).same).toEqual([mask]);
  expect(asked()).toEqual(['朱红的假面', '朱色的面具']);
});

it('第一次就搜到、只是名字不同的：先給，再用它的名字把其他來源補齊', async () => {
  const [here, there] = [
    film('世界最强魔女，始动'),
    film('世界最强魔女 始动', '2026', 'b'),
  ];
  const { done, asked } = again(
    '世界最强的魔女',
    ['别的译名', '世界最强魔女，始动'],
    { 世界最强魔女: [here, there] },
    { first: [film('世界第一'), here] }
  );
  const { same, more } = await done;
  expect(same).toEqual([here]);
  expect(await more).toEqual([here, there]);
  expect(asked()).toEqual(['世界最强魔女']);
});

it('伺服器已經在來源找到的直接用，不用再一個一個問', async () => {
  const petals = film('樱花绽裂 飘落的花瓣');
  const { done, asked } = again(
    'さくら裂ク 散ル花びら',
    ['樱花绽裂 飘落的花瓣', '樱裂·散落花瓣'],
    {},
    { films: [petals] }
  );
  const { same, more } = await done;
  expect(same).toEqual([petals]);
  // 開始播之後才用來源的名字補其他來源
  await more;
  expect(asked()).toEqual(['飘落的花瓣']);
});

it('同名同年但片型不對的不算，繼續問下一個名字', async () => {
  const [movie, series] = [
    film('朱红的假面', '2026', 'movie'),
    film('朱色的面具'),
  ];
  const { done } = again(
    '朱色假面',
    ['朱红的假面', '朱色的面具'],
    { 朱红的假面: [movie], 朱色的面具: [series] },
    { fits: ({ source }) => source !== 'movie' }
  );
  expect((await done).same).toEqual([series]);
});

it('只差標點的，不用等別名也找得到；別名查不到照樣給', async () => {
  const psyren = film('PSYREN决战游戏');
  const { done } = again('PSYREN -决战游戏-', null, { 决战游戏: [psyren] });
  expect((await done).same).toEqual([psyren]);
});

it('像的不直接播，留著給人挑', async () => {
  const near = film('凡人修仙传年番4');
  const { done } = again('凡人修仙传 第五季', [], { 凡人修仙传: [near] });
  expect(await done).toMatchObject({ same: [], found: [near] });
});

it('不知道哪一年就不找，免得播錯', async () => {
  const near = film('朱色的面具');
  const { done, search } = again(
    '朱色假面',
    ['朱色的面具'],
    {},
    { year: '', first: [near] }
  );
  expect(await done).toMatchObject({ same: [], found: [near] });
  expect(search).not.toHaveBeenCalled();
});

it('來源一直不回話，時間到就用已經找到的，後面的名字不再問', async () => {
  jest.useFakeTimers();
  try {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ names: ['一念永恒之完结季', '永恒的完结篇'] }),
    });
    let answer: (list: SearchResult[]) => void = () => undefined;
    const search = jest.fn(
      () =>
        new Promise<SearchResult[]>((resolve) => {
          answer = resolve;
        })
    );
    const done = searchAgain(
      { title: '一念永恒', year: '2026', first: [], fits: () => true },
      search
    );
    for (let i = 0; i < 10; i++) await Promise.resolve();
    jest.advanceTimersByTime(12_000);
    expect(await done).toMatchObject({ same: [], found: [] });
    answer([]);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(search).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
