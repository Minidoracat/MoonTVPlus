import { filmRef, findSaved, matchTmdb } from './film';

const saved = [
  { key: 'lib+a+1', title: '夜航燈塔', year: '2026', search_title: '' },
  { key: 'douban+35', title: '海邊的鋼琴', year: '1998', search_title: '' },
  { key: 'site+9', title: '另一個名字', year: '', search_title: '星海 列車' },
];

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
  expect(findSaved(saved, { title: '星海列車', year: '2025' })?.key).toBe(
    'site+9'
  );
});
