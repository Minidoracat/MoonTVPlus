import { selectTVSearchSources } from './tv-search';
import type { SearchResult } from './types';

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
