import { act, renderHook } from '@testing-library/react';

import type { CastMedia, CastNow, CastTV } from '@/lib/tv-cast';

import { useCastTV } from './useCastTV';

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
