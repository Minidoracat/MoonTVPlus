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

it('只問正在看的那一天；中文名晚到也不會重開看到一半的詳情', async () => {
  const days = Array.from({ length: 7 }, () => ({
    en: '',
    cn: '',
    date: '2026-12-21',
    slots: [] as BangumiScheduleData['days'][number]['slots'],
    unknown: [],
  }));
  days[0].slots = [
    {
      time: '09:00',
      items: [
        item('1', 'リラックマ', { lastEpisode: 7 }),
        item('2', '武动乾坤 第7季'),
      ],
    },
  ];
  days[1].slots = [{ time: '10:00', items: [item('3', 'サザエさん')] }];
  mockWeek.mockResolvedValue({
    data: { generatedAt: 0, season: '', year: 2026, days, unknown: [] },
    expiresAt: Date.now() + 60_000,
  });
  let answer: (names: (BangumiName | null)[]) => void = () => undefined;
  mockNames.mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      })
  );

  const { rerender } = render(<AnimeWeek day={0} today={0} />);
  fireEvent.click(await screen.findByRole('button', { name: /リラックマ/ }));
  expect(screen.getByRole('button', { name: /第 1–7 集/ })).toBeVisible();
  expect(mockNames.mock.calls).toEqual([
    [[{ title: 'リラックマ', year: 2026 }]],
  ]);

  await act(async () => answer([{ id: 9, name_cn: '轻松熊' }]));
  expect(screen.getByRole('button', { name: /轻松熊/ })).toBeVisible();
  expect(screen.getByRole('dialog')).toHaveTextContent('リラックマ');
  expect(mockMounted).toHaveBeenCalledTimes(1);

  rerender(<AnimeWeek day={1} today={0} />);
  expect(screen.queryByText('轻松熊')).toBeNull();
  expect(mockNames).toHaveBeenLastCalledWith([
    { title: 'サザエさん', year: 2026 },
  ]);
  await act(async () => answer([null]));
  expect(screen.getByRole('button', { name: /サザエさん/ })).toBeVisible();
  expect(mockNames).toHaveBeenCalledTimes(2);
});
