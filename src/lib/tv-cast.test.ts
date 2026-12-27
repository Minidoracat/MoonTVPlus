import { castNexts, castUrl, isCastMedia, isCastOrder } from './tv-cast';
import {
  castToTV,
  controlTV,
  listCastTVs,
  registerCastTV,
} from './tv-cast-hub';

const SITE = 'https://tv.example.com';
const RAW = 'https://cdn.example.net/a/index.m3u8?sign=a%2Bb';

test('電視只拿外面的網址，本站轉送的要拆開', () => {
  expect(castUrl([RAW], SITE)).toBe(RAW);
  expect(castUrl([`/api/proxy-m3u8?url=${encodeURIComponent(RAW)}`], SITE)).toBe(RAW);
  expect(
    castUrl(
      ['/api/openlist/play?folder=a', `${SITE}/api/proxy/vod/m3u8?url=${encodeURIComponent(RAW)}`],
      SITE
    )
  ).toBe(RAW);
});

test('要登入才讀得到的、存在手機裡的不能投', () => {
  expect(
    castUrl([undefined, '/api/netdisk/quark/play?id=1', `blob:${SITE}/x`, ''], SITE)
  ).toBeNull();
  expect(
    castUrl([`/api/proxy-m3u8?url=${encodeURIComponent(`${SITE}/api/admin/config`)}`], SITE)
  ).toBeNull();
});

test('電視自己接的集數：藏起來的跳過，要先解出網址的那集就停', () => {
  const files = ['a.m3u8', 'b.m3u8', 'c.mp4', 'd'].map((name) => `https://cdn.example.net/${name}`);
  const list = [...files, '/api/openlist/play?folder=e', files[0]];
  const nexts = castNexts(list, 0, SITE, (index) => index === 1, (index) => `第 ${index + 1} 集`);
  expect(nexts).toEqual([
    { url: files[2], hls: false, episode: '第 3 集', index: 3 },
    { url: files[3], hls: true, episode: '第 4 集', index: 4 },
  ]);
  expect(castNexts(files, 3, SITE, () => false, String)).toEqual([]);
  // 後面有一集的網址是壞的，前面的照樣排；網址很長就少排幾集
  const broken = [files[0], files[1], '/api/proxy-m3u8?url=https%3A%2F%2F', files[2]];
  expect(castNexts(broken, 0, SITE, () => false, String)).toHaveLength(1);
  const huge = Array(200).fill(`${files[0]}?${'x'.repeat(7000)}`);
  expect(castNexts(huge, 0, SITE, () => false, String)).toHaveLength(71);

  const media = { id: 'a', key: '', source: '', url: RAW, start: 0, record: { title: '片' } };
  const long = castNexts(Array(500).fill(RAW), 0, SITE, () => false, String);
  for (const good of [undefined, [], nexts, long]) {
    expect(isCastMedia({ ...media, nexts: good })).toBe(true);
  }
  const tooMany = Array.from({ length: 201 }, (_, i) => ({ url: RAW, index: i + 2 }));
  for (const bad of ['x', [null], [{ url: '/api/logout', index: 2 }], [{ url: RAW }], [{ url: RAW, index: 0 }], [...nexts].reverse(), tooMany]) {
    expect(isCastMedia({ ...media, nexts: bad })).toBe(false);
  }
});

interface Sent {
  id?: string;
  cast?: string;
  expect?: string;
}
/** 假的 Socket.IO 連線：reply 決定電視回什麼，丟例外就是沒回；tell 是電視回報播到哪 */
const connect = (reply: (sent: Sent) => unknown) => {
  const got: (string | undefined)[] = [];
  let drop = () => undefined as void;
  let tell: (now: unknown) => void = () => undefined;
  return {
    got,
    drop: () => drop(),
    tell: (now: unknown) => tell(now),
    on: (_event: string, run: typeof tell) => {
      tell = run;
    },
    once: (_event: string, run: () => void) => {
      drop = run;
    },
    timeout: () => ({
      emitWithAck: async (_event: string, sent: Sent) => {
        got.push(sent.id ?? sent.cast);
        return reply(sent);
      },
    }),
  };
};
const ok = () => ({ success: true });
const noReply = () => {
  throw new Error('timeout');
};
const me = { username: 'me', tokenId: 'tv1' };
const alive = new Set(['tv1', 'tv2']);
const tvId = (device: string) =>
  listCastTVs('me', alive).find((tv) => tv.device === device)?.id ?? '';
const cast = (media: object, over?: string) =>
  castToTV(tvId('tv1'), { by: 'me', ...media }, over);

beforeEach(() => {
  jest.useFakeTimers();
  delete (globalThis as Record<string, unknown>).__moonTvCastHub;
});
afterEach(() => jest.useRealTimers());

test('只送到自己帳號選的那台', async () => {
  const tv1 = connect(ok);
  const tv2 = connect(ok);
  registerCastTV(tv1, me, { name: '客廳' });
  registerCastTV(tv2, { username: 'me', tokenId: 'tv2' }, {});
  expect(await castToTV(tvId('tv2'), { id: 'a', by: 'me' })).toMatchObject({ status: 'playing' });
  // 登入的代號不是手機用的代號
  expect(await castToTV('tv1', { id: 'b', by: 'me' })).toEqual({ status: 'missing' });
  expect([tv1.got, tv2.got]).toEqual([[], ['a']]);
  expect(listCastTVs('other', alive)).toEqual([]);
  // 舊的登入資料沒有代號，認不出是哪一台
  registerCastTV(tv1, { username: 'old' }, {});
  expect(listCastTVs('old', new Set([undefined]))).toEqual([]);
});

test('電視沒開：留 60 秒，只留最後一部，打開就送一次', async () => {
  const old = connect(ok);
  registerCastTV(old, me, {});
  old.drop();
  expect(listCastTVs('me', alive)[0].online).toBe(false);
  expect(await cast({ id: 'a' })).toEqual({ status: 'waiting' });
  await cast({ id: 'b' });
  jest.setSystemTime(Date.now() + 59_000);
  const back = connect(ok);
  registerCastTV(back, me, {});
  await Promise.resolve();
  expect(back.got).toEqual(['b']);
  back.drop();
  const again = connect(ok);
  registerCastTV(again, me, {});
  expect(again.got).toEqual([]);
});

test('超過 60 秒就不送了', async () => {
  registerCastTV(connect(ok), me, {});
  await cast({ id: 'x' });
  const gone = connect(noReply);
  registerCastTV(gone, me, {});
  expect(await cast({ id: 'a' })).toEqual({ status: 'waiting' });
  jest.setSystemTime(Date.now() + 60_001);
  const late = connect(ok);
  registerCastTV(late, me, {});
  expect(late.got).toEqual([]);
});

test('沒等到回覆，重新連上再送同一個代號；舊連線斷掉不影響新的', async () => {
  const dead = connect(noReply);
  registerCastTV(dead, me, {});
  expect(await cast({ id: 'a' })).toEqual({ status: 'waiting' });
  const back = connect(ok);
  registerCastTV(back, me, {});
  dead.drop();
  expect(back.got).toEqual(['a']);
  // 連上了不算送到，要電視回答這一次才算
  expect(listCastTVs('me', alive)[0]).toMatchObject({ online: true, last: undefined });
  await Promise.resolve();
  expect(listCastTVs('me', alive)[0].last).toEqual({ id: 'a', status: 'playing' });
  // 登出的從名單拿掉
  const id = tvId('tv1');
  expect(listCastTVs('me', new Set())).toEqual([]);
  expect(await castToTV(id, { id: 'b', by: 'me' })).toEqual({ status: 'missing' });
});

const film = (id: string, at: number, key = id) => ({ id, at, key });
const seen = () => listCastTVs('me', alive)[0];

test('手機看到的是電視最後說的，停了還知道停在哪', async () => {
  const tv = connect(({ id }) => {
    tv.tell(film(id ?? '', 0));
    return ok();
  });
  registerCastTV(tv, me, { now: null });
  expect(seen().now).toBeNull();
  // 送到的那一刻，回答裡就已經是新的狀態
  expect(await cast({ id: 'a' })).toMatchObject({
    status: 'playing',
    tv: { now: film('a', 0) },
  });
  tv.tell(film('a', 30));
  jest.setSystemTime(Date.now() + 7_000);
  expect(seen()).toMatchObject({ now: film('a', 30), ago: 7_000 });
  tv.tell(null);
  expect(seen()).toMatchObject({ now: null, ended: film('a', 30) });
});

test('重新連上帶著現在播到哪；舊連線晚到的不算；舊版 App 分得出來', () => {
  const old = connect(ok);
  registerCastTV(old, me, { now: film('a', 10) });
  const back = connect(ok);
  registerCastTV(back, me, { now: film('b', 20), ago: 3_000 });
  old.tell(film('a', 99));
  old.drop();
  expect(seen()).toMatchObject({ online: true, now: film('b', 20), ago: 3_000 });
  registerCastTV(connect(ok), me, { name: '0.3.0' });
  expect(seen().now).toBeUndefined();
});

test('連著投兩部，先投的那個回答晚到也不蓋掉後面的', async () => {
  const answers: ((reply: unknown) => void)[] = [];
  const tv = connect(() => new Promise((resolve) => answers.push(resolve)));
  registerCastTV(tv, me, {});
  const first = cast({ id: 'a' });
  const second = cast({ id: 'b' });
  answers[1](ok());
  expect(await second).toMatchObject({ status: 'playing' });
  answers[0]({ success: false, error: '不行' });
  await first;
  expect(seen().last).toEqual({ id: 'b', status: 'playing' });
});

test('換集只換正在播的：電視不在、沒回應都不留到之後', async () => {
  const tv = connect(noReply);
  registerCastTV(tv, me, {});
  const next = { id: 'b', replaces: 'a' };
  expect(await cast(next)).toEqual({ status: 'offline' });
  tv.drop();
  expect(await cast(next)).toEqual({ status: 'offline' });
  const back = connect(ok);
  registerCastTV(back, me, {});
  expect(back.got).toEqual([]);
});

test('電視在播別的要先問；同一個人投同一部、問過了、接著換集不用問', async () => {
  const tv = connect(ok);
  registerCastTV(tv, me, { shares: true, now: film('a', 10, 'x+1') });
  const busy = { status: 'busy', tv: { now: { id: 'a' } } };
  expect(await cast({ id: 'b', key: 'x+2' })).toMatchObject(busy);
  expect(await cast({ id: 'b', key: 'x+1', by: 'kid' })).toMatchObject(busy);
  // 問的時候電視已經換成別部，要再問一次
  expect(await cast({ id: 'b', key: 'x+2' }, 'z')).toMatchObject(busy);
  expect(tv.got).toEqual([]);
  await cast({ id: 'b', key: 'x+2' }, 'a');
  await cast({ id: 'c', key: 'x+1' });
  await cast({ id: 'd', key: 'x+3', replaces: 'a' });
  // 直接貼網址的沒有 key，分不出是不是同一部
  tv.tell(film('e', 0, ''));
  expect(await cast({ id: 'f', key: '' })).toMatchObject({ status: 'busy' });
  expect(await cast({ id: 'e', key: '' })).toMatchObject({ status: 'playing' });
  expect(tv.got).toEqual(['b', 'c', 'd', 'e']);
});

test('家人投的：電視不在線不留著，App 太舊不送，兩個人同時投只收先到的', async () => {
  const old = connect(ok);
  registerCastTV(old, me, { now: null });
  expect(await cast({ id: 'a', by: 'kid' })).toMatchObject({ status: 'failed' });
  expect(old.got).toEqual([]);
  old.drop();
  expect(await cast({ id: 'a', by: 'kid' })).toEqual({ status: 'offline' });

  const answers: ((reply: unknown) => void)[] = [];
  const tv = connect(() => new Promise((resolve) => answers.push(resolve)));
  registerCastTV(tv, me, { shares: true, now: null });
  expect(tv.got).toEqual([]);
  const first = cast({ id: 'b', by: 'kid' });
  expect(await cast({ id: 'c' })).toMatchObject({ status: 'failed' });
  answers[0](ok());
  expect(await first).toMatchObject({ status: 'playing' });
  expect(tv.got).toEqual(['b']);
});

test('電視收到了但網站還不知道時，送下一部會帶著網站以為的那一次', async () => {
  const sent: unknown[] = [];
  const tv = connect((media) => {
    sent.push(media.expect);
    return ok();
  });
  registerCastTV(tv, me, { now: null });
  await cast({ id: 'a' });
  tv.tell(film('a', 0));
  await cast({ id: 'b' }, 'a');
  expect(sent).toEqual(['', 'a']);
});

test('等電視連回來的時候它播起別的，就不換掉；問過要換的照樣換', async () => {
  registerCastTV(connect(ok), me, { now: film('a', 10) });
  const lose = () => {
    const tv = connect(ok);
    registerCastTV(tv, me, { now: film('a', 10) });
    tv.drop();
  };
  lose();
  expect(await cast({ id: 'b' })).toEqual({ status: 'waiting' });
  const back = connect(ok);
  registerCastTV(back, me, { now: film('a', 20) });
  expect(back.got).toEqual([]);
  expect(seen().last).toMatchObject({ id: 'b', status: 'failed' });

  lose();
  await cast({ id: 'c' }, 'a');
  const again = connect(ok);
  registerCastTV(again, me, { now: film('a', 30) });
  expect(again.got).toEqual(['c']);
});

test('遙控送到選的那台，電視說不行就告訴手機', async () => {
  const tv = connect(({ cast }) =>
    cast === 'a' ? ok() : { success: false, error: '沒在播' }
  );
  registerCastTV(tv, me, { now: film('a', 10) });
  expect(await controlTV(tvId('tv1'), 'a', { at: 5 })).toMatchObject({
    status: 'ok',
    tv: { now: film('a', 10) },
  });
  expect(await controlTV(tvId('tv1'), 'z', { at: 5 })).toMatchObject({
    status: 'failed',
    error: '沒在播',
  });
  tv.drop();
  expect(await controlTV(tvId('tv1'), 'a', { at: 5 })).toEqual({ status: 'offline' });
});

test('遙控的值要在範圍裡', () => {
  expect(isCastOrder({ paused: true, at: 0, speed: 1.5, volume: 0, quality: -1 })).toBe(true);
  expect(isCastOrder({ next: false, at: 5, index: 2 })).toBe(true);
  for (const bad of [null, [], {}, { next: 1 }, { index: 0 }, { at: -1 }, { at: '5' }, { at: NaN }, { volume: 2 }, { stop: 1 }, { constructor: 1 }]) {
    expect(isCastOrder(bad)).toBe(false);
  }
});
