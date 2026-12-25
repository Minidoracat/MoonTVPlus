import type { MovieRequest, SearchResult } from '@/lib/types';

import { type Found, findOnSite, requestName, watchTarget } from './match';

const film = (item: Partial<Found>): Found => ({
  id: 1,
  media_type: 'movie',
  title: '海边的来信',
  release_date: '2024-05-01',
  ...item,
});
const site = (title: string, year: string) => ({ title, year } as SearchResult);
const same = (text: string) => text;

describe('findOnSite', () => {
  it('年份差一年以內、或來源沒寫年份才算同一部', () => {
    const find = (year: string) =>
      findOnSite(film({}), [site('海边的来信', year)], same);
    expect(find('2025')).toBeDefined();
    expect(find('')).toBeDefined();
    expect(find('unknown')).toBeDefined();
    expect(find('2009')).toBeUndefined();
    expect(
      findOnSite(film({}), [site('海边的来信2024', '2024')], same)
    ).toBeDefined();
  });

  it('繁簡、空白和標點不同也對得到，片名只有開頭一樣的不算', () => {
    const toSimplified = (text: string) =>
      text.replace('邊', '边').replace('來', '来');
    expect(
      findOnSite(film({}), [site('海邊的 來信！', '2024')], toSimplified)
    ).toBeDefined();
    expect(
      findOnSite(film({}), [site('海边的来信第二季', '2024')], same)
    ).toBeUndefined();
  });

  it('劇集：先挑片名一樣的，後面幾季年份比較晚也算', () => {
    const show = film({
      media_type: 'tv',
      title: undefined,
      release_date: undefined,
      name: '海风旅社',
      first_air_date: '2020-01-01',
    });
    const second = site('海风旅社第二季', '2023');
    const first = site('海风旅社', '2020');
    expect(findOnSite(show, [second, first], same)).toBe(first);
    expect(findOnSite(show, [second], same)).toBe(second);
    expect(
      findOnSite(show, [site('海风旅社外传', '2021')], same)
    ).toBeUndefined();
  });
});

describe('已加入的求片', () => {
  const request = {
    title: '海风旅社 第 2 季',
    season: 2,
    year: '2020',
    mediaType: 'tv',
  } as MovieRequest;

  it('沒有記來源就照片名找，季的寫法跟來源一樣', () => {
    expect(requestName(request)).toBe('海风旅社');
    expect(watchTarget(request)).toMatchObject({
      title: '海风旅社 第二季',
      year: undefined,
    });
    expect(
      watchTarget({ ...request, title: '海风旅社 第 1 季', season: 1 })
    ).toMatchObject({ title: '海风旅社', year: '2020' });
  });

  it('季有自己名字的，片名照舊', () => {
    const named = { ...request, title: '鬼灭之刃 锻刀村篇', season: 4 };
    expect(requestName(named)).toBe('鬼灭之刃 锻刀村篇');
    expect(watchTarget(named).title).toBe('鬼灭之刃 锻刀村篇');
  });
});
