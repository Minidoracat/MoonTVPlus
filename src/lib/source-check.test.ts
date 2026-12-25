import { packSourceCheck, readSourceCheck } from './source-check';

const source = (key: string, api = `https://${key}.example/api`) => ({
  key,
  name: `來源 ${key}`,
  api,
});

describe('影片來源的檢查結果', () => {
  const sources = [source('a'), source('b'), source('c')];
  const raw = packSourceCheck(
    { a: 'ok', b: 'bad', c: 'empty', gone: 'bad', a2: 'nonsense' },
    sources,
    1000
  );

  it('存了再讀回來，不認得的來源和狀態不留', () => {
    expect(readSourceCheck(raw, sources)).toEqual({
      checkedAt: 1000,
      bad: [{ key: 'b', name: '來源 b' }],
      results: { a: 'ok', b: 'bad', c: 'empty' },
    });
  });

  it('網址換過或刪掉的來源，舊結果不算數', () => {
    const now = [source('a'), source('b', 'https://new.example/api')];
    expect(readSourceCheck(raw, now)).toEqual({
      checkedAt: 1000,
      bad: [],
      results: { a: 'ok' },
    });
  });

  it('已經停用的來源不列進要處理的', () => {
    const now = [{ ...source('b'), disabled: true }];
    const check = readSourceCheck(raw, now);
    expect(check.bad).toEqual([]);
    expect(check.results).toEqual({ b: 'bad' });
  });

  it('從來沒檢查過', () => {
    expect(readSourceCheck(null, sources)).toEqual({
      checkedAt: null,
      bad: [],
      results: {},
    });
  });
});
