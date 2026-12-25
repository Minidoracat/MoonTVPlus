import { formatTVTime, getTVEpisodeName, landOn } from './utils';

describe('formatTVTime', () => {
  it('不到一小時只寫分秒，超過才寫小時', () => {
    expect(formatTVTime(2160)).toBe('36:00');
    expect(formatTVTime(6728)).toBe('1:52:08');
  });

  it('直播或還沒讀到長度時不會寫出 NaN', () => {
    expect(formatTVTime(NaN)).toBe('00:00');
    expect(formatTVTime(Infinity)).toBe('00:00');
  });
});

describe('getTVEpisodeName', () => {
  it('只是第幾集就不重複寫', () => {
    expect(getTVEpisodeName('第08集', 7)).toBe('');
    expect(getTVEpisodeName('8', 7)).toBe('');
    expect(getTVEpisodeName(undefined, 7)).toBe('');
  });

  it('真的有集名、或號碼對不起來時要留著', () => {
    expect(getTVEpisodeName('退潮以後', 7)).toBe('退潮以後');
    expect(getTVEpisodeName('HD中字', 1)).toBe('HD中字');
    expect(getTVEpisodeName('第20241108期', 0)).toBe('第20241108期');
  });
});

describe('landOn', () => {
  const spot = { index: 39, at: 600 };

  it('有那一集就從原本的時間接著播', () => {
    expect(landOn(65, spot)).toEqual({ index: 39, kept: null, startTime: 600 });
  });

  it('集數比較少時播最後一集的開頭，並記著原本看到哪裡', () => {
    expect(landOn(3, spot)).toEqual({ index: 2, kept: spot, startTime: 0 });
    expect(landOn(0, spot)).toEqual({ index: 0, kept: spot, startTime: 0 });
  });
});
