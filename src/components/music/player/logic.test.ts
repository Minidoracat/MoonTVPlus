import { lineAt, minutesText, nextIndex, parseLyric } from './logic';

describe('parseLyric', () => {
  it('配上翻譯，副歌重複的時間各成一句，照時間排好', () => {
    expect(
      parseLyric(
        '[ti:歌名]\n[00:10.50][01:00.5]副歌\n[00:05]第一句\n[00:07.00]',
        '[00:05]first'
      )
    ).toEqual([
      { time: 5, text: '第一句', translation: 'first' },
      { time: 10.5, text: '副歌', translation: undefined },
      { time: 60.5, text: '副歌', translation: undefined },
    ]);
  });

  it('純音樂沒有時間軸，就是沒有歌詞', () => {
    expect(parseLyric('純音樂，請欣賞')).toEqual([]);
    expect(parseLyric(undefined, undefined)).toEqual([]);
  });
});

test('lineAt 找得到現在唱的那一句', () => {
  const lines = parseLyric('[00:05]一\n[00:10]二');
  expect([0, 5, 9.9, 10, 99].map((time) => lineAt(lines, time))).toEqual([
    -1, 0, 0, 1, 1,
  ]);
});

test('minutesText 整點不寫 0 分鐘，不到一小時不寫小時', () => {
  expect([45, 60, 90].map(minutesText)).toEqual([
    '45 分鐘',
    '1 小時',
    '1 小時 30 分鐘',
  ]);
});

describe('nextIndex', () => {
  it('列表循環：最後一首接回第一首，移除的那首播完從頭開始', () => {
    expect(nextIndex(3, 0, false)).toBe(1);
    expect(nextIndex(3, 2, false)).toBe(0);
    expect(nextIndex(3, -1, false)).toBe(0);
    expect(nextIndex(0, -1, false)).toBe(-1);
  });

  it('隨機播放：抽得到其他每一首，不會抽到自己', () => {
    const picks = [0, 0.4, 0.7, 0.99].map((value) =>
      nextIndex(4, 1, true, () => value)
    );
    expect(new Set(picks)).toEqual(new Set([0, 2, 3]));
    expect(nextIndex(1, 0, true)).toBe(0);
  });
});
