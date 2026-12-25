import { act, renderHook, waitFor } from '@testing-library/react';

import { playMusicList } from '@/lib/music/actions';
import type { Song } from '@/lib/music/types';

import { toast } from '@/components/ui';

import { useMusicEngine } from './useMusicEngine';

jest.mock('@/components/ui', () => ({
  toast: jest.fn(),
  confirmBox: jest.fn(),
}));
jest.mock('@/components/WatchRoomProvider', () => ({
  useWatchRoomContextSafe: () => null,
}));

const HISTORY = '/api/music/v2/history';
const song = (id: string): Song => ({
  id,
  name: id,
  artist: '',
  platform: 'wy',
});

/** 帳號裡存著一首，上次停在第 100 秒，長度不明 */
const saved = {
  songId: 'old',
  source: 'wy',
  name: 'old',
  artist: '',
  playProgressSec: 100,
  lastPlayedAt: 1,
};
let failing: string[] = [];
const request = jest.fn(async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  const ok = !(url.startsWith(HISTORY) && failing.includes(method));
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => ({ success: ok, data: { records: [saved] } }),
  };
});
const writes = () =>
  request.mock.calls
    .filter(([url, init]) => url.startsWith(HISTORY) && init?.method)
    .map(([, init]) => ({
      method: init?.method,
      keepalive: init?.keepalive,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }));

/** jsdom 的 audio 不會播，只換掉會用到的這幾樣 */
const fakeAudio = () => {
  const audio = document.createElement('audio');
  const stub = {
    paused: true,
    currentTime: 0,
    duration: NaN,
    readyState: 4,
    load: () => undefined,
    pause: () => Object.assign(audio, { paused: true }),
    play: async () => void Object.assign(audio, { paused: false }),
  };
  Object.entries(stub).forEach(([name, value]) =>
    Object.defineProperty(audio, name, { value, writable: true })
  );
  return audio;
};

const setup = async () => {
  const audio = fakeAudio();
  const ref = { current: audio };
  const hook = renderHook(() => useMusicEngine(ref));
  const fire = (name: 'onLoadedMetadata' | 'onTimeUpdate') =>
    act(() =>
      hook.result.current[1][name]?.({ currentTarget: audio } as never)
    );
  const music = () => hook.result.current[0];
  await waitFor(() => expect(music().song || music().lost).toBeTruthy());
  return { audio, fire, music };
};

beforeEach(() => {
  failing = [];
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation();
  global.fetch = request as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

it('舊的清單清不掉，就不把新的寫上去', async () => {
  failing = ['DELETE'];
  await setup();
  await act(async () => playMusicList([song('a'), song('b')]));

  expect(writes().map(({ method }) => method)).toEqual(['DELETE']);
  expect(toast).toHaveBeenLastCalledWith(
    expect.stringContaining('沒有存成功'),
    { bad: true }
  );
});

it('帳號裡的清單讀不到時播整份，歌照播、帳號裡的不動', async () => {
  failing = ['GET'];
  const { audio, music } = await setup();
  expect(music().lost).toBe(true);
  await act(async () => playMusicList([song('a'), song('b')]));

  expect(audio.paused).toBe(false);
  expect(music().queue.map(({ id }) => id)).toEqual(['a', 'b']);
  expect(writes()).toEqual([]);
});

it('播放中二十秒存一次；離開時馬上存，停著沒動就不存', async () => {
  jest.useFakeTimers();
  const { audio, fire, music } = await setup();
  const leave = () =>
    act(async () => void window.dispatchEvent(new Event('pagehide')));
  await leave();
  expect(writes()).toEqual([]);

  await act(async () => music().toggle());
  await fire('onLoadedMetadata');
  for (const time of [110, 119]) {
    act(() => void jest.advanceTimersByTime(9000));
    audio.currentTime = time;
    await fire('onTimeUpdate');
  }
  expect(writes()).toEqual([]);
  act(() => void jest.advanceTimersByTime(3000));
  audio.currentTime = 122;
  await fire('onTimeUpdate');
  expect(writes().map(({ body }) => body.playProgressSec)).toEqual([122]);

  act(() => music().seek(150));
  await leave();
  await leave();
  expect(writes()).toHaveLength(2);
  expect(writes()[1]).toMatchObject({
    keepalive: true,
    body: { playProgressSec: 150 },
  });
});

it('不知道這首有多長，還是從上次停的地方接著播', async () => {
  const { audio, fire, music } = await setup();
  await act(async () => music().toggle());
  await fire('onLoadedMetadata');
  expect(audio.currentTime).toBe(100);
});
