import { syncServerNames } from './openlist-names';

/** [路徑裡現在用的名稱, 欄位裡填的名稱] */
const run = (servers: [string, string][], paths: string[]) => {
  const { servers: synced, ...rest } = syncServerNames({
    servers: servers.map(([was, name]) => ({ was, name })),
    folders: paths,
    offline: paths[0],
    rules: paths.map((path) => ({ path })),
  });
  expect(rest.offline).toBe(rest.folders[0]);
  expect(rest.rules.map(({ path }) => path)).toEqual(rest.folders);
  return [synced.map(({ was }) => was), rest.folders];
};

test('改名後，影片資料夾、離線下載和規則的路徑都換成新名稱', () => {
  expect(run([['a', ' b ']], ['a@/movies', '/movies', '/a@/x'])).toEqual([
    ['b'],
    ['b@/movies', '/movies', '/a@/x'],
  ]);
});

test('兩台互換名稱、一台接著用另一台讓出來的名稱，都不會指錯台', () => {
  expect(
    run(
      [
        ['a', 'b'],
        ['b', 'a'],
      ],
      ['a@/1', 'b@/2']
    )
  ).toEqual([
    ['b', 'a'],
    ['b@/1', 'a@/2'],
  ]);
  expect(
    run(
      [
        ['a', 'b'],
        ['b', 'c'],
      ],
      ['a@/1', 'b@/2']
    )
  ).toEqual([
    ['b', 'c'],
    ['b@/1', 'c@/2'],
  ]);
});

test('名稱還不能用的先不換，擋住別台的也一起留著', () => {
  expect(
    run(
      [
        ['a', 'b'],
        ['b', 'b'],
        ['c', 'a'],
        ['d', ''],
        ['e', 'x@y'],
        ['f', '主源'],
      ],
      ['a@/1', 'b@/2', 'c@/3', 'd@/4', 'e@/5', 'f@/6']
    )
  ).toEqual([
    ['a', 'b', 'c', 'd', 'e', 'f'],
    ['a@/1', 'b@/2', 'c@/3', 'd@/4', 'e@/5', 'f@/6'],
  ]);
});

test('新加的一台填好名稱就能選，不會動到別的路徑', () => {
  expect(run([['', 'new']], ['@/1', '/2'])).toEqual([['new'], ['@/1', '/2']]);
});
