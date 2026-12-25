import {
  filmRef,
  findSaved,
  likelyHits,
  matchTmdb,
  savedFilm,
  splitKey,
} from './film';

const saved = [
  { key: 'lib+a+1', title: '夜航燈塔', year: '2026', total_episodes: 12 },
  { key: 'douban+35', title: '海邊的鋼琴', year: '1998', total_episodes: 1 },
];

it('代號裡的加號要留著；沒有加號的不是紀錄的 key', () => {
  expect(splitKey('lib+a+1')).toEqual({ source: 'lib', id: 'a+1' });
  expect(splitKey('lib').id).toBe('');
});

it('在 TMDB 只認片名、類型、年份都對得上的', () => {
  const hits = [
    { id: 1, media_type: 'movie', title: '夜航燈塔', release_date: '2018-1-1' },
    {
      id: 2,
      media_type: 'tv',
      name: '夜航燈塔',
      first_air_date: '2022-10-03',
    },
  ];
  const find = (film: object) =>
    matchTmdb(hits, { titles: ['夜航 燈塔'], ...film })?.id;
  expect(find({ type: 'tv', year: '2023' })).toBe(2);
  expect(find({ year: '2018' })).toBe(1);
  expect(find({ type: 'tv', year: '2026' })).toBeUndefined();
  // 第四季的年份比第一季晚
  expect(find({ type: 'tv', year: '2026', season: 4 })).toBe(2);
  expect(find({ titles: ['燈塔'] })).toBeUndefined();
});

it('標點不同的是兩部，標點也一樣的優先', () => {
  const hits = [
    { id: 1, media_type: 'movie', title: 'I.T.', release_date: '2016-09-23' },
    { id: 2, media_type: 'movie', title: 'It', release_date: '2017-09-06' },
  ];
  const find = (title: string) =>
    matchTmdb(hits, { titles: [title], year: '2017' })?.id;
  expect(find('It')).toBe(2);
  expect(find('I.T.')).toBe(1);
  expect(find('It!')).toBe(1);
});

it('只知道片名時，片名一樣的優先；都不一樣又對不上年份的不算', () => {
  const movie = {
    id: 1,
    media_type: 'movie',
    title: '你的名字。',
    release_date: '2016-08-26',
  };
  const other = {
    id: 2,
    media_type: 'tv',
    name: '你的名字我的姓氏',
    first_air_date: '2021-05-01',
  };
  const find = (hits: (typeof movie | typeof other)[], ...film: string[]) =>
    likelyHits(hits, film[0], film[1]).map(({ id }) => id);
  expect(find([other, movie], '你的名字', '2016')).toEqual([1]);
  expect(find([other], '你的名字', '2016')).toEqual([]);
  expect(find([other], '你的名字', '2021')).toEqual([2]);
  // 不知道年份就沒有根據說它不是
  expect(find([other], '你的名字')).toEqual([2]);
  // 來源的片名多寫了版本
  expect(find([movie], '你的名字 HD國語', '2024')).toEqual([1]);
});

it('第八季比第一季晚好幾年，譯名不同也找得到整部劇', () => {
  const series = {
    id: 1,
    media_type: 'tv',
    name: '权力的游戏',
    first_air_date: '2011-04-17',
  };
  expect(likelyHits([series], '權力的遊戲', '2019', 8)).toEqual([series]);
  expect(likelyHits([series], '權力的遊戲', '2019')).toEqual([]);
  // 比整部劇還早，不會是它的某一季
  expect(likelyHits([series], '權力的遊戲', '2009', 2)).toEqual([]);
  // 早幾年的電影不是哪一季
  const movie = { ...series, media_type: 'movie', name: '权力的游戏：幕后' };
  expect(likelyHits([movie], '權力的遊戲', '2019', 8)).toEqual([]);
});

it('有來源就用來源，沒有就用資料站的編號', () => {
  expect(filmRef({ title: 'x', source: 's', id: '1', doubanId: 2 })).toEqual({
    source: 's',
    id: '1',
  });
  // 豆瓣片單的卡片把豆瓣編號放在 id，但沒有來源
  expect(filmRef({ title: 'x', id: '2', doubanId: 2 })?.source).toBe('douban');
  expect(filmRef({ title: 'x', doubanId: 2, isBangumi: true })?.source).toBe(
    'bangumi'
  );
  expect(filmRef({ title: 'x' })).toBeNull();
});

it('挑了別的來源時，不拿原來那個來源的紀錄', () => {
  const film = { title: '夜航燈塔', year: '2026' };
  expect(findSaved(saved, { ...film, source: 'lib', id: 'a+1' })?.key).toBe(
    'lib+a+1'
  );
  expect(findSaved(saved, { ...film, source: 'other', id: '1' })).toBe(
    undefined
  );
});

it('沒有來源的照片名找，翻拍的不算', () => {
  expect(findSaved(saved, { title: '夜航燈塔', year: '2025' })?.key).toBe(
    'lib+a+1'
  );
  expect(findSaved(saved, { title: '海邊的鋼琴', year: '2024' })).toBe(
    undefined
  );
});

it('同名同年的電影不認成劇集；分國語、粵語好幾個檔的還是電影', () => {
  const movie = { title: '夜航燈塔', year: '2026', type: 'movie' };
  expect(findSaved(saved, movie)).toBeUndefined();
  expect(findSaved(saved, { ...movie, type: 'tv' })?.key).toBe('lib+a+1');
  const files = [{ ...saved[0], total_episodes: 4 }];
  expect(findSaved(files, movie)?.key).toBe('lib+a+1');
});

it.each([
  ['疯狂动物城 国语版', '疯狂动物城', true],
  ['疯狂动物城[国语配音](2016)', '疯狂动物城', true],
  ['星海列車 HD中字', '星海列車', true],
  ['星海列車 2016', '星海列車', true],
  ['星海列車 第一季', '星海列車', true],
  ['星海列車第2季 粵語', '星海列車 第二季', true],
  ['柯南:貝克街的亡靈', '柯南：貝克街的亡靈', true],
  // 搜「甲」去看的別部片，記下來的搜尋字也是「甲」
  ['甲外傳', '甲', false],
  ['甲（劇場版）', '甲', false],
  ['甲 第二季', '甲', false],
  ['甲 第十二季', '甲 第二季', false],
  // 片名裡的數字不是年份
  ['銀翼殺手 2049', '銀翼殺手', false],
  ['2016 國語', '2017 國語', false],
])('存著「%s」，找「%s」', (title, wanted, expected) => {
  const item = {
    key: 'a+1',
    title,
    year: '2016',
    search_title: wanted,
    total_episodes: 1,
  };
  expect(!!findSaved([item], { title: wanted, year: '2016' })).toBe(expected);
});

it('片名一字不差的那筆優先，不管誰比較新', () => {
  const both = [
    { key: 'a+1', title: '星海列車 國語版', year: '', total_episodes: 1 },
    { key: 'b+2', title: '星海列車', year: '', total_episodes: 1 },
  ];
  expect(findSaved(both, { title: '星海列車' })?.key).toBe('b+2');
});

it('TMDB 的電影、劇集、每一季是不同的收藏，換回來還是同一部', () => {
  const film = { title: '星海列車', tmdbId: 7, year: '2016' };
  const movie = { ...film, type: 'movie' };
  const tv = { ...film, type: 'tv' };
  // 片單沒有另外給季數時，季數寫在片名裡
  const second = { ...tv, title: '星海列車 第2季' };
  const ids = [movie, tv, second, { ...tv, season: 3 }].map((item) => {
    const { source, id } = filmRef(item) ?? {};
    return `${source}+${id}`;
  });
  expect(ids).toEqual([
    'tmdb+movie-7',
    'tmdb+tv-7',
    'tmdb+tv-7-2',
    'tmdb+tv-7-3',
  ]);
  // 分不出是電影還是劇集時不給代號，免得認成另一部
  expect(filmRef(film)).toBeNull();

  const items = ids.map((key) => ({ ...film, key, total_episodes: 0 }));
  items.forEach((item) => {
    const back = savedFilm(item.key, item);
    expect(findSaved(items, back)).toBe(item);
    expect(
      findSaved(
        items.filter((other) => other !== item),
        back
      )
    ).toBeUndefined();
  });
});

it('同名同年但資料站編號不同的，是兩部片', () => {
  const film = { title: '海邊的鋼琴', year: '1998' };
  expect(findSaved(saved, { ...film, doubanId: 36 })).toBeUndefined();
  expect(findSaved(saved, film)?.key).toBe('douban+35');
});
