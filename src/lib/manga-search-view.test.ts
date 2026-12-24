/**
 * 搜尋結果顯示邏輯的不變式。
 *
 * 這裡每一條退化都不會有任何東西「壞掉」—— 畫面仍然畫得出結果，只是
 * 順序不對、篩選沒套上，或悄悄改到 React state。而其中兩條是靠
 * 人眼推演＋瀏覽器實測才發現的：
 *   - 串流期間 buckets 必須維持插入順序（否則 chip 重排會把 click 吞掉）
 *   - 排序不得就地改動傳入的 results（否則改到 state 而 React 比對不出來）
 */

import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import type { MangaSearchItem } from '@/lib/manga.types';
import { MAX_KEYWORD_LENGTH } from '@/lib/manga-search-params';
import {
  buildSourceBuckets,
  chunkMangaSearchSources,
  getMangaCreatorGroups,
  getMangaCreators,
  groupResultsBySource,
  groupResultsByTitle,
  MANGA_SEARCH_BATCH_SIZE,
  mangaVersionKey,
  matchesMangaCreator,
  orderMangaSearchSources,
  planMangaSearchBatches,
  selectVisibleResults,
  sortMangaWorks,
} from '@/lib/manga-search-view';
import { mangaTitleKey, mangaTitleKeyCharacters } from '@/lib/manga-title-key';

function item(
  sourceId: string,
  sourceName: string,
  id: string,
  title: string
): MangaSearchItem {
  return { id, sourceId, sourceName, title, cover: '' };
}

/**
 * 模擬實際的串流形狀：慢來源先回一筆，快的大來源後來一次進很多筆。
 * 這正是「依筆數排會讓 chip 從隊尾跳到隊首」的情境。
 */
const SLOW_FIRST: MangaSearchItem[] = [
  item('s1', '喜漫漫画', 'a1', '海賊 A'),
  item('s2', '包子漫画', 'b1', 'ONE PIECE'),
  item('s2', '包子漫画', 'b2', '航海王'),
  item('s2', '包子漫画', 'b3', '海贼王'),
  item('s3', '禁漫天堂', 'c1', 'Zebra'),
];

describe('同名合併', () => {
  let toSimplified: (text: string) => string;

  beforeAll(async () => {
    const converter = await loadTraditionalToSimplifiedConverter();
    if (!converter) throw new Error('opencc 載入失敗');
    toSimplified = converter;
  });

  const group = (
    results: MangaSearchItem[],
    shelf: Record<string, unknown> = {},
    leadKeys = new Map<string, string>()
  ) => groupResultsByTitle(results, { toSimplified, shelf, leadKeys });

  it.each([
    ['簡繁', '恋爱中的魔法师', '戀愛中的魔法師'],
    ['全形與標點', '恋人，不行不行！（第2部）', '恋人,不行不行!(第２部)'],
    ['大小寫與空白', 'One Piece', 'ONEPIECE'],
  ])('%s寫法不同仍是同一部', (_name, a, b) => {
    expect(mangaTitleKey(a, toSimplified)).toBe(mangaTitleKey(b, toSimplified));
  });

  it.each([
    ['卷數', '星港来信', '星港来信 第2部'],
    ['小數點', '外传 1.5', '外传 15'],
    ['卷數範圍', '外传 第1～2卷', '外传 第12卷'],
    ['譯名', '海贼王', '航海王'],
  ])('%s不同就不合併', (_name, a, b) => {
    expect(mangaTitleKey(a, toSimplified)).not.toBe(
      mangaTitleKey(b, toSimplified)
    );
  });

  it('沒有書名或只有符號的結果各自一張卡', () => {
    const works = group([
      item('s1', '甲', '1', '未命名漫画'),
      item('s2', '乙', '2', '未命名漫画'),
      item('s3', '丙', '3', '？！'),
      item('s4', '丁', '4', '？！'),
    ]);
    expect(works).toHaveLength(4);
  });

  it.each([
    ['恋爱（第2部）', '戀愛（第２部）'],
    ['恋爱 II', '戀愛 Ⅱ'],
    ['One Piece 2', 'Ｏｎｅ Ｐｉｅｃｅ ２'],
  ])('資料庫粗篩不會漏掉同名的「%s」與「%s」', (title, stored) => {
    const key = mangaTitleKey(title, toSimplified);
    expect(mangaTitleKey(stored, toSimplified)).toBe(key);
    const groups = mangaTitleKeyCharacters(key, toSimplified);
    expect(groups.length).toBeGreaterThan(0);
    for (const characters of groups) {
      expect(
        characters.some((char) => stored.toLowerCase().includes(char))
      ).toBe(true);
    }
  });

  const magic = [
    item('s1', '包子', 'a', '恋爱中的魔法师'),
    item('s2', '读漫屋', 'b', '戀愛中的魔法師'),
    item('s2', '读漫屋', 'c', '恋爱中的魔法师！'),
  ];

  it('來源數與版本數分開算，清單維持到達順序', () => {
    const [work] = group(magic);
    expect(work.sourceCount).toBe(2);
    expect(work.versions.map(mangaVersionKey)).toEqual(['s1+a', 's2+b', 's2+c']);
  });

  it('卡片優先用書架裡的版本，否則用最先到的', () => {
    expect(group(magic)[0].lead.id).toBe('a');
    expect(group(magic, { 's2+b': {} })[0].lead.id).toBe('b');
  });

  it('顯示過的卡片版本不因收藏而換；被篩掉時暫用剩下的，篩選解除就換回來', () => {
    const leadKeys = new Map([
      [mangaTitleKey(magic[0].title, toSimplified), 's1+a'],
    ]);
    expect(group(magic, { 's2+b': {} }, leadKeys)[0].lead.id).toBe('a');
    expect(group(magic.slice(1), {}, leadKeys)[0].lead.id).toBe('b');
    expect(group(magic, {}, leadKeys)[0].lead.id).toBe('a');
  });

  it('相關度取各版本最高分；同分照到達順序，補到話數也不換位置', () => {
    const results = [
      item('s1', '包子', 'x', '魔法师的远洋航线'),
      item('s1', '包子', 'y', '魔法师的黄昏'),
      item('s1', '包子', 'a', '恋爱中的魔法师'),
      item('s2', '读漫屋', 'b', '戀愛中的魔法師'),
    ];
    const order = (list: MangaSearchItem[], query: string) =>
      sortMangaWorks(group(list), { sortMode: 'relevance', query }).map(
        (work) => work.lead.id
      );
    expect(order(results, '戀愛中的魔法師')[0]).toBe('a');
    expect(order(results, '魔法师')).toEqual(['x', 'y', 'a']);
    const counted = results.map((entry) =>
      entry.id === 'y' ? { ...entry, latestChapterCount: 900 } : entry
    );
    expect(order(counted, '魔法师')).toEqual(['x', 'y', 'a']);
  });

  it('依話數排序時看卡片用的版本', () => {
    const works = sortMangaWorks(
      group([
        { ...item('s1', '包子', 'a', '甲'), latestChapterCount: 5 },
        { ...item('s2', '读漫屋', 'b', '甲'), latestChapterCount: 900 },
        { ...item('s1', '包子', 'c', '乙'), latestChapterCount: 10 },
      ]),
      { sortMode: 'chapters', query: '' }
    );
    expect(works.map((work) => work.lead.id)).toEqual(['c', 'a']);
  });
});

describe('相關度排序', () => {
  it('完全同名 > 續篇（前綴）> 同人（包含）> 簡繁一字之差 > 熱門榜雜訊，話數不能翻盤', () => {
    const results: MangaSearchItem[] = [
      { ...item('s2', '包子漫画', 'x1', '死灵法师！我即是天灾'), latestChapterCount: 900 },
      item('s1', 'NoyAcg', 'x2', '徹夜之歌'),
      { ...item('s4', 'JComic', 'x4', '[Seya] 彻夜之歌 貂蝉'), latestChapterCount: 50 },
      { ...item('s5', '喜漫', 'x5', '彻夜之歌 乐园篇'), latestChapterCount: 40 },
      { ...item('s3', '瓜子漫画', 'x3', '彻夜之歌'), latestChapterCount: 10 },
    ];
    const visible = selectVisibleResults(results, {
      sourceFilter: [],
      sortMode: 'relevance',
      query: '彻夜之歌',
    });
    expect(visible.map((r) => r.id)).toEqual(['x3', 'x5', 'x4', 'x2', 'x1']);
    // 不得就地改動 state
    expect(results.map((r) => r.id)).toEqual(['x1', 'x2', 'x4', 'x5', 'x3']);
  });
});

describe('作者／绘师解析與篩選', () => {
  it('合併 author / artist，拆常見分隔符並去重', () => {
    const manga = {
      ...item('s1', '禁漫', '1', 'T'),
      author: '尾田榮一郎，井上雄彥 / BRAVE HEART petit',
      artist: '尾田榮一郎&鳥山明、荒木飛呂彥',
    };
    expect(getMangaCreators(manga)).toEqual([
      '尾田榮一郎',
      '井上雄彥',
      'BRAVE HEART petit',
      '鳥山明',
      '荒木飛呂彥',
    ]);
  });

  it('author 與 artist 依欄位分成「作者」與「绘师」', () => {
    const manga = {
      ...item('s1', '來源', '1', 'T'),
      author: '作者甲，兩邊同名',
      artist: '繪師乙，兩邊同名',
    };
    expect(getMangaCreatorGroups(manga)).toEqual([
      {
        role: 'author',
        label: '作者',
        creators: ['作者甲', '兩邊同名'],
      },
      {
        role: 'artist',
        label: '绘师',
        creators: ['繪師乙', '兩邊同名'],
      },
    ]);
    // 舊合併 helper 仍跨欄位去重，相容既有呼叫端
    expect(getMangaCreators(manga)).toEqual(['作者甲', '兩邊同名', '繪師乙']);
  });

  it('creatorRole 只比對對應欄位；舊 URL 無 role 時相容兩欄', () => {
    const manga = {
      ...item('s1', '來源', '1', 'T'),
      author: '同名者',
      artist: '繪師乙',
    };
    expect(
      matchesMangaCreator(manga, {
        sourceId: 's1',
        name: '繪師乙',
        role: 'author',
      })
    ).toBe(false);
    expect(
      matchesMangaCreator(manga, {
        sourceId: 's1',
        name: '繪師乙',
        role: 'artist',
      })
    ).toBe(true);
    expect(
      matchesMangaCreator(manga, {
        sourceId: 's1',
        name: '繪師乙',
      })
    ).toBe(true);
  });

  it('不按空白拆英文／韓文名稱', () => {
    const manga = {
      ...item('s1', '哔咔', '1', 'T'),
      author: 'BRAVE HEART petit',
    };
    expect(getMangaCreators(manga)).toEqual(['BRAVE HEART petit']);
  });

  it('dedupe 保留空白差異：A B 與 AB 是兩個不同名稱', () => {
    expect(
      getMangaCreators({
        ...item('s1', '作者資料', '2', 'T'),
        author: 'A B，AB',
      })
    ).toEqual(['A B', 'AB']);
  });

  it('slash 只有在 N/A token 內不拆，其他作者名稱照常拆', () => {
    expect(
      getMangaCreators({
        ...item('s1', '哔咔', '1', 'T'),
        author: 'X/A社 & X/AI，mg_cls/白，Lyco./KARAi',
      })
    ).toEqual(['X', 'A社', 'mg_cls', '白', 'Lyco.', 'KARAi']);
  });

  it('上游原值含 NUL 時不會被 N/A 保護邏輯改寫', () => {
    const dirty = `A\0B`;
    expect(
      getMangaCreators({
        ...item('s1', '髒資料來源', '1', 'T'),
        author: `N/A，${dirty}`,
      })
    ).toEqual([dirty]);
  });

  it.each(['N/A', 'n/a', 'N / A', '佚名', '未知', 'AI', '-', '無'])(
    '忽略沒有搜尋意義的上游佔位值「%s」',
    (author) => {
      expect(
        getMangaCreators({
          ...item('s1', '禁漫', '1', 'T'),
          author,
        })
      ).toEqual([]);
    }
  );

  it('多人欄位裡混入佔位值時，只留下真作者', () => {
    /* 這條走的是拆分後的 per-part 檢查；整欄都是佔位值的測試碰不到它。 */
    expect(
      getMangaCreators({
        ...item('s1', '哔咔', '1', 'T'),
        author: '尾田荣一郎，未知 / N/A & 鳥山明',
      })
    ).toEqual(['尾田荣一郎', '鳥山明']);
  });

  it.each(['N / A', 'N /A', 'N/ A'])(
    '多人欄位裡的空白變體「%s」也要被忽略',
    (placeholder) => {
      expect(
        getMangaCreators({
          ...item('s1', '哔咔', '2', 'T'),
          author: `尾田，${placeholder}，鳥山`,
        })
      ).toEqual(['尾田', '鳥山']);
    }
  );

  it('ASCII 佔位值與 exact filter 不受瀏覽器 locale 影響', () => {
    /*
     * toLocaleLowerCase() 會採瀏覽器預設 locale；tr-TR 會把 AI 轉成 aı，
     * 無法命中 ignored 的 ai；`I` 也會轉成 `ı`，與 filter 的 `i` 不同。
     * spy 分別守「去空白後的 ignoredKey」（A I）、普通 per-part（尾田，AI），
     * 以及 exact filter 的 wanted／creator 兩側。
     */
    const spy = jest
      .spyOn(String.prototype, 'toLocaleLowerCase')
      .mockImplementation(function (this: string) {
        return String(this).replaceAll('I', 'ı').toLowerCase();
      });
    try {
      expect(
        getMangaCreators({
          ...item('s1', '禁漫', '1', 'T'),
          author: 'A I',
        })
      ).toEqual([]);
      expect(
        getMangaCreators({
          ...item('s1', '禁漫', '2', 'T'),
          author: '尾田，AI',
        })
      ).toEqual(['尾田']);
      expect(
        matchesMangaCreator(
          { ...item('s1', '禁漫', '3', 'T'), author: 'I' },
          { sourceId: 's1', name: 'i' }
        )
      ).toBe(true);
      // 反方向：wanted 側是大寫 I，creator 側是小寫 i
      expect(
        matchesMangaCreator(
          { ...item('s1', '禁漫', '4', 'T'), author: 'i' },
          { sourceId: 's1', name: 'I' }
        )
      ).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('作者長度與搜尋 API 共用同一個 inclusive 上限', () => {
    const atLimit = 'x'.repeat(MAX_KEYWORD_LENGTH);
    expect(
      getMangaCreators({
        ...item('s1', '禁漫', '1', 'T'),
        author: atLimit,
      })
    ).toEqual([atLimit]);
    expect(
      getMangaCreators({
        ...item('s1', '禁漫', '2', 'T'),
        author: 'x'.repeat(MAX_KEYWORD_LENGTH + 1),
      })
    ).toEqual([]);
  });

  it('creator filter 同時比對來源與 exact creator 名稱', () => {
    const results: MangaSearchItem[] = [
      { ...item('s1', '哔咔', '1', 'A'), author: 'Q同人' },
      { ...item('s1', '哔咔', '2', 'B'), author: 'Q同人，另一位' },
      { ...item('s1', '哔咔', '3', 'C'), author: 'Q同人社' },
      { ...item('s2', 'NoyAcg', '4', 'D'), author: 'Q同人' },
      { ...item('s1', '哔咔', '5', 'E'), author: 'q同人' },
    ];
    const filter = { sourceId: 's1', name: 'Q同人' };
    expect(
      results
        .filter((manga) => matchesMangaCreator(manga, filter))
        .map((m) => m.id)
    ).toEqual(['1', '2', '5']);
    expect(
      selectVisibleResults(results, {
        sourceFilter: [],
        sortMode: 'arrival',
        creatorFilter: filter,
      }).map((manga) => manga.id)
    ).toEqual(['1', '2', '5']);
  });

  it('creator filter 與來源 filter 可以並用', () => {
    const results: MangaSearchItem[] = [
      { ...item('s1', '哔咔', '1', 'A'), author: 'Q同人' },
      { ...item('s2', 'NoyAcg', '2', 'B'), author: 'Q同人' },
    ];
    expect(
      selectVisibleResults(results, {
        sourceFilter: ['s2'],
        sortMode: 'arrival',
        creatorFilter: { sourceId: 's1', name: 'Q同人' },
      })
    ).toEqual([]);
  });
});

describe('buildSourceBuckets', () => {
  it('串流期間維持首次回應順序，不依筆數重排', () => {
    /*
     * 這是 chip 點擊被吞掉那個 bug 的防線。改成無條件依筆數排的話，
     * s2（3 筆）會跳到 s1（1 筆）前面 —— 使用者在 mousedown 與 mouseup
     * 之間遇上這次重排，click 就被派送到共同祖先而靜默消失。
     */
    const buckets = buildSourceBuckets(SLOW_FIRST, { streaming: true });
    expect(buckets.map((b) => b.sourceId)).toEqual(['s1', 's2', 's3']);
    expect(buckets.map((b) => b.count)).toEqual([1, 3, 1]);
  });

  it('串流結束後依筆數降序', () => {
    const buckets = buildSourceBuckets(SLOW_FIRST, { streaming: false });
    expect(buckets.map((b) => b.sourceId)).toEqual(['s2', 's1', 's3']);
    expect(buckets[0].count).toBe(3);
  });

  it('sourceName 缺值時退回 sourceId', () => {
    const buckets = buildSourceBuckets([item('s9', '', 'x', 'T')], {
      streaming: false,
    });
    expect(buckets[0].sourceName).toBe('s9');
  });

  it('不就地改動傳入的 results', () => {
    const input = [...SLOW_FIRST];
    const snapshot = input.map((i) => i.id);
    buildSourceBuckets(input, { streaming: false });
    expect(input.map((i) => i.id)).toEqual(snapshot);
  });
});

describe('selectVisibleResults', () => {
  it('sourceFilter 為空等於不篩選', () => {
    const out = selectVisibleResults(SLOW_FIRST, {
      sourceFilter: [],
      sortMode: 'arrival',
    });
    expect(out).toHaveLength(SLOW_FIRST.length);
  });

  it('只留被選中的來源', () => {
    const out = selectVisibleResults(SLOW_FIRST, {
      sourceFilter: ['s2'],
      sortMode: 'arrival',
    });
    expect(out.map((i) => i.id)).toEqual(['b1', 'b2', 'b3']);
  });

  it('arrival 維持到達順序', () => {
    const out = selectVisibleResults(SLOW_FIRST, {
      sourceFilter: [],
      sortMode: 'arrival',
    });
    expect(out.map((i) => i.id)).toEqual(['a1', 'b1', 'b2', 'b3', 'c1']);
  });

  it('排序時不得就地改動傳入的 results（會改到 React state）', () => {
    /*
     * 無篩選時內部的 `filtered` 就是傳入的陣列本身。少了那次複製，
     * 這裡的 input 會被排過 —— 而它在頁面上是 useState 的值，
     * React 比對不到變化，下一次 append 又基於被改過的陣列。
     */
    const input = [...SLOW_FIRST];
    const before = input.map((i) => i.id);
    selectVisibleResults(input, { sourceFilter: [], sortMode: 'title' });
    expect(input.map((i) => i.id)).toEqual(before);
    selectVisibleResults(input, { sourceFilter: [], sortMode: 'source' });
    expect(input.map((i) => i.id)).toEqual(before);
  });

  it('source 排序把同來源聚在一起，且組內維持到達順序', () => {
    const mixed = [
      item('s2', '包子漫画', 'b1', 'T1'),
      item('s1', '喜漫漫画', 'a1', 'T2'),
      item('s2', '包子漫画', 'b2', 'T3'),
    ];
    const out = selectVisibleResults(mixed, {
      sourceFilter: [],
      sortMode: 'source',
    });
    // 包子(b) 在喜漫(x) 之前是 localeCompare 的結果；重點是同來源相鄰且內部有序
    const ids = out.map((i) => i.id);
    expect(ids.indexOf('b2')).toBe(ids.indexOf('b1') + 1);
  });

  it('title 排序依標題', () => {
    const out = selectVisibleResults(
      [
        item('s1', 'A', '1', 'Zebra'),
        item('s2', 'B', '2', 'Apple'),
        item('s3', 'C', '3', 'Mango'),
      ],
      { sourceFilter: [], sortMode: 'title' }
    );
    expect(out.map((i) => i.title)).toEqual(['Apple', 'Mango', 'Zebra']);
  });

  it('chapters 依話數降序，未知墊底且同值維持到達順序', () => {
    const out = selectVisibleResults(
      [
        { ...item('s1', 'A', 'unknown', 'Unknown') },
        { ...item('s2', 'B', 'five-a', 'Five A'), latestChapterCount: 5 },
        { ...item('s3', 'C', 'two', 'Two'), latestChapterCount: 2 },
        { ...item('s4', 'D', 'five-b', 'Five B'), latestChapterCount: 5 },
      ],
      { sourceFilter: [], sortMode: 'chapters' }
    );
    expect(out.map((i) => i.id)).toEqual([
      'five-a',
      'five-b',
      'two',
      'unknown',
    ]);
  });
});

describe('groupResultsBySource', () => {
  const buckets = buildSourceBuckets(SLOW_FIRST, { streaming: false });

  it('區塊順序沿用 buckets，組內沿用傳入順序', () => {
    const visible = selectVisibleResults(SLOW_FIRST, {
      sourceFilter: [],
      sortMode: 'arrival',
    });
    const groups = groupResultsBySource(visible, buckets, {
      sortMode: 'arrival',
    });
    expect(groups.map((g) => g.sourceId)).toEqual(['s2', 's1', 's3']);
    expect(groups[0].items.map((i) => i.id)).toEqual(['b1', 'b2', 'b3']);
  });

  it('sortMode=source 時改排區塊順序（否則分組後完全看不出效果）', () => {
    /*
     * 分組後每一組內部來源相同，所以「來源名稱」排序若只作用組內，
     * 畫面上不會有任何變化 —— 使用者會以為排序壞了。
     *
     * 這裡另建一組資料：SLOW_FIRST 的字典序（包子／喜漫／禁漫）剛好與
     * 筆數降序相同，證明不了「真的重排」。下面刻意讓筆數最多的來源在
     * 字典序排最後。
     */
    const divergent: MangaSearchItem[] = [
      item('d1', '包子漫画', 'a1', 'T1'), // 字典序第 1、1 筆
      item('d2', '禁漫天堂', 'b1', 'T2'), // 字典序第 3、3 筆
      item('d2', '禁漫天堂', 'b2', 'T3'),
      item('d2', '禁漫天堂', 'b3', 'T4'),
      item('d3', '喜漫漫画', 'c1', 'T5'), // 字典序第 2、1 筆
    ];
    const divergentBuckets = buildSourceBuckets(divergent, {
      streaming: false,
    });
    // 筆數降序：禁漫(3) → 包子(1) → 喜漫(1)
    expect(divergentBuckets.map((b) => b.sourceId)).toEqual(['d2', 'd1', 'd3']);

    const visible = selectVisibleResults(divergent, {
      sourceFilter: [],
      sortMode: 'source',
    });
    const groups = groupResultsBySource(visible, divergentBuckets, {
      sortMode: 'source',
    });
    // 名稱升序：包子 → 喜漫 → 禁漫，與筆數降序完全不同
    expect(groups.map((g) => g.sourceId)).toEqual(['d1', 'd3', 'd2']);
    const names = groups.map((g) => g.sourceName);
    expect(names).toEqual(
      [...names].sort((a, b) => a.localeCompare(b, 'zh-Hant'))
    );
  });

  it('不就地改動傳入的 buckets（chip 也在用同一個陣列）', () => {
    /*
     * 必須用「名稱序 ≠ 筆數序」的資料。SLOW_FIRST 在這個環境的兩種順序
     * 剛好都是 包子→喜漫→禁漫，退化成直接 sort(buckets) 仍會全綠。
     */
    const divergent: MangaSearchItem[] = [
      item('d1', '包子漫画', 'a1', 'T1'),
      item('d2', '禁漫天堂', 'b1', 'T2'),
      item('d2', '禁漫天堂', 'b2', 'T3'),
      item('d2', '禁漫天堂', 'b3', 'T4'),
      item('d3', '喜漫漫画', 'c1', 'T5'),
    ];
    const divergentBuckets = buildSourceBuckets(divergent, {
      streaming: false,
    });
    const before = divergentBuckets.map((bucket) => bucket.sourceId);
    const visible = selectVisibleResults(divergent, {
      sourceFilter: [],
      sortMode: 'source',
    });
    groupResultsBySource(visible, divergentBuckets, { sortMode: 'source' });
    expect(divergentBuckets.map((bucket) => bucket.sourceId)).toEqual(before);
  });

  it('篩選後只留有結果的區塊', () => {
    const visible = selectVisibleResults(SLOW_FIRST, {
      sourceFilter: ['s2'],
      sortMode: 'arrival',
    });
    const groups = groupResultsBySource(visible, buckets, {
      sortMode: 'arrival',
    });
    expect(groups).toHaveLength(1);
    expect(groups[0].sourceId).toBe('s2');
    expect(groups[0].items).toHaveLength(3);
  });

  it('空結果回空陣列', () => {
    expect(groupResultsBySource([], buckets, { sortMode: 'arrival' })).toEqual(
      []
    );
  });
});

describe('orderMangaSearchSources', () => {
  const probe = {
    fast: {
      popularOk: true,
      popularMs: 10,
      searchOk: true,
      searchMs: 120,
      testedAt: 1,
    },
    slow: {
      popularOk: true,
      popularMs: 10,
      searchOk: true,
      searchMs: 3000,
      testedAt: 1,
    },
    broken: {
      popularOk: true,
      popularMs: 10,
      searchOk: false,
      searchMs: 0,
      testedAt: 1,
    },
  };

  it('probe 成功依 searchMs 由快到慢', () => {
    expect(orderMangaSearchSources(['slow', 'fast'], { probe })).toEqual([
      'fast',
      'slow',
    ]);
  });

  it('已知成功 → 未知 → 逾時 → 失敗', () => {
    const health = {
      timeout: { failed: true, timedOut: true, measuredAt: 1 },
      dead: { failed: true, measuredAt: 1 },
    };
    expect(
      orderMangaSearchSources(['dead', 'timeout', 'unknown', 'fast'], {
        probe,
        health,
      })
    ).toEqual(['fast', 'unknown', 'timeout', 'dead']);
  });

  it('沒有 probe 時退回本機被動量測的耗時', () => {
    const health = {
      a: { failed: false, elapsedMs: 900, measuredAt: 1 },
      b: { failed: false, elapsedMs: 200, measuredAt: 1 },
    };
    expect(orderMangaSearchSources(['a', 'b'], { health })).toEqual(['b', 'a']);
  });

  it('成功但没有耗时的本机量测仍排在未知来源之前', () => {
    const health = { known: { failed: false, measuredAt: 1 } };
    expect(orderMangaSearchSources(['unknown', 'known'], { health })).toEqual([
      'known',
      'unknown',
    ]);
  });

  it('probe 成功排在只有本機量測成功的來源之前', () => {
    // 本機量測比 probe 快也一樣：probe 是管理員實測的搜尋能力
    const health = { local: { failed: false, elapsedMs: 5, measuredAt: 1 } };
    expect(
      orderMangaSearchSources(['local', 'slow'], { probe, health })
    ).toEqual(['slow', 'local']);
  });

  it('probe 判定失敗時不被本機舊成功量測提前', () => {
    const health = { broken: { failed: false, elapsedMs: 300, measuredAt: 1 } };
    expect(
      orderMangaSearchSources(['broken', 'unknown'], { probe, health })
    ).toEqual(['unknown', 'broken']);
  });

  it('同級同耗時維持傳入順序，並去重', () => {
    expect(orderMangaSearchSources(['c', 'a', 'b', 'a', ' '], {})).toEqual([
      'c',
      'a',
      'b',
    ]);
  });
});

describe('chunkMangaSearchSources', () => {
  it('預設批次大小是 5，最後一批可以不滿', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `s${i}`);
    const chunks = chunkMangaSearchSources(ids);
    expect(MANGA_SEARCH_BATCH_SIZE).toBe(5);
    expect(chunks.map((chunk) => chunk.length)).toEqual([5, 5, 2]);
    expect(chunks.flat()).toEqual(ids);
  });

  it('空清單回空陣列（不可產生一個空批讓迴圈空轉）', () => {
    expect(chunkMangaSearchSources([])).toEqual([]);
  });

  it('size < 1 視為每批一顆，不會產生空批', () => {
    expect(chunkMangaSearchSources(['a', 'b'], 0)).toEqual([['a'], ['b']]);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    '非有限 size %s 使用默认批次大小，不会产生空批',
    (size) => {
      const ids = Array.from({ length: 7 }, (_, index) => `s${index}`);
      expect(
        chunkMangaSearchSources(ids, size).map((chunk) => chunk.length)
      ).toEqual([5, 2]);
    }
  );
});

describe('planMangaSearchBatches', () => {
  it('12 个候选只取全局上限 7 个，并按 5/2 分批', () => {
    const sourceIds = Array.from({ length: 12 }, (_, index) => `s${index}`);
    const batches = planMangaSearchBatches({
      requestedSourceIds: sourceIds,
      defaultSourceIds: [],
      maxSources: 7,
    });
    expect(batches.map((batch) => batch.sourceIds?.length)).toEqual([5, 2]);
    expect(batches.flatMap((batch) => batch.sourceIds || [])).toEqual(
      sourceIds.slice(0, 7)
    );
    expect(batches.every((batch) => batch.total === 'planned')).toBe(true);
  });

  it('明确选源不受默认语言来源清单过滤', () => {
    const batches = planMangaSearchBatches({
      requestedSourceIds: ['zh', 'ja'],
      defaultSourceIds: ['zh'],
      maxSources: 10,
    });
    expect(batches).toEqual([{ sourceIds: ['zh', 'ja'], total: 'planned' }]);
  });

  it('来源 API 失败时，明确选源交给单一 server-counted request', () => {
    const requestedSourceIds = Array.from(
      { length: 12 },
      (_, index) => `s${index}`
    );
    expect(
      planMangaSearchBatches({
        requestedSourceIds,
        defaultSourceIds: [],
      })
    ).toEqual([{ sourceIds: requestedSourceIds, total: 'server' }]);
  });

  it('没有可规划来源时由服务器决定默认来源和总数', () => {
    expect(
      planMangaSearchBatches({
        requestedSourceIds: [],
        defaultSourceIds: [],
        maxSources: 10,
      })
    ).toEqual([{ sourceIds: null, total: 'server' }]);
  });
});
