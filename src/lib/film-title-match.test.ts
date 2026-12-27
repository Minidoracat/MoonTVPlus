import { closeness, otherDubs, sameTitles } from './film-title-match';

const same = (found: string[], wanted: string, year?: string) =>
  sameTitles(
    found.map((title) => ({ title, year })),
    { title: wanted, year }
  ).map(({ title }) => title);

it('配音版要同一年、片名只差配音；別部片不會混進來', () => {
  const find = (wanted: string) =>
    otherDubs(
      [
        { title: '爱宠大机密', year: '2016' },
        { title: '爱宠大机密国语', year: '2016' },
        { title: '爱宠大机密(普通话版)', year: '2016' },
        { title: '爱宠大机密2国语', year: '2016' },
        { title: '爱宠大机密国语', year: '2019' },
        { title: '爱宠大机密国语', year: '' },
        { title: '[电影解说]爱宠大机密国语', year: '2016' },
      ],
      { title: wanted, year: '2016' }
    ).map(({ title }) => title);
  expect(find('爱宠大机密')).toEqual([
    '爱宠大机密国语',
    '爱宠大机密(普通话版)',
  ]);
  expect(find('爱宠大机密国语')).toEqual([
    '爱宠大机密',
    '爱宠大机密国语',
    '爱宠大机密(普通话版)',
  ]);
});

describe('從搜到的挑同一部', () => {
  it('沒有漢字的片名不會把別部當成同一部', () => {
    expect(same(['ゆるゆる図鑑', 'リラックマ'], 'ぷにるんず')).toEqual([]);
    expect(same(['리락쿠마'], 'リラックマ')).toEqual([]);
    expect(same(['！！！', '？？？'], '…')).toEqual([]);
  });

  it('中文名後面多寫原文的，算同一部', () => {
    const both = ['对比的我和你', '对比的我和你 コントラスト'];
    both.forEach((wanted) => expect(same(both, wanted)).toEqual(both));
    expect(same(['名探偵コナン'], '名探偵プリキュア！')).toEqual([]);
    expect(same(['2'], 'ゲルぴよ 2')).toEqual([]);
  });

  it('只差有沒有寫第一季的，兩邊都寫明同一年才算', () => {
    const found = [
      { title: '小小世界', year: '2022' },
      { title: '小小世界', year: '' },
      { title: '小小世界', year: 'unknown' },
    ];
    const pick = (year?: string) =>
      sameTitles(found, { title: '小小世界 第一季', year });
    expect(pick('2022')).toEqual([found[0]]);
    ['2020', '', 'unknown', undefined].forEach((year) =>
      expect(pick(year)).toEqual([])
    );
  });

  it('片名一樣的優先，不混進別的寫法', () => {
    expect(
      same(['武动乾坤 第七季', '武动乾坤第7季'], '武动乾坤 第7季')
    ).toEqual(['武动乾坤第7季']);
  });

  it.each([
    ['武动乾坤 第7季', '武动乾坤 第七季'],
    ['千岁同学 第2部分', '千岁同学Part 2'],
    ['夜樱家的大作战 第二季 第2部分', '夜樱家的大作战 第二季 Part 2'],
    ['青春共体 第一季', '青春共体'],
  ])('《%s》和《%s》是同一部', (wanted, found) => {
    expect(same([found], wanted, '2026')).toEqual([found]);
  });

  it.each([
    ['夜樱家的大作战 第二季 第2部分', '夜樱家的大作战 第二季'],
    ['光阴之外 第二季', '光阴之外'],
    ['镇魂街 第十一季', '镇魂街 第一季'],
    ['流浪地球 第二季', '流浪地球2'],
    ['千岁同学 第2部分', '千岁同学 第2季'],
  ])('《%s》和《%s》不是同一部', (wanted, found) => {
    expect(same([found], wanted, '2026')).toEqual([]);
  });
});

describe('名字很像', () => {
  const wanted = { title: '猫猫的呢喃 第三季', year: '2026' };

  it('譯名不同、同一年的，問是不是這部', () => {
    const found = { title: '药屋少女的呢喃第三季', year: '2026' };
    expect(closeness(found, wanted).near).toBe(true);
  });

  it.each([
    ['只有季數一樣', '家族计划第三季', '2026'],
    ['別季', '药屋少女的呢喃第二季', '2026'],
    ['別年', '药屋少女的呢喃第三季', '2025'],
    ['不知道哪一年', '药屋少女的呢喃第三季', undefined],
  ])('%s的不問', (_, title, year) => {
    expect(closeness({ title, year }, wanted).near).toBe(false);
  });

  it.each([
    ['只有兩個字碰巧一樣', '夺命魂环车', '魂环'],
    ['第幾部分不同', '星球大战 Part 1', '星球大战 第2部分'],
  ])('%s的不問', (_, title, asked) => {
    const year = '2026';
    expect(closeness({ title, year }, { title: asked, year }).near).toBe(false);
  });

  it.each([
    ['迪士尼 扭曲仙境 EPISODE of SAVANACLAW 第二季', '扭曲仙境第二季', true],
    ['哆啦A梦', '哆啦A梦2005', true],
    ['迪士尼 扭曲仙境 EPISODE of SAVANACLAW 第二季', '扭曲仙境第一季', false],
    ['LoveLive! 虹咲学园学园偶像同好会', 'Love', false],
  ])('《%s》整個包著《%s》：%s', (title, found, near) => {
    const year = '2026';
    expect(closeness({ title: found, year }, { title, year }).near).toBe(near);
  });

  it.each([
    ['武神主宰 大威篇', '武神主宰', 720, true],
    ['小哥斯拉的逆袭 第四季', '小哥斯拉的逆袭', 122, true],
    ['光阴之外2', '光阴之外', 53, true],
    ['侦探已经死了 第二季', '侦探已经死了', 12, false],
    ['机动战士高达 水星的魔女', '机动战士高达', 43, false],
    ['武神主宰 大威篇', '武神主宰 第一季', 60, false],
    ['武神主宰 大威篇', '武神', 56, false],
  ])(
    '找《%s》，來源有 2020 年的《%s》%i 集：%s',
    (title, name, episodes, whole) => {
      const found = { title: name, year: '2020', episodes };
      const { near, ...rest } = closeness(found, { title, year: '2026' });
      expect([near, rest.whole]).toEqual([whole, whole]);
    }
  );

  it('越像的排越前面，同一年的先', () => {
    const best = [
      { title: '机长小姐，请在我心上降落', year: '2026' },
      { title: '光阴里的故事' },
      { title: '光阴之外', year: '2025' },
      { title: '光阴之外 特别篇', year: '2026' },
    ]
      .map((film) => ({
        title: film.title,
        ...closeness(film, { title: '光阴之外2', year: '2026' }),
      }))
      .sort((a, b) => b.score - a.score)
      .map(({ title }) => title);
    expect(best).toEqual([
      '光阴之外 特别篇',
      '光阴之外',
      '光阴里的故事',
      '机长小姐，请在我心上降落',
    ]);
  });
});
