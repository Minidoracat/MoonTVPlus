import {
  type LiveChannel,
  clock,
  lineName,
  mergeChannels,
  minutes,
  played,
  seconds,
  showAt,
  speed,
  toShows,
} from './channels';

const channel = (id: string, name: string, group: string, logo = '') =>
  ({ id, tvgId: id, name, group, logo, url: `u-${id}` } as LiveChannel);

describe('mergeChannels', () => {
  it('同一組同名（不分大小寫、前後空白）合成一台，台標用找得到的那張', () => {
    const items = mergeChannels([
      channel('a', 'News 1', '新聞'),
      channel('b', '電影台', '電影'),
      channel('c', ' news 1', '新聞', 'logo.png'),
      channel('d', 'News 1', '電影'),
    ]);
    expect(items.map((item) => item.channels.map(({ id }) => id))).toEqual([
      ['a', 'c'],
      ['b'],
      ['d'],
    ]);
    expect(items[0].logo).toBe('logo.png');
  });
});

describe('節目', () => {
  const at = (time: string) =>
    new Date(`2026-08-01T${time}:00+08:00`).getTime();
  const shows = toShows([
    {
      start: '20260801210000 +0800',
      end: '20260801220000 +0800',
      title: '電影',
    },
    { start: '看不懂', end: '20260801220000 +0800', title: '壞資料' },
    {
      start: '20260801200000 +0800',
      end: '20260801210000 +0800',
      title: '晚間新聞',
    },
    {
      start: '20260801190000 +0800',
      end: '20260801230000 +0800',
      title: '整晚特別節目',
    },
  ]);

  it('照時間排好，時間看不懂的拿掉', () => {
    expect(shows.map(({ title }) => title)).toEqual([
      '整晚特別節目',
      '晚間新聞',
      '電影',
    ]);
  });

  it('重疊時取比較短的；剛好整點算下一個節目；沒有節目就是空的', () => {
    expect(showAt(shows, at('20:18'))?.title).toBe('晚間新聞');
    expect(showAt(shows, at('21:00'))?.title).toBe('電影');
    expect(showAt(shows, at('22:30'))?.title).toBe('整晚特別節目');
    expect(showAt(shows, at('23:00'))).toBeUndefined();
  });

  it('播到哪、還有幾分鐘', () => {
    const show = shows[1];
    expect(played(show, at('20:15'))).toBe(0.25);
    expect(minutes(show.end - at('20:18'))).toBe(42);
    expect(minutes(5000)).toBe(1);
  });
});

it('時刻補零、半夜是 00', () => {
  expect(clock(new Date(2026, 7, 1, 0, 5).getTime())).toBe('00:05');
});

it('線路名稱、幾秒、每秒多少', () => {
  expect([lineName(0), lineName(9), lineName(10)]).toEqual([
    '線路一',
    '線路十',
    '線路11',
  ]);
  expect([seconds(420), seconds(20)]).toEqual(['0.4 秒', '0.1 秒']);
  expect([speed(3277), speed(512.4), speed()]).toEqual([
    '每秒 3.2 MB',
    '每秒 512 KB',
    '',
  ]);
});
