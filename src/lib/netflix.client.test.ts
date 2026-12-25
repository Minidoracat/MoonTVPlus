import { netflixWeekLabel } from './netflix.client';

describe('netflixWeekLabel', () => {
  beforeAll(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-25T10:00:00Z'));
  });
  afterAll(() => jest.useRealTimers());

  it.each([
    ['2026-12-20', '12 月 14–20 日'],
    ['2026-12-06', '11 月 30 日–12 月 6 日'],
    ['2025-12-28', '2025 年 12 月 22–28 日'],
    ['2026-01-04', '2025 年 12 月 29 日–1 月 4 日'],
  ])('%s → %s', (week, label) => {
    expect(netflixWeekLabel(week)).toBe(label);
  });
});
