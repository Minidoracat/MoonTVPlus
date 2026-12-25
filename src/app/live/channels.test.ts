import {
  type LiveChannel,
  clock,
  fetchGuide,
  HOUR,
  knownShows,
  lineName,
  loadShows,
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

describe('問節目單', () => {
  const midnight = new Date('2026-08-02T00:00:00+08:00').getTime();
  let now: number;
  const reply = (epgUrl: string, programs: unknown[]) => ({
    ok: true,
    json: async () => ({ success: true, data: { epgUrl, programs } }),
  });
  const day = (date: string, title: string) => ({
    start: `${date}000000 +0800`,
    end: `${date}235959 +0800`,
    title,
  });
  const server = jest.fn();
  beforeEach(() => {
    now = midnight - HOUR;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    server.mockReset();
    global.fetch = server;
  });
  afterEach(() => jest.restoreAllMocks());

  it('來源沒設節目表，問過一台就不再問', async () => {
    server.mockResolvedValue(reply('', []));
    await fetchGuide('none', 'a');
    await expect(loadShows('none', 'b')).resolves.toEqual([]);
    expect(server).toHaveBeenCalledTimes(1);
  });

  it('一次好幾台要問，同時最多三台，每一台都會問到', async () => {
    let active = 0;
    let most = 0;
    server.mockImplementation(async () => {
      most = Math.max(most, (active += 1));
      await Promise.resolve();
      active -= 1;
      return reply('x', []);
    });
    await Promise.all('abcdefgh'.split('').map((id) => loadShows('many', id)));
    expect([most, server.mock.calls.length]).toEqual([3, 8]);
  });

  it('過了午夜再問；伺服器還是昨天的，一小時後再問', async () => {
    const title = async () => (await loadShows('day', 'a'))[0].title;
    server.mockResolvedValue(reply('x', [day('20260801', '今天')]));
    expect(await title()).toBe('今天');
    now = midnight - 60000;
    await loadShows('day', 'a');
    expect(server).toHaveBeenCalledTimes(1);

    now = midnight;
    expect(knownShows('day', 'a')).toBeUndefined();
    await loadShows('day', 'a');
    now += HOUR - 1;
    await loadShows('day', 'a');
    expect(server).toHaveBeenCalledTimes(2);

    now += 1;
    server.mockResolvedValue(reply('x', [day('20260802', '明天')]));
    expect(await title()).toBe('明天');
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
