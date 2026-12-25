import { fixedFilm, fixKey } from './useTitleFix';

it('小雅的片照播放頁讀的那個代號', () => {
  expect(fixKey({ title: '星海', source: 'xiaoya', id: 'a/b' })).toBe(
    'xiaoya_a/b'
  );
});

it('照片名找的片換過之後播換過的那部；有來源的還是原本那個檔案', () => {
  const fix = { title: '星海二', releaseDate: '2020-01-02', seasonNumber: 2 };
  const film = { title: '星海', type: 'tv', year: '2026' };
  expect(fixedFilm(film, fix)).toEqual({
    title: '星海二',
    type: 'tv',
    year: '2020',
    season: 2,
  });
  expect(fixedFilm(film, null)).toBeUndefined();
  expect(fixedFilm({ ...film, source: 'a', id: '1' }, fix)).toBeUndefined();
  const sample = { source: 'a', id: '1', source_name: '甲' };
  expect(fixedFilm({ ...film, sample }, fix)).toBeUndefined();
});

it('沒有編號的片，同名但類型或年份不同的不會一起被改到', () => {
  const films = [
    { title: '星海', type: 'tv', year: '2026' },
    { title: '星海', type: 'movie', year: '2026' },
    { title: '星海', type: 'tv', year: '1998' },
    { title: '星海' },
  ];
  expect(new Set(films.map(fixKey)).size).toBe(films.length);
  // 片單給空字串和沒給是一樣的意思
  expect(fixKey({ title: '星海', type: '' })).toBe(fixKey({ title: '星海' }));
});

it('TMDB 同一個號碼的電影、劇集和每一季分開改', () => {
  const film = { title: '星海', tmdbId: 7 };
  const keys = [
    { ...film, type: 'movie' },
    { ...film, type: 'tv' },
    { ...film, type: 'tv', season: 2 },
  ].map(fixKey);
  expect(keys).toEqual(['tmdb_movie-7', 'tmdb_tv-7', 'tmdb_tv-7-2']);
});
