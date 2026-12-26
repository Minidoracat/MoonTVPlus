import { fetchBangumiFromServer } from '@/lib/bangumi.server';
import { getConfig } from '@/lib/config';
import { fetchDoubanData } from '@/lib/douban';
import { searchFromApi } from '@/lib/downstream';
import {
  findOtherNames as findNames,
  resolveTitleAliases,
  searchFromApiWithQueries,
} from '@/lib/title-alias';

jest.mock('@/lib/bangumi.server', () => ({
  fetchBangumiFromServer: jest.fn(),
}));

jest.mock('@/lib/config', () => ({
  getConfig: jest.fn(),
}));

jest.mock('@/lib/douban', () => ({
  fetchDoubanData: jest.fn(),
}));

jest.mock('@/lib/downstream', () => ({
  searchFromApi: jest.fn(),
}));

describe('這部片別的中文名', () => {
  const findOtherNames = async (...asked: Parameters<typeof findNames>) =>
    (await findNames(...asked)).names;
  const onBangumi = (...data: object[]) =>
    jest.mocked(fetchBangumiFromServer).mockResolvedValue({
      ok: true,
      json: async () => ({ data }),
    } as Response);
  const mask = {
    name: '朱色の仮面',
    name_cn: '朱色假面',
    infobox: [
      { key: '话数', value: '12' },
      {
        key: '别名',
        value: [{ v: '朱色的面具' }, { v: '朱面' }, { v: 'Shuiro no Kamen' }],
      },
    ],
  };

  beforeEach(() => {
    (getConfig as jest.Mock).mockResolvedValue({ SiteConfig: {} });
    (fetchDoubanData as jest.Mock).mockResolvedValue([]);
  });

  it('只給中文的；太短的別名容易撞到別部，不給', async () => {
    onBangumi(mask, { name: 'もう一つ', name_cn: '朱色假面 外传' });
    expect(await findOtherNames('朱色假面', 2026)).toEqual(['朱色的面具']);
  });

  it('太短的別名也不拿來認是哪一部', async () => {
    onBangumi(mask);
    expect(await findOtherNames('朱面', 2026)).toEqual([]);
  });

  it('片名後面的年份和要找的是同一年才拿掉', async () => {
    onBangumi(mask);
    expect(await findOtherNames('朱色假面 (2026)', 2026)).toEqual([
      '朱色假面',
      '朱色的面具',
    ]);
    expect(await findOtherNames('朱色假面 (2012)', 2026)).toEqual([]);
  });

  it('同一年有兩部同名的，分不出是哪一部就不給', async () => {
    onBangumi(mask, { name: 'B', name_cn: '朱色假面' });
    expect(await findOtherNames('朱色 假面', 2026)).toEqual([]);
  });

  it('資料站這次沒回應的不記下來，下次再問', async () => {
    onBangumi(mask);
    jest
      .mocked(fetchBangumiFromServer)
      .mockRejectedValueOnce(new Error('timeout'));
    expect(await findOtherNames('朱色假面！', 2026)).toEqual([]);
    expect(await findOtherNames('朱色假面！', 2026)).toEqual(['朱色的面具']);
  });

  it('片名是繁體時，簡體的也算；豆瓣只認同一年的', async () => {
    onBangumi();
    (fetchDoubanData as jest.Mock).mockImplementation(async (url: string) => {
      if (url.includes('subject_suggest')) {
        return [
          { id: '1', title: '夺命提示', year: '2025' },
          { id: '2', title: '夺命提示', year: '1999' },
        ];
      }
      return url.endsWith('/1')
        ? { title: '夺命提示', aka: ['奪命提示(台)', '致命的提示'] }
        : { title: '夺命提示', aka: ['另外一部电影'] };
    });
    expect(await findOtherNames('奪命提示', 2025)).toEqual([
      '夺命提示',
      '致命的提示',
    ]);
  });

  it('開放成人內容且 Bangumi 與豆瓣都沒命中時，才補查 TMDB 成人條目並隔離快取', async () => {
    const originalFetch = global.fetch;
    try {
      onBangumi();
      (getConfig as jest.Mock).mockResolvedValue({
        SiteConfig: {
          TMDBApiKey: 'tmdb-key',
          TMDBReverseProxy: 'https://tmdb.example',
        },
      });
      const mockFetch = jest.fn(async (url: string) => {
        if (url.includes('/search/multi')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  id: 330479,
                  media_type: 'tv',
                  adult: true,
                  name: '独守空房的妻子',
                  original_name: 'ヒトリ妻',
                  first_air_date: '2026-10-30',
                },
                {
                  id: 999999,
                  media_type: 'tv',
                  adult: false,
                  name: '非成人同名',
                  original_name: 'ヒトリ妻',
                  first_air_date: '2026-10-30',
                },
              ],
            }),
          };
        }
        if (url.includes('/tv/330479')) {
          return {
            ok: true,
            json: async () => ({
              name: '独守空房的妻子',
              original_name: 'ヒトリ妻',
              alternative_titles: {
                results: [
                  { iso_3166_1: 'FR', title: 'Une femme seule' },
                  { iso_3166_1: 'HK', title: '孤獨人妻' },
                ],
              },
            }),
          };
        }
        return { ok: false, status: 404 };
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      // 未開放成人：不查 TMDB
      expect(await findOtherNames('ヒトリ妻', 2026, false)).toEqual([]);
      expect(mockFetch).not.toHaveBeenCalled();

      // 已開放成人：只收 adult=true 同年份唯一條目，不吃剛才 false 的快取
      expect(await findOtherNames('ヒトリ妻', 2026, true)).toEqual([
        '独守空房的妻子',
        '孤独人妻',
      ]);
      // 再用未開放查一次：仍然回空，不串用開放快取
      expect(await findOtherNames('ヒトリ妻', 2026, false)).toEqual([]);

      // 資料站寫明是成人片的才標，快取拿出來的也要標對
      expect((await findNames('ヒトリ妻', 2026, true)).isAdult).toBe(true);
      expect((await findNames('ヒトリ妻', 2026, false)).isAdult).toBe(false);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe('resolveTitleAliases', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = originalFetch;
    (getConfig as jest.Mock).mockResolvedValue({
      SiteConfig: { TMDBApiKey: '', TMDBReverseProxy: '' },
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('prefers the candidate whose aka exactly matches the query', async () => {
    (fetchDoubanData as jest.Mock).mockImplementation(async (url: string) => {
      if (url.includes('subject_suggest')) {
        return [
          { id: 'wrong', title: '变形蜘蛛人', year: '2001' },
          { id: 'spider-man', title: '蜘蛛侠', year: '2002' },
        ];
      }
      if (url.includes('/wrong')) {
        return { title: '变形蜘蛛人', aka: ['Earth vs. Spider'] };
      }
      if (url.includes('/spider-man')) {
        return { title: '蜘蛛侠', aka: ['蜘蛛人(台)', 'Spider-Man'] };
      }
      return {};
    });

    await expect(resolveTitleAliases('蜘蛛人')).resolves.toEqual([
      '蜘蛛侠',
      '蜘蛛俠',
      'Spider-Man',
    ]);
  });

  it('keeps useful regional title variants when Douban suggests the wrong subject', async () => {
    (fetchDoubanData as jest.Mock).mockImplementation(async (url: string) => {
      if (url.includes('subject_suggest')) {
        return [{ id: 'wrong', title: '变形钢铁人', year: '2001' }];
      }
      return { title: '变形钢铁人', aka: ['Iron Mutant'] };
    });

    await expect(resolveTitleAliases('钢铁人')).resolves.toEqual([
      '钢铁侠',
      '钢铁俠',
      '变形钢铁人',
      'Iron Mutant',
    ]);
  });

  it('returns no aliases in title mode when Douban suggests a celebrity first', async () => {
    (fetchDoubanData as jest.Mock).mockImplementation(async (url: string) => {
      if (url.includes('subject_suggest')) {
        return [
          { id: '1048026', title: '梁朝伟', type: 'celebrity' },
          { id: '1297747', title: '花样年华', year: '2000', type: 'movie' },
        ];
      }
      return { title: '花样年华', aka: ['In the Mood for Love'] };
    });

    await expect(resolveTitleAliases('梁朝伟')).resolves.toEqual([]);
  });

  it('does not expand actor or director names in title mode', async () => {
    (getConfig as jest.Mock).mockResolvedValue({
      SiteConfig: {
        TMDBApiKey: 'tmdb-key',
        TMDBReverseProxy: 'https://tmdb.example',
      },
    });
    (fetchDoubanData as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/search/multi')) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                id: 42,
                media_type: 'person',
                name: '周星驰',
                known_for: [
                  {
                    id: 1,
                    media_type: 'movie',
                    title: '功夫',
                    original_title: 'Kung Fu Hustle',
                    popularity: 90,
                  },
                ],
              },
            ],
          }),
        };
      }

      return { ok: false, status: 404 };
    }) as unknown as typeof fetch;

    await expect(resolveTitleAliases('周星驰')).resolves.toEqual([]);
  });

  it('expands actor or director names to TMDB known works in person mode', async () => {
    (getConfig as jest.Mock).mockResolvedValue({
      SiteConfig: {
        TMDBApiKey: 'tmdb-key',
        TMDBReverseProxy: 'https://tmdb.example',
      },
    });
    (fetchDoubanData as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/search/multi')) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                id: 42,
                media_type: 'person',
                name: '周星驰',
                known_for: [
                  {
                    id: 1,
                    media_type: 'movie',
                    title: '功夫',
                    original_title: 'Kung Fu Hustle',
                    popularity: 90,
                  },
                ],
              },
            ],
          }),
        };
      }

      if (url.includes('/person/42/combined_credits')) {
        return {
          ok: true,
          json: async () => ({
            cast: [
              {
                id: 2,
                media_type: 'movie',
                title: '少林足球',
                popularity: 80,
              },
              {
                id: 3,
                media_type: 'tv',
                name: '盖世豪侠',
                popularity: 70,
              },
            ],
            crew: [
              {
                id: 4,
                media_type: 'movie',
                title: '食神',
                popularity: 75,
              },
            ],
          }),
        };
      }

      return { ok: false, status: 404 };
    }) as unknown as typeof fetch;

    await expect(resolveTitleAliases('周星驰', 'person')).resolves.toEqual([
      '功夫',
      '少林足球',
      '食神',
      '盖世豪侠',
      'Kung Fu Hustle',
    ]);
  });

  it('finds a person whose TMDB name uses a different Chinese script', async () => {
    (getConfig as jest.Mock).mockResolvedValue({
      SiteConfig: {
        TMDBApiKey: 'tmdb-key',
        TMDBReverseProxy: 'https://tmdb.example',
      },
    });
    (fetchDoubanData as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/search/multi')) {
        // 模拟 TMDB 检索不做简繁归一：只有繁体原名「高橋一生」能搜到
        if (!url.includes(encodeURIComponent('高橋一生'))) {
          return { ok: true, json: async () => ({ results: [] }) };
        }
        return {
          ok: true,
          json: async () => ({
            results: [{ id: 5, media_type: 'person', name: '高橋一生' }],
          }),
        };
      }

      if (url.includes('/person/5/combined_credits')) {
        return {
          ok: true,
          json: async () => ({
            cast: [
              { id: 50, media_type: 'tv', name: '民王', popularity: 30 },
              {
                id: 51,
                media_type: 'movie',
                title: '罗曼史',
                popularity: 20,
              },
            ],
          }),
        };
      }

      return { ok: false, status: 404 };
    }) as unknown as typeof fetch;

    // 简体输入 -> 繁体变体命中人物，且人名简繁比对归一后打分成功
    await expect(resolveTitleAliases('高桥一生', 'person')).resolves.toEqual([
      '民王',
      '罗曼史',
    ]);
  });

  it('skips duplicate empty person entries and falls back to the real one', async () => {
    (getConfig as jest.Mock).mockResolvedValue({
      SiteConfig: {
        TMDBApiKey: 'tmdb-key',
        TMDBReverseProxy: 'https://tmdb.example',
      },
    });
    (fetchDoubanData as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/search/multi')) {
        // 简体变体命中零作品的空壳分身（排序在前），繁体变体命中真身
        if (url.includes(encodeURIComponent('长泽雅美'))) {
          return {
            ok: true,
            json: async () => ({
              results: [{ id: 99, media_type: 'person', name: '长泽雅美' }],
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            results: [{ id: 6, media_type: 'person', name: '長澤雅美' }],
          }),
        };
      }

      if (url.includes('/person/99/combined_credits')) {
        return { ok: true, json: async () => ({ cast: [], crew: [] }) };
      }

      if (url.includes('/person/6/combined_credits')) {
        return {
          ok: true,
          json: async () => ({
            cast: [
              {
                id: 60,
                media_type: 'movie',
                title: '你的名字',
                popularity: 95,
              },
            ],
          }),
        };
      }

      return { ok: false, status: 404 };
    }) as unknown as typeof fetch;

    await expect(resolveTitleAliases('长泽雅美', 'person')).resolves.toEqual([
      '你的名字',
    ]);
  });

  it('keeps up to 30 works in person mode instead of the title-mode cap of 5', async () => {
    (getConfig as jest.Mock).mockResolvedValue({
      SiteConfig: {
        TMDBApiKey: 'tmdb-key',
        TMDBReverseProxy: 'https://tmdb.example',
      },
    });
    (fetchDoubanData as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/search/multi')) {
        return {
          ok: true,
          json: async () => ({
            results: [{ id: 7, media_type: 'person', name: '刘德华' }],
          }),
        };
      }

      if (url.includes('/person/7/combined_credits')) {
        return {
          ok: true,
          json: async () => ({
            cast: Array.from({ length: 40 }, (_, i) => ({
              id: 100 + i,
              media_type: 'movie',
              title: `作品${i + 1}`,
              popularity: 100 - i,
            })),
          }),
        };
      }

      return { ok: false, status: 404 };
    }) as unknown as typeof fetch;

    const aliases = await resolveTitleAliases('刘德华', 'person');
    expect(aliases).toHaveLength(30);
    expect(aliases[0]).toBe('作品1');
  });

  it('only briefly caches an empty person resolution so it retries soon after', async () => {
    jest.useFakeTimers();
    try {
      (getConfig as jest.Mock).mockResolvedValue({
        SiteConfig: {
          TMDBApiKey: 'tmdb-key',
          TMDBReverseProxy: 'https://tmdb.example',
        },
      });
      let tmdbUp = false;
      global.fetch = jest.fn(async (url: string) => {
        if (!tmdbUp) return { ok: false, status: 502 };
        if (url.includes('/search/multi')) {
          return {
            ok: true,
            json: async () => ({
              results: [{ id: 9, media_type: 'person', name: '成龙' }],
            }),
          };
        }
        if (url.includes('/person/9/combined_credits')) {
          return {
            ok: true,
            json: async () => ({
              cast: [
                {
                  id: 90,
                  media_type: 'movie',
                  title: '警察故事',
                  popularity: 50,
                },
              ],
            }),
          };
        }
        return { ok: false, status: 404 };
      }) as unknown as typeof fetch;

      // TMDB 挂了：解析为空
      await expect(resolveTitleAliases('成龙', 'person')).resolves.toEqual([]);

      // 负缓存窗口内：命中空缓存，不再请求 TMDB
      tmdbUp = true;
      const callsAfterFirst = (global.fetch as jest.Mock).mock.calls.length;
      await expect(resolveTitleAliases('成龙', 'person')).resolves.toEqual([]);
      expect((global.fetch as jest.Mock).mock.calls.length).toBe(
        callsAfterFirst
      );

      // 超过负缓存 TTL（5 分钟）后重新解析成功，而非被 24h 长缓存卡住
      jest.advanceTimersByTime(6 * 60 * 1000);
      await expect(resolveTitleAliases('成龙', 'person')).resolves.toEqual([
        '警察故事',
      ]);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('searchFromApiWithQueries', () => {
  const site = { key: 'demo', name: 'Demo', api: '' } as never;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('dedupes across batches via a shared seen set, returning only new results', async () => {
    (searchFromApi as jest.Mock).mockImplementation(async (_site, q: string) =>
      q === '功夫'
        ? [{ source: 'demo', id: '1', title: '功夫' }]
        : [{ source: 'demo', id: '2', title: '少林足球' }]
    );

    const seen = new Set<string>();
    const first = await searchFromApiWithQueries(
      site,
      ['功夫', '少林足球'],
      seen
    );
    expect(first.map((r) => r.id)).toEqual(['1', '2']);

    (searchFromApi as jest.Mock).mockResolvedValue([
      { source: 'demo', id: '1', title: '功夫' },
      { source: 'demo', id: '3', title: '食神' },
    ]);

    const second = await searchFromApiWithQueries(site, ['食神'], seen);
    expect(second.map((r) => r.id)).toEqual(['3']);
  });

  it('registers results into seen even for a single-query batch', async () => {
    (searchFromApi as jest.Mock).mockResolvedValue([
      { source: 'demo', id: '9', title: '九品芝麻官' },
    ]);

    const seen = new Set<string>();
    const first = await searchFromApiWithQueries(site, ['九品芝麻官'], seen);
    expect(first.map((r) => r.id)).toEqual(['9']);

    // 下一批命中同一条结果时应被 seen 过滤
    const second = await searchFromApiWithQueries(
      site,
      ['九品芝麻官 国语'],
      seen
    );
    expect(second).toEqual([]);
  });
});
