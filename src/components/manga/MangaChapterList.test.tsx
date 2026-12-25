/**
 * 幾千話的漫畫一次全畫，手機開介紹頁或章節面板會卡住（實測 3,875 話 TBT 1.5 秒以上）。
 * 「最新在前」而且只讀到前面時，目前這話排在最後面，最容易為了畫到它而把整份畫出來。
 */
import { fireEvent, render, screen } from '@testing-library/react';

import MangaChapterList from '@/components/manga/MangaChapterList';

const chapters = Array.from({ length: 3875 }, (_, index) => ({
  id: String(index + 1),
  mangaId: '1',
  name: `第${index + 1}话`,
}));

const show = (currentId: string, props = {}) => {
  const { container } = render(
    <MangaChapterList
      chapters={chapters}
      newestFirst
      current={{ id: currentId, page: 0, pageCount: 10 }}
      hrefFor={(chapter) => `/manga/read?chapterId=${chapter.id}`}
      {...props}
    />
  );
  return () =>
    Array.from(container.querySelectorAll('a')).map((row) =>
      Number(new URL(row.href).searchParams.get('chapterId'))
    );
};

it('介紹頁最新在前：讀到第 10 話也只從最新的畫一批', () => {
  const rows = show('10')();

  expect(rows).toHaveLength(120);
  expect(rows[0]).toBe(3875);
});

it('閱讀器面板只畫目前這話附近，往上看、展開看完的都接得起來', () => {
  const rows = show('2000', { startAtCurrent: true });
  expect(rows().length).toBeLessThanOrEqual(120);
  expect(rows()).toContain(2000);

  fireEvent.click(screen.getByRole('button', { name: /^往上再看 240 話/ }));
  fireEvent.click(screen.getByRole('button', { name: /都看完了/ }));
  fireEvent.click(screen.getByRole('button', { name: /^再看 240 話/ }));

  const drawn = rows();
  expect(drawn).toHaveLength(600);
  expect(drawn).toContain(1999);
  expect(drawn).toEqual(drawn.map((_, index) => drawn[0] - index));
});
