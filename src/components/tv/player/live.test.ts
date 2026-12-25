import {
  ALL,
  channelsIn,
  COMMON,
  groupsOf,
  LiveChannel,
  pickCommon,
  upcoming,
} from './live';

jest.mock('@/lib/db.client', () => ({}));

const channel = (number: number, name: string, group: string): LiveChannel => ({
  id: `c${number}`,
  tvgId: name,
  name,
  group,
  url: '',
  number,
});
const channels = [
  channel(1, '港都新聞', '新聞'),
  channel(2, '山城電影', '電影'),
  // 分類剛好也叫「常用」
  channel(3, '海邊體育', '常用'),
];

describe('常用頻道', () => {
  const favorites = {
    'live_a+live_c3': { origin: 'live', save_time: 1 },
    'live_b+live_c9': { origin: 'live', save_time: 2 },
    'vod+7': { origin: 'vod', save_time: 3 },
  };

  it('只收這個來源的台，收藏在前，同一台不重複', () => {
    const marks = pickCommon(
      'a',
      favorites,
      { 'live_a+live_c2': { origin: 'live', save_time: 5 } },
      ['live_a+live_c3', 'live_a+live_c1']
    );
    expect(Array.from(marks)).toEqual([
      ['c3', '收藏'],
      ['c1', '最近看的'],
      ['c2', '最近看的'],
    ]);
  });

  it('台號順序照來源，不照收藏先後；來源自己的「常用」分類分得開', () => {
    const marks = new Map([
      ['c3', '收藏'],
      ['c1', '最近看的'],
    ]);
    expect(groupsOf(channels, marks).map(({ count }) => count)).toEqual([
      2, 3, 1, 1, 1,
    ]);
    const ids = (group: string, query?: string) =>
      channelsIn(channels, marks, group, query).map(({ id }) => id);
    expect(ids(COMMON)).toEqual(['c1', 'c3']);
    expect(ids('常用')).toEqual(['c3']);
    expect(ids(ALL)).toHaveLength(3);
    // 找頻道不受目前分類限制
    expect(ids(COMMON, ' 電影 ')).toEqual(['c2']);
  });
});

describe('節目表', () => {
  const at = (hour: number) =>
    `202501${hour < 24 ? '01' : '02'}${`${hour % 24}`.padStart(
      2,
      '0'
    )}0000 +0000`;
  const now = Date.UTC(2025, 0, 1, 21, 30);

  it('從現在這一節開始，播完的不列，跨日照時間排', () => {
    const rows = upcoming(
      [
        { start: at(24), end: at(26), title: '深夜' },
        { start: at(19), end: at(21), title: '播完了' },
        { start: at(21), end: at(22), title: '正在播' },
        { start: at(21), end: at(22), title: '重複的一節' },
        { start: at(22), end: at(24), title: '下一節' },
      ],
      now
    );
    expect(rows.map(({ title, on }) => [title, on])).toEqual([
      ['正在播', true],
      ['下一節', false],
      ['深夜', false],
    ]);
  });
});
