import { findBangumiNames, pickBangumiName } from './bangumi-names.server';

const mockFetch = jest.fn();
jest.mock('@/lib/bangumi.server', () => ({
  fetchBangumiFromServer: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock('@/lib/config', () => ({
  getConfig: async () => ({ SiteConfig: {} }),
}));

const hit = (id: number, name: string, name_cn: string, year: number) => ({
  id,
  name,
  name_cn,
  date: `${year}-04-01`,
});

describe('搜到的裡面哪一部是它', () => {
  it('同名的取同一年那部，片尾的年份不算片名', () => {
    const hits = [
      hit(1, 'ドラえもん', '哆啦A梦 旧版', 1979),
      hit(2, 'ドラえもん', '哆啦A梦 新版', 2005),
    ];
    expect(
      pickBangumiName({ title: 'ドラえもん (2005)', year: 2005 }, hits)
    ).toEqual({ id: 2, name_cn: '哆啦A梦 新版' });
  });

  it('不知道哪一年就不給編號；片尾有寫年份的可以用', () => {
    const old = hit(1, 'ドラえもん', '哆啦A梦', 1979);
    const now = hit(2, 'ドラえもん', '哆啦A梦', 2005);
    expect(pickBangumiName({ title: 'ドラえもん' }, [old])).toEqual({
      name_cn: '哆啦A梦',
    });
    expect(pickBangumiName({ title: 'ドラえもん (2005)' }, [old, now])).toEqual(
      { id: 2, name_cn: '哆啦A梦' }
    );
  });

  it('只有別季對得上：借中文名補上第幾季，不給編號', () => {
    const hits = [
      hit(1, 'ちびゴジラの逆襲', '小哥斯拉的逆袭', 2023),
      hit(2, 'ちびゴジラの逆襲 第2期', '小哥斯拉的逆袭 第二季', 2024),
      hit(3, 'ちびゴジラの逆襲 第11期', '小哥斯拉的逆袭 第十一季', 2025),
    ];
    expect(
      pickBangumiName({ title: 'ちびゴジラの逆襲 シーズン4', year: 2026 }, hits)
    ).toEqual({ name_cn: '小哥斯拉的逆袭 第四季' });
    expect(
      pickBangumiName({ title: 'ちびゴジラの逆襲 シーズン4', year: 2026 }, [
        hit(2, 'ちびゴジラの逆襲 第2期', '小哥斯拉的逆袭 S2', 2024),
      ])
    ).toBeNull();
  });

  it('同一年有好幾幕，分不出是哪一幕就留原名', () => {
    const title = 'ガールズ＆パンツァー もっとらぶらぶ作戦です！';
    const hits = [2, 3, 4].map((no) =>
      hit(no, `${title} 第${no}幕`, `少女与战车 第${no}幕`, 2026)
    );
    expect(pickBangumiName({ title, year: 2026 }, hits)).toBeNull();
  });

  it('迷你動畫不會配成本篇', () => {
    const hits = [
      hit(1, 'ホタルの嫁入り', '萤火虫的出嫁', 2026),
      hit(
        2,
        'ミニアニメ「ホタルの嫁入り」ちょいたし',
        '萤火虫的出嫁 迷你动画',
        2026
      ),
    ];
    expect(
      pickBangumiName({ title: 'ホタルの嫁入り ちょいたし', year: 2026 }, hits)
    ).toEqual({ name_cn: '萤火虫的出嫁 迷你动画' });
  });

  it('名字後面的數字不同就是另一部，不借中文名', () => {
    expect(
      pickBangumiName({ title: 'ぷにるんず ぷに４', year: 2026 }, [
        hit(1, 'ぷにるんず ぷに３', '噗尼露 3', 2025),
      ])
    ).toBeNull();
  });

  it.each([
    [
      '凶乱令嬢ニア・リストン',
      '凶乱令嬢ニア・リストン 病弱令嬢に転生した神殺しの武人',
    ],
    ['付与魔術師は謳歌する。　～俺は武器だけじゃない～', '付与魔術師は謳歌する。'],
  ])('只差有沒有寫副標的，只借中文名：%s', (title, name) => {
    expect(
      pickBangumiName({ title, year: 2026 }, [hit(7, name, '中文名', 2026)])
    ).toEqual({ name_cn: '中文名' });
  });
});

describe('問 Bangumi', () => {
  const reply = (data: unknown[]) => ({ ok: true, json: async () => ({ data }) });

  beforeEach(() => {
    mockFetch.mockReset();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('同一部只問一次，之後直接用記著的', async () => {
    mockFetch.mockResolvedValue(
      reply([hit(1, 'リラックマ', '轻松熊', 2026)])
    );
    const film = { title: 'リラックマ', year: 2026 };
    const name = { id: 1, name_cn: '轻松熊' };
    expect(await findBangumiNames([film, film])).toEqual([name, name]);
    expect(await findBangumiNames([film])).toEqual([name]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('好幾個人同時問，加起來一次也只問三部', async () => {
    let waiting: (() => void)[] = [];
    mockFetch.mockImplementation(
      () =>
        new Promise((resolve) => waiting.push(() => resolve(reply([]))))
    );
    const ask = (who: string) =>
      findBangumiNames([1, 2, 3, 4].map((no) => ({ title: `${who}${no}` })));
    const all = Promise.all([ask('甲'), ask('乙')]);
    const asked = [];
    while (mockFetch.mock.calls.length < 8) {
      for (let step = 0; step < 20; step += 1) await Promise.resolve();
      asked.push(waiting.length);
      waiting.forEach((go) => go());
      waiting = [];
    }
    await all;
    expect(asked).toEqual([3, 3, 2]);
  });

  it('一部連不上不影響其他部，也不會記成沒有', async () => {
    const films = [
      { title: 'サザエさん', year: 1969 },
      { title: 'コウペンちゃん', year: 2025 },
    ];
    mockFetch.mockImplementation(async (_, { body }) =>
      body.keyword === 'サザエさん'
        ? { ok: false, status: 429 }
        : reply([hit(2, 'コウペンちゃん', '正能量企鹅', 2025)])
    );
    expect(await findBangumiNames(films)).toEqual([
      null,
      { id: 2, name_cn: '正能量企鹅' },
    ]);

    mockFetch.mockResolvedValue(
      reply([hit(1, 'サザエさん', '海螺小姐', 1969)])
    );
    expect(await findBangumiNames(films.slice(0, 1))).toEqual([
      { id: 1, name_cn: '海螺小姐' },
    ]);
  });
});
