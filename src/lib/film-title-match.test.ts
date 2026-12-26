import { closeness, sameTitles } from './film-title-match';

const same = (found: string[], wanted: string) =>
  sameTitles(
    found.map((title) => ({ title })),
    wanted
  ).map(({ title }) => title);

describe('從搜到的挑同一部', () => {
  it('沒有漢字的片名不會把別部當成同一部', () => {
    expect(same(['ゆるゆる図鑑', 'リラックマ'], 'ぷにるんず')).toEqual([]);
    expect(same(['리락쿠마'], 'リラックマ')).toEqual([]);
    expect(same(['！！！', '？？？'], '…')).toEqual([]);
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
    expect(same([found], wanted)).toEqual([found]);
  });

  it.each([
    ['夜樱家的大作战 第二季 第2部分', '夜樱家的大作战 第二季'],
    ['光阴之外 第二季', '光阴之外'],
    ['镇魂街 第十一季', '镇魂街 第一季'],
    ['流浪地球 第二季', '流浪地球2'],
    ['千岁同学 第2部分', '千岁同学 第2季'],
  ])('《%s》和《%s》不是同一部', (wanted, found) => {
    expect(same([found], wanted)).toEqual([]);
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
