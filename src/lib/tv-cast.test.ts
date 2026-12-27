import { castUrl } from './tv-cast';
import { castToTV, listCastTVs, registerCastTV } from './tv-cast-hub';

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

/** 假的 Socket.IO 連線：reply 決定電視回什麼，丟例外就是沒回 */
const connect = (reply: () => unknown) => {
  const got: string[] = [];
  let drop = () => undefined as void;
  return {
    got,
    drop: () => drop(),
    once: (_event: string, run: () => void) => {
      drop = run;
    },
    timeout: () => ({
      emitWithAck: async (_event: string, media: { id: string }) => {
        got.push(media.id);
        return reply();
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
  expect(await castToTV('me', 'tv2', { id: 'a' })).toEqual({ status: 'playing' });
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
