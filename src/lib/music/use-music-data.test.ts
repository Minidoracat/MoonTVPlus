import { act, renderHook } from '@testing-library/react';

import { useMusicData } from './use-music-data';

const pick = (data: string[]) => data;

it('同一份連讀兩次，先問的比較慢回來也不會蓋掉後問的', async () => {
  const answers: ((data: string[]) => void)[] = [];
  global.fetch = jest.fn(
    () =>
      new Promise((resolve) => {
        answers.push((data) =>
          resolve({
            ok: true,
            json: () => Promise.resolve({ success: true, data }),
          } as Response)
        );
      })
  ) as unknown as typeof fetch;

  const { result } = renderHook(() => useMusicData('playlists/p1/songs', pick));
  await act(async () => answers[0](['甲', '乙']));
  act(() => {
    void result.current.reload();
    void result.current.reload();
  });
  await act(async () => answers[2](['甲', '乙']));
  await act(async () => answers[1](['甲']));

  expect(result.current.data).toEqual(['甲', '乙']);
});
