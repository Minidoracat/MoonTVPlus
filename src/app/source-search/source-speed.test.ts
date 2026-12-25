import { bestOther, gradeProbe, testedAt } from './source-speed';

const ok = (loadSpeed: string) =>
  gradeProbe({ status: 'ok', result: { loadSpeed } });

describe('gradeProbe', () => {
  it('把兩種單位都換算成同一把尺', () => {
    expect(ok('2.4 MB/s')).toBe('fast');
    expect(ok('1100.0 KB/s')).toBe('fast');
    expect(ok('420.5 KB/s')).toBe('fair');
    expect(ok('0.2 MB/s')).toBe('slow');
  });

  it('播得動但量不到數字的不說它慢', () => {
    expect(ok('直连')).toBe('fair');
    expect(ok('未知')).toBe('fair');
  });

  it('等太久算慢，其他失敗才算連不上', () => {
    expect(gradeProbe({ status: 'fail', reason: '媒体加载超时' })).toBe('slow');
    expect(gradeProbe({ status: 'fail', reason: '媒体检测失败' })).toBe('down');
  });
});

describe('bestOther', () => {
  const sites = ['a', 'b', 'c', 'd'].map((key) => ({ key, name: key }));

  it('快的優先，不推薦自己和連不上的', () => {
    expect(
      bestOther(sites, 'd', { a: 'down', b: 'slow', c: 'fair', d: 'fast' })?.key
    ).toBe('c');
  });

  it('沒測過就照清單順序；全部連不上就不推薦', () => {
    expect(bestOther(sites, 'a', {})?.key).toBe('b');
    expect(
      bestOther(sites.slice(0, 3), 'a', { b: 'down', c: 'closed' })
    ).toBeUndefined();
  });
});

describe('testedAt', () => {
  it('跨過半夜就是昨天，不看有沒有滿 24 小時', () => {
    const now = new Date(2026, 9, 1, 0, 30).getTime();
    expect(testedAt(new Date(2026, 9, 1, 0, 5).getTime(), now)).toBe(
      '今天 00:05'
    );
    expect(testedAt(new Date(2026, 8, 30, 23, 50).getTime(), now)).toBe(
      '昨天 23:50'
    );
    expect(testedAt(new Date(2026, 8, 28, 9, 0).getTime(), now)).toBe(
      '9 月 28 日 09:00'
    );
  });
});
