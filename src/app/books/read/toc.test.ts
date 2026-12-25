import { chapterStops, isSameTocTarget, stopAt, tocChapters } from './toc';

describe('目錄比對', () => {
  it('路徑長短不同也認得，檔名只有尾巴一樣的不算', () => {
    expect(isSameTocTarget('OEBPS/Text/1.xhtml', 'Text/1.xhtml#a')).toBe(true);
    expect(isSameTocTarget('../Text/1.xhtml', 'Text/1.xhtml')).toBe(true);
    expect(isSameTocTarget('11.xhtml', '1.xhtml')).toBe(false);
  });

  it('卷名和第一章同一檔時停在第一章，卷名自己一檔就也停', () => {
    const toc = [
      {
        label: '第一部',
        href: 'a.xhtml',
        subitems: [
          { label: '第一章', href: 'a.xhtml#1' },
          { label: '第一章的小節', href: 'a.xhtml#2' },
          { label: '第二章', href: 'b.xhtml' },
        ],
      },
      {
        label: '第二部',
        href: 'v2.xhtml',
        subitems: [{ label: '第三章', href: 'c.xhtml' }],
      },
    ];
    expect(chapterStops(toc).map((item) => item.label)).toEqual([
      '第一章',
      '第二章',
      '第二部',
      '第三章',
    ]);
    expect(tocChapters(toc)).toHaveLength(4);
  });

  it('一章拆成好幾檔時後面幾檔算同一章，封面不算任何一章', () => {
    const stops = [
      { label: '第一章', href: 'a.xhtml' },
      { label: '第二章', href: 'b.xhtml' },
    ];
    const files = ['cover', 'a', 'a2', 'a3', 'b'].map((name) => ({
      href: `${name}.xhtml`,
    }));
    const at = (href: string) => stopAt(stops, files, href)?.label;
    expect(at('a3.xhtml')).toBe('第一章');
    expect(at('b.xhtml')).toBe('第二章');
    expect(at('cover.xhtml')).toBeUndefined();
  });
});
