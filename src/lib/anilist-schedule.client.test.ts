import { GetAniListScheduleData } from './anilist-schedule.client';

// 台灣時間 2026-12-23（週三）12:00
const NOW = Date.parse('2026-12-23T04:00:00Z');
const airing = (
  id: number,
  native: string,
  episode: number,
  isAdult = false,
  year = 2026
) => ({
  id,
  episode,
  airingAt: NOW / 1000 + 3600,
  media: {
    title: { native, romaji: null, english: null },
    synonyms: [],
    coverImage: null,
    averageScore: null,
    isAdult,
    startDate: { year },
  },
});

const mockFetch = jest.fn();
beforeEach(() => {
  localStorage.clear();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  AbortSignal.timeout ??= () => new AbortController().signal;
  global.fetch = mockFetch.mockReset().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: {
        Page: {
          pageInfo: { hasNextPage: false },
          airingSchedules: [
            airing(1, '魂环', 2),
            airing(2, '成人动画', 1, true),
            airing(3, '魂环', 1),
            airing(4, '魂环', 3),
            airing(5, '镇魂街', 8),
            airing(5, '镇魂街', 8),
            airing(6, '镇魂街', 1, false, 2016),
          ],
        },
      },
    }),
  });
});
afterEach(() => {
  delete window.RUNTIME_CONFIG;
  jest.restoreAllMocks();
});

const wednesday = async () => {
  const { data } = await GetAniListScheduleData();
  return data.days[2].slots.flatMap(({ items }) =>
    items.map(({ name, episode, lastEpisode }) => [name, episode, lastEpisode])
  );
};

it('同一時間一次上好幾集的合成一筆，同名不同年的不合；成人動畫不列', async () => {
  expect(await wednesday()).toEqual([
    ['魂环', 1, 3],
    ['镇魂街', 8, undefined],
    ['镇魂街', 1, undefined],
  ]);
});

it('開放成人內容或開關安全模式之後，不會拿到舊的那一份', async () => {
  await wednesday();
  await wednesday();
  expect(mockFetch).toHaveBeenCalledTimes(1);

  window.RUNTIME_CONFIG = { ADULT_VIEW: 'shown' };
  expect(await wednesday()).toContainEqual(['成人动画', 1, undefined]);
  expect(mockFetch).toHaveBeenCalledTimes(2);

  window.RUNTIME_CONFIG = { ADULT_VIEW: 'hidden' };
  expect(await wednesday()).toHaveLength(3);
});
