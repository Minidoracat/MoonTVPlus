import { act, renderHook } from '@testing-library/react';

import type { CastMedia, CastNow, CastTV } from '@/lib/tv-cast';

import { findCastTV, useCastTV } from './useCastTV';

interface Call {
  method: string;
  body: Record<string, any>;
  /** 網站回了什麼 */
  reply: (data: object) => Promise<void>;
}

/** 還沒回的請求，先後由測試決定 */
let calls: Call[];

beforeEach(() => {
  calls = [];
  global.fetch = jest.fn(
    (_url, { method, body }: RequestInit) =>
      new Promise((resolve) => {
        calls.push({
          method: String(method),
          body: body ? JSON.parse(String(body)) : {},
          reply: (data) =>
            act(async () => resolve({ json: async () => data } as Response)),
        });
      })
  ) as jest.Mock;
});

const take = (method: string) => {
  const at = calls.findIndex((call) => call.method === method);
  if (at < 0) throw new Error(`沒有送出 ${method}`);
  return calls.splice(at, 1)[0];
};

const playing = (id: string, spot = id): CastNow => ({
  id,
  key: spot,
  title: spot,
  episode: '',
  index: 1,
  at: 600,
  duration: 6000,
  status: 'playing',
  speed: 1,
  volume: 1,
  quality: 0,
  label: '720p',
  qualities: [{ height: 720, label: '720p' }],
});

const tvWith = (now: CastNow | null, more?: Partial<CastTV>): CastTV => ({
  id: 'tv',
  name: '客廳',
  online: true,
  seenAt: 0,
  now,
  ago: 0,
  ...more,
});

/** 電視正在播第 1 集，手機遙控中 */
const start = () => {
  let spot = '1';
  const { result } = renderHook(() =>
    useCastTV({
      open: false,
      getMedia: () => ({ spot, media: {} as Omit<CastMedia, 'id'> }),
      onSend: jest.fn(),
    })
  );
  act(() => result.current.attach(tvWith(playing('a')), '1'));
  return { result, pick: (next: string) => (spot = next) };
};

it('換集還在路上就按停止，停掉的是換過去的那一集', async () => {
  const { result, pick } = start();
  pick('2');
  await act(async () => void result.current.follow());
  await act(async () => result.current.stop());

  const post = take('POST');
  const { id } = post.body.media;
  await post.reply({ status: 'playing', tv: tvWith(playing(id)) });

  const patch = take('PATCH');
  expect(patch.body).toMatchObject({ cast: id, set: { stop: true } });
  await patch.reply({
    status: 'ok',
    tv: tvWith(null, { ended: playing(id) }),
  });
  expect(result.current.casting).toMatchObject({ phase: 'over', spot: '2' });
});

it('給上一集的遙控，換集以後就不送了', async () => {
  const { result, pick } = start();
  await act(async () => result.current.order({ paused: true }));
  await act(async () => result.current.order({ at: 900 }));
  const first = take('PATCH');
  expect(first.body).toMatchObject({ cast: 'a', set: { paused: true } });

  pick('2');
  await act(async () => void result.current.follow());
  const post = take('POST');
  const { id } = post.body.media;
  await post.reply({ status: 'playing', tv: tvWith(playing(id)) });
  await first.reply({ status: 'failed', error: '電視已經沒在播這一部' });

  expect(calls.filter((call) => call.method === 'PATCH')).toEqual([]);
  expect(result.current.casting).toMatchObject({ id, phase: 'on', spot: '2' });

  // 換好以後照常遙控
  await act(async () => result.current.order({ at: 30 }));
  expect(take('PATCH').body).toMatchObject({ cast: id, set: { at: 30 } });
});

it('電視自己接到下一集：還是同一次投放，頁面跟上去，拖進度寫明給第幾集', async () => {
  const { result } = start();
  await act(async () => result.current.order({ next: true }));
  const patch = take('PATCH');
  expect(patch.body.set).toEqual({ next: true });
  await patch.reply({
    status: 'ok',
    tv: tvWith({ ...playing('a'), index: 3, at: 0 }),
  });
  expect(result.current.casting).toMatchObject({ phase: 'on', spot: '1' });
  expect(result.current.casting?.now?.index).toBe(3);

  act(() => result.current.sync('3'));
  expect(result.current.casting).toMatchObject({ id: 'a', spot: '3' });
  await act(async () => result.current.order({ at: 40 }));
  expect(take('PATCH').body).toMatchObject({
    cast: 'a',
    set: { at: 40, index: 3 },
  });
  expect(calls.filter(({ method }) => method === 'POST')).toEqual([]);
});

it('手機解鎖後第一次沒連上，之後還是知道電視播完了後面哪一集', async () => {
  jest.useFakeTimers();
  try {
    const { result } = start();
    await act(async () => jest.advanceTimersByTime(62_000));
    await take('GET').reply({});
    expect(result.current.casting?.phase).toBe('over');
    await act(async () => jest.advanceTimersByTime(2_000));
    const ended = { ...playing('a'), index: 4, finished: true };
    await take('GET').reply({ tvs: [{ ...tvWith(null), ended }] });
    expect(result.current.casting).toMatchObject({
      phase: 'over',
      now: { index: 4, finished: true },
      why: '',
    });
    // 同一份再來，不用重畫
    const before = result.current.casting;
    await act(async () => jest.advanceTimersByTime(2_000));
    await take('GET').reply({
      tvs: [{ ...tvWith(null), ended: { ...ended } }],
    });
    expect(result.current.casting).toBe(before);
  } finally {
    jest.useRealTimers();
  }
});

it('停止以後才回來的遙控，不會讓電視看起來還在播前一集', async () => {
  const { result } = start();
  await act(async () => result.current.order({ volume: 0.5 }));
  const slow = take('PATCH');
  await act(async () => result.current.stop());
  const ended = { ...playing('a'), index: 2 };
  await take('PATCH').reply({ status: 'ok', tv: tvWith(null, { ended }) });
  await slow.reply({ status: 'ok', tv: tvWith(playing('a')) });
  expect(result.current.casting).toMatchObject({
    phase: 'over',
    now: { index: 2 },
  });
});

it('電視斷線時停止，斷線前的狀態不會讓遙控又跑回來', async () => {
  jest.useFakeTimers();
  try {
    const { result } = start();
    const lost = tvWith(playing('a'), { online: false });
    await act(async () => jest.advanceTimersByTime(2_000));
    await take('GET').reply({ tvs: [lost] });
    expect(result.current.casting).toMatchObject({
      phase: 'on',
      online: false,
    });

    await act(async () => result.current.stop());
    expect(result.current.casting?.phase).toBe('over');
    await act(async () => jest.advanceTimersByTime(2_000));
    await take('GET').reply({ tvs: [lost] });
    expect(result.current.casting?.phase).toBe('over');

    // 連回來還在播，才又看得到、停得掉
    await act(async () => jest.advanceTimersByTime(2_000));
    await take('GET').reply({ tvs: [tvWith(playing('a'))] });
    expect(result.current.casting?.phase).toBe('on');
  } finally {
    jest.useRealTimers();
  }
});

it('電視在播別人的片：先問，不換就什麼都不送、這裡也不停', async () => {
  const onSend = jest.fn();
  const media = { key: 'x+2' } as Omit<CastMedia, 'id'>;
  const { result } = renderHook(() =>
    useCastTV({ open: false, getMedia: () => ({ spot: '1', media }), onSend })
  );
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  const tv = tvWith({ ...playing('a'), by: 'kid' });
  await act(async () => void result.current.cast(tv));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(calls).toEqual([]);
  expect(onSend).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  await act(async () => void result.current.cast(tv));
  const first = take('POST');
  expect(first.body.over).toBe('a');
  // 問的時候電視又換了一部，網站擋下來，再問一次
  await first.reply({ status: 'busy', tv: tvWith(playing('b')) });
  expect(confirm).toHaveBeenCalledTimes(3);
  expect(take('POST').body.over).toBe('b');

  // 名單上是閒著的，送出去才知道在播
  confirm.mockClear();
  confirm.mockReturnValue(false);
  let spot = '1';
  const resume = jest.fn();
  onSend.mockReturnValue(resume);
  const { result: other } = renderHook(() =>
    useCastTV({ open: false, getMedia: () => ({ spot, media }), onSend })
  );
  await act(async () => void other.current.cast(tvWith(null)));
  expect(resume).not.toHaveBeenCalled();
  await take('POST').reply({ status: 'busy', tv: tvWith(playing('c')) });
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(calls).toEqual([]);
  expect(other.current.casting).toBeNull();
  // 送出時停下來的，不換就接著播
  expect(resume).toHaveBeenCalledTimes(1);
  expect(other.current.busy).toBe(false);

  // 問的時候這裡自己接到下一集：不能把新的一集當成原本那一集送
  confirm.mockImplementation(() => {
    spot = '2';
    return true;
  });
  await act(async () => void other.current.cast(tv));
  expect(calls).toEqual([]);
  expect(other.current.error).toContain('換了一集');

  // 關掉很久的電視，留著的是關掉前播的，不用問
  confirm.mockClear();
  const off = tvWith(playing('a'), { online: false, ago: 61_000 });
  await act(async () => void other.current.cast(off));
  expect(confirm).not.toHaveBeenCalled();
  expect(take('POST').body.over).toBe('');
  confirm.mockRestore();
});

it('別人投的同一部片不自動接手，從首頁的遙控過來才接', async () => {
  const tv = tvWith({ ...playing('a', 'x+1'), by: 'kid' });
  const find = async () => {
    const found = findCastTV('x+1');
    await take('GET').reply({ tvs: [tv] });
    return found;
  };
  expect(await find()).toBeUndefined();
  window.history.replaceState(null, '', '/play?tv=tv');
  expect(await find()).toEqual(tv);
  window.history.replaceState(null, '', '/');
});

it('電視從名單上不見超過 1 分鐘，遙控就收起來', async () => {
  jest.useFakeTimers();
  try {
    const { result } = start();
    const wait = async (ms: number) => {
      await act(async () => jest.advanceTimersByTime(ms));
      await take('GET').reply({ tvs: [] });
    };
    await wait(2_000);
    expect(result.current.casting).toMatchObject({
      phase: 'on',
      online: false,
    });
    await wait(60_000);
    expect(result.current.casting?.phase).toBe('over');
  } finally {
    jest.useRealTimers();
  }
});
