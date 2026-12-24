import { fetchMangaChapterSummaries, fetchMangaVersions } from '@/lib/db.client';
import type { MangaSearchItem, MangaShelfItem } from '@/lib/manga.types';

import { findMangaAlternative } from './manga-alternative';

jest.mock('@/lib/db.client', () => ({
  fetchMangaVersions: jest.fn(),
  fetchMangaChapterSummaries: jest.fn(),
}));

const versions = fetchMangaVersions as jest.Mock;
const summaries = fetchMangaChapterSummaries as jest.Mock;

const book = { sourceId: 's', mangaId: '1', title: '書' } as MangaShelfItem;
const version = (id: string, latestChapterCount?: number, sourceId = 'x') =>
  ({ id, sourceId, sourceName: id, latestChapterCount } as MangaSearchItem);

beforeEach(() => {
  versions.mockReset();
  summaries.mockReset().mockResolvedValue({});
});

it('推薦確認讀得到、話數最多的；最多當場問 3 個，不問也不推薦已失效的與同一個來源的', async () => {
  versions.mockResolvedValue({
    versions: [
      version('same-source', 99, 's'),
      version('dead'),
      version('a'),
      version('b'),
      version('c'),
      version('d'),
      version('fresh', 30),
    ],
    similar: false,
  });
  summaries.mockResolvedValue({ 'x+a': { count: 0 }, 'x+b': { count: 76 } });

  // 0＝從沒讀到過，一樣是失效
  const found = await findMangaAlternative(book, { 's+1': 5, 'x+dead': 0 });

  expect(versions).toHaveBeenCalledWith('書', 's+1');
  expect(summaries).toHaveBeenCalledWith(
    ['a', 'b', 'c'].map((mangaId) => ({ sourceId: 'x', mangaId }))
  );
  expect(found).toMatchObject({ version: { id: 'b' }, count: 76, similar: false });
});

it('當場確認失敗時，仍推薦 6 小時內讀到過的版本，並保留「可能」標記', async () => {
  versions.mockResolvedValue({
    versions: [version('a'), version('fresh', 5)],
    similar: true,
  });
  summaries.mockRejectedValue(new Error('403'));
  expect(await findMangaAlternative(book, {})).toMatchObject({
    version: { id: 'fresh' },
    count: 5,
    similar: true,
  });
});

it('沒有一個讀得到就不推薦', async () => {
  versions.mockResolvedValue({ versions: [version('a')], similar: false });
  expect(await findMangaAlternative(book, {})).toBeNull();
});
