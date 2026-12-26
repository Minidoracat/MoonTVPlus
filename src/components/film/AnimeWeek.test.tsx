import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';

import type { BangumiName, BangumiScheduleData } from '@/lib/bangumi.client';

import { AnimeWeek } from './AnimeWeek';

const mockNames = jest.fn();
const mockWeek = jest.fn();
const mockMounted = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('next/dynamic', () => () => {
  const Panel = ({ title }: { title: string }) => {
    useEffect(() => mockMounted(), []);
    return <div role='dialog'>{title}</div>;
  };
  return Panel;
});
jest.mock('@/lib/anilist-schedule.client', () => ({
  ...jest.requireActual('@/lib/anilist-schedule.client'),
  GetAniListScheduleData: () => mockWeek(),
}));
jest.mock('@/lib/bangumi.client', () => ({
  ...jest.requireActual('@/lib/bangumi.client'),
  GetBangumiCalendarData: () => Promise.reject(new Error('連不上')),
  GetBangumiNames: (films: unknown) => mockNames(films),
}));

const item = (id: string, name: string, more = {}) => ({
  id,
  name,
  name_cn: '',
  air_date: '2026',
  episode: 1,
  weekday: 0,
  ...more,
});

const showWeek = (
  slots: BangumiScheduleData['days'][number]['slots'][]
) => {
  const days = Array.from({ length: 7 }, (_, day) => ({
    en: '',
    cn: '',
    date: '2026-12-21',
    slots: slots[day] ?? [],
    unknown: [],
  }));
  mockWeek.mockResolvedValue({
    data: { generatedAt: 0, season: '', year: 2026, days, unknown: [] },
    expiresAt: Date.now() + 60_000,
  });
  // 每問一次就多一個，由測試決定誰先回
  const answers: ((names: (BangumiName | null)[]) => void)[] = [];
  mockNames
    .mockReset()
    .mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  return answers;
};

it('只問正在看的那一天；中文名晚到也不會重開看到一半的詳情', async () => {
  const answers = showWeek([
    [
      {
        time: '09:00',
        items: [
          item('1', 'リラックマ', { lastEpisode: 7 }),
          item('2', '武动乾坤 第7季'),
        ],
      },
    ],
    [{ time: '10:00', items: [item('3', 'サザエさん')] }],
  ]);

  const { rerender } = render(<AnimeWeek day={0} today={0} />);
  fireEvent.click(await screen.findByRole('button', { name: /リラックマ/ }));
  expect(screen.getByRole('button', { name: /第 1–7 集/ })).toBeVisible();
  expect(mockNames.mock.calls).toEqual([
    [[{ title: 'リラックマ', year: 2026 }]],
  ]);

  await act(async () => answers[0]([{ id: 9, name_cn: '轻松熊' }]));
  expect(screen.getByRole('button', { name: /轻松熊/ })).toBeVisible();
  expect(screen.getByRole('dialog')).toHaveTextContent('リラックマ');
  expect(mockMounted).toHaveBeenCalledTimes(1);

  rerender(<AnimeWeek day={1} today={0} />);
  expect(screen.queryByText('轻松熊')).toBeNull();
  expect(mockNames).toHaveBeenLastCalledWith([
    { title: 'サザエさん', year: 2026 },
  ]);
  await act(async () => answers[1]([null]));
  expect(screen.getByRole('button', { name: /サザエさん/ })).toBeVisible();
  expect(mockNames).toHaveBeenCalledTimes(2);
});

it('還沒回就換一天：不重問；沒查到的，切回來再問一次', async () => {
  const answers = showWeek([
    [{ time: '09:00', items: [item('1', 'リラックマ')] }],
    [
      {
        time: '10:00',
        items: [
          item('2', 'サザエさん', { air_date: '1969' }),
          item('3', 'サザエさん'),
        ],
      },
    ],
  ]);

  const { rerender } = render(<AnimeWeek day={0} today={0} />);
  await screen.findByRole('button', { name: /リラックマ/ });
  rerender(<AnimeWeek day={1} today={0} />);
  await act(async () => answers[0]([null]));
  expect(mockNames).toHaveBeenCalledTimes(2);

  // 同名不同年的是兩部
  await act(async () => answers[1]([{ name_cn: '海螺小姐' }, null]));
  expect(screen.getByRole('button', { name: /海螺小姐/ })).toBeVisible();
  expect(screen.getByRole('button', { name: /サザエさん/ })).toBeVisible();

  rerender(<AnimeWeek day={0} today={0} />);
  expect(mockNames).toHaveBeenCalledTimes(3);
  expect(mockNames).toHaveBeenLastCalledWith([
    { title: 'リラックマ', year: 2026 },
  ]);
});
