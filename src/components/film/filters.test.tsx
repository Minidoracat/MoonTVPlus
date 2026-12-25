import { getInterfaceConverter } from '@/lib/opencc-client';

import { FILTERS } from '@/components/film/filters';

it('篩選字主機就寫好繁體，瀏覽器不用再改；送給豆瓣的值還是簡體', async () => {
  const convert = await getInterfaceConverter('traditional');
  const labels = Object.values(FILTERS)
    .flatMap(({ only, groups }) => [...(only ? [only] : []), ...groups])
    .flatMap(({ name, options }) => [name, ...options.map((o) => o.label)]);
  expect(labels.filter((label) => convert?.(label) !== label)).toEqual([]);
  expect(FILTERS.movie.groups[0].options[0]).toEqual({
    value: '喜剧',
    label: '喜劇',
  });
});
