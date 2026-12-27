import { selectTVSearchSources } from './tv-search';
import type { SearchResult } from './types';

it('同一個來源的國語版另外列出來，排在要找的後面', () => {
  const list = [
    ['a', '爱宠大机密(普通话版)', '2016'],
    ['a', '爱宠大机密', '2016'],
    ['b', '爱宠大机密国语', '2016'],
    ['c', '爱宠大机密国语', '2019'],
    ['a', '爱宠大机密', '2016'],
  ].map(
    ([source, title, year], id) =>
      ({ source, title, year, id: String(id) } as SearchResult)
  );
  expect(
    selectTVSearchSources(list, { title: '爱宠大机密', year: '2016' }).map(
      ({ id }) => id
    )
  ).toEqual(['1', '0', '2']);
});

it('電影在同一站有兩筆同名的都留著，常是兩種配音；影集一站一個', () => {
  const find = (type_name: string) =>
    selectTVSearchSources(
      ['1', '2'].map(
        (id) =>
          ({
            source: 'a',
            title: '寻梦环游记',
            year: '2017',
            id,
            type_name,
          } as SearchResult)
      ),
      { title: '寻梦环游记', year: '2017' }
    ).length;
  expect(find('动漫电影')).toBe(2);
  expect(find('国产剧')).toBe(1);
});

it('第幾季的寫法不同也是同一部，別季不是', () => {
  const list = ['武动乾坤第七季', '武动乾坤 第7季', '武动乾坤 第六季'].map(
    (title, index) => ({ title, source: `s${index}`, year: '' } as SearchResult)
  );
  expect(
    selectTVSearchSources(list, { title: '武动乾坤 第7季' }).map(
      ({ source }) => source
    )
  ).toEqual(['s0', 's1']);
});
