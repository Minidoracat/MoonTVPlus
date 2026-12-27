import { castUrl, isCastOrder } from './tv-cast';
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

interface Sent {
  id?: string;
  cast?: string;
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
  expect(await castToTV('me', 'tv2', { id: 'a' })).toMatchObject({ status: 'playing' });
  expect(await castToTV('other', 'tv1', { id: 'b' })).toEqual({ status: 'missing' });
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
  expect(await castToTV('me', 'tv1', { id: 'a' })).toEqual({ status: 'waiting' });
  await castToTV('me', 'tv1', { id: 'b' });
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
  await castToTV('me', 'tv1', { id: 'x' });
  const gone = connect(noReply);
  registerCastTV(gone, me, {});
  expect(await castToTV('me', 'tv1', { id: 'a' })).toEqual({ status: 'waiting' });
  jest.setSystemTime(Date.now() + 60_001);
  const late = connect(ok);
  registerCastTV(late, me, {});
  expect(late.got).toEqual([]);
});

test('沒等到回覆，重新連上再送同一個代號；舊連線斷掉不影響新的', async () => {
  const dead = connect(noReply);
  registerCastTV(dead, me, {});
  expect(await castToTV('me', 'tv1', { id: 'a' })).toEqual({ status: 'waiting' });
  const back = connect(ok);
  registerCastTV(back, me, {});
  dead.drop();
  expect(back.got).toEqual(['a']);
  // 連上了不算送到，要電視回答這一次才算
  expect(listCastTVs('me', alive)[0]).toMatchObject({ online: true, last: undefined });
  await Promise.resolve();
  expect(listCastTVs('me', alive)[0].last).toEqual({ id: 'a', status: 'playing' });
  // 登出的從名單拿掉
  expect(listCastTVs('me', new Set())).toEqual([]);
  expect(await castToTV('me', 'tv1', { id: 'b' })).toEqual({ status: 'missing' });
});

const film = (id: string, at: number) => ({ id, at });
const seen = () => listCastTVs('me', alive)[0];

test('手機看到的是電視最後說的，停了還知道停在哪', async () => {
  const tv = connect(({ id }) => {
    tv.tell(film(id ?? '', 0));
    return ok();
  });
  registerCastTV(tv, me, { now: null });
  expect(seen().now).toBeNull();
  // 送到的那一刻，回答裡就已經是新的狀態
  expect(await castToTV('me', 'tv1', { id: 'a' })).toMatchObject({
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
  const first = castToTV('me', 'tv1', { id: 'a' });
  const second = castToTV('me', 'tv1', { id: 'b' });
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
  expect(await castToTV('me', 'tv1', next)).toEqual({ status: 'offline' });
  tv.drop();
  expect(await castToTV('me', 'tv1', next)).toEqual({ status: 'offline' });
  const back = connect(ok);
  registerCastTV(back, me, {});
  expect(back.got).toEqual([]);
});

test('遙控只送到自己的電視，電視說不行就告訴手機', async () => {
  const tv = connect(({ cast }) =>
    cast === 'a' ? ok() : { success: false, error: '沒在播' }
  );
  registerCastTV(tv, me, { now: film('a', 10) });
  expect(await controlTV('other', 'tv1', 'a', { at: 5 })).toEqual({ status: 'offline' });
  expect(tv.got).toEqual([]);
  expect(await controlTV('me', 'tv1', 'a', { at: 5 })).toMatchObject({
    status: 'ok',
    tv: { now: film('a', 10) },
  });
  expect(await controlTV('me', 'tv1', 'z', { at: 5 })).toMatchObject({
    status: 'failed',
    error: '沒在播',
  });
  tv.drop();
  expect(await controlTV('me', 'tv1', 'a', { at: 5 })).toEqual({ status: 'offline' });
});

test('遙控的值要在範圍裡', () => {
  expect(isCastOrder({ paused: true, at: 0, speed: 1.5, volume: 0, quality: -1 })).toBe(true);
  for (const bad of [null, [], {}, { at: -1 }, { at: '5' }, { at: NaN }, { volume: 2 }, { stop: 1 }, { constructor: 1 }]) {
    expect(isCastOrder(bad)).toBe(false);
  }
});
