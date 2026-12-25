import type { BookReadRecord } from '@/lib/book.types';

import {
  catalogPath,
  chapterMark,
  chapterOf,
  daysAgo,
  formatName,
  locate,
  readPath,
  splitKey,
  toCategories,
  whenText,
} from './books';

const link = (title: string, href: string, rel = 'subsection') => ({
  title,
  href,
  rel,
});

describe('電子書的時間與文字', () => {
  const now = new Date(2026, 6, 26, 0, 30).getTime();

  it('照日曆日分今天、昨天，不是照 24 小時', () => {
    const late = new Date(2026, 6, 25, 23, 50).getTime();
    expect(daysAgo(late, now)).toBe(1);
    expect(whenText(late, now)).toBe('昨天晚上');
    expect(whenText(now - 60000, now)).toBe('今天凌晨');
  });

  it('一週內寫星期幾，再早寫日期，去年的加年份', () => {
    expect(whenText(new Date(2026, 6, 24, 9).getTime(), now)).toBe('星期五');
    expect(whenText(new Date(2026, 6, 19, 9).getTime(), now)).toBe(
      '7 月 19 日'
    );
    expect(whenText(new Date(2025, 11, 31, 9).getTime(), now)).toBe(
      '2025 年 12 月 31 日'
    );
  });

  it('章名是檔名時不拿來顯示', () => {
    const record = {
      chapterTitle: 'OEBPS/ch05.xhtml#p3',
      locator: {
        type: 'epub-cfi',
        value: 'x',
        chapterTitle: '第五章 半張地圖',
      },
    } as BookReadRecord;
    expect(chapterOf(record)).toBe('第五章 半張地圖');
    expect(chapterMark(chapterOf(record))).toBe('第五章');
    expect(chapterMark('序')).toBe('');
  });

  it('書的編號裡有加號也拆得對', () => {
    expect(splitKey('demo+a+b')).toEqual(['demo', 'a+b']);
    expect(splitKey('demo')).toEqual(['demo', '']);
  });

  it('認不出類型時看副檔名', () => {
    const href = 'http://x/b/1.djvu?key=2';
    expect(
      formatName({ rel: '', type: 'application/octet-stream', href })
    ).toBe('DJVU');
  });
});

describe('書庫分類', () => {
  it('下一層不會列出上層已經有的分類', () => {
    const root = toCategories([
      link('首頁', '/', 'start'),
      link('小說', '/novel'),
      link('散文', '/essay'),
    ]);
    expect(root.map((item) => item.title)).toEqual(['小說', '散文']);
    const known = ['/novel', '/essay'];
    const child = toCategories(
      [
        link('小說', '/novel'),
        link('推理', '/novel/1'),
        link('散文', '/essay'),
      ],
      known
    );
    expect(child).toEqual([{ title: '推理', href: '/novel/1' }]);
  });

  it('群組標題收進底下的分類，空的群組不列', () => {
    const tree = toCategories([
      link('空的', '', 'legado:group'),
      link('男生', '', 'legado:group'),
      link('玄幻', 'a', 'legado:explore'),
      link('都市', 'b', 'legado:explore'),
    ]);
    expect(tree).toHaveLength(1);
    expect(tree[0].href).toBe('a');
    const path = locate(tree, [{ title: '', href: 'b' }]);
    expect(path.map((item) => item.title)).toEqual(['男生', '都市']);
    // 從網址讀回來的群組要認得同組的其他分類，才換得了
    const [group] = locate(tree, [
      { title: '男生', href: 'a' },
      { title: '都市', href: 'b' },
    ]);
    expect(group.children).toHaveLength(2);
  });

  it('網址讀得回每一層，舊網址也打得開', () => {
    const path = [
      { title: '小說', href: 'http://x/?a=1&b=2' },
      { title: '推理', href: '/p' },
    ];
    const read = (url: string) =>
      readPath(new URL(url, 'http://h').searchParams);
    expect(read(catalogPath('s', path))).toEqual(path);
    expect(read('/books/catalog?sourceId=s&href=/p')).toEqual([
      { title: '', href: '/p' },
    ]);
    expect(read('/books/catalog?sourceId=s&path=[1]')).toEqual([]);
  });
});
