import {
  compareSources,
  episodeLabel,
  groupEpisodes,
  leadingDone,
  speedKBps,
  speedWord,
  splitDanmakuTitle,
  watchedState,
} from './play-panel';

describe('播放頁面板的計算', () => {
  it('集號由最明確的寫法抓，抓不到就照原標題', () => {
    expect(episodeLabel('Show.S01E05.1080p.mkv', 5)).toBe('5');
    expect(episodeLabel('第12集', 1)).toBe('12');
    expect(episodeLabel('[片名][08][1080P]', 1)).toBe('8');
    expect(episodeLabel('OVA 2', 14)).toBe('OVA 2');
    expect(episodeLabel('正片', 1)).toBe('正片');
    expect(episodeLabel(undefined, 7)).toBe('7');
  });

  it('寫得出季的照季分，其他放最後；寫不出來就每 50 集一段', () => {
    expect(
      groupEpisodes(['S02E01', 'S01E01', '花絮', 'S01E02'], 4).map((g) => [
        g.label,
        g.episodes,
      ])
    ).toEqual([
      ['第 1 季', [2, 4]],
      ['第 2 季', [1]],
      ['其他', [3]],
    ]);
    expect(groupEpisodes([], 120).map((g) => g.label)).toEqual([
      '第 1–50 集',
      '第 51–100 集',
      '第 101–120 集',
    ]);
    expect(groupEpisodes([], 0)).toEqual([]);
  });

  it('看到九成算看完；不知道片長只寫看到幾分', () => {
    expect(watchedState(0, 2700)).toBeNull();
    expect(watchedState(1090, 2700)).toEqual({
      done: false,
      text: '看到 18 分',
    });
    expect(watchedState(2500, 2700)?.done).toBe(true);
    expect(watchedState(2500, 0)?.done).toBe(false);
  });

  it('只收目前這集之前、從第一集起連續看完的', () => {
    const done = new Set([1, 2, 3, 5]);
    const isDone = (n: number) => done.has(n);
    expect(leadingDone([1, 2, 3, 4, 5, 6], 6, isDone)).toBe(3);
    expect(leadingDone([1, 2, 3, 4], 3, isDone)).toBe(2);
    expect(leadingDone([1, 2, 3], 9, isDone)).toBe(0);
  });

  it('彈幕標題拆成片名、年份、類型、來源', () => {
    expect(
      splitDanmakuTitle('子夜归(普通话版)(2025)【电视剧】from tencent')
    ).toEqual({
      name: '子夜归(普通话版)',
      year: '2025',
      kind: '电视剧',
      from: '騰訊',
    });
    expect(splitDanmakuTitle('夜航【动漫】from 360').name).toBe('夜航');
    expect(splitDanmakuTitle('夜航(N/A)【动漫】from 360').year).toBe('');
    expect(splitDanmakuTitle('夜航【qq】')).toMatchObject({
      name: '夜航',
      from: '騰訊',
    });
  });
  it('來源：國語的在前，再來是快的，沒有這一集的往後，連不上的最後', () => {
    expect(speedKBps('1.5 MB/s')).toBe(1536);
    expect(speedKBps('未知')).toBe(0);
    expect([1536, 860, 210].map(speedWord)).toEqual(['快', '普通', '慢']);
    const rows = [
      { id: '連不上', bad: true, missing: false, mandarin: true, kbps: 0 },
      { id: '國語', bad: false, missing: false, mandarin: true, kbps: 210 },
      { id: '少這集', bad: false, missing: true, kbps: 3000 },
      { id: '沒測', bad: false, missing: false, kbps: 0 },
      { id: '快', bad: false, missing: false, kbps: 1536 },
    ];
    expect(rows.sort(compareSources).map((r) => r.id)).toEqual([
      '國語',
      '快',
      '沒測',
      '少這集',
      '連不上',
    ]);
  });
});
