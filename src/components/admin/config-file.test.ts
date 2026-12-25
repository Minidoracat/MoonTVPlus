import { checkConfigFile, findJsonError, mergeConfigFile } from './config-file';

test.each([
  ['{\n  "a": 1\n  "b": 2\n}', '第 2 行後面少一個逗號'],
  ['{\n  "a": [1, 2,],\n  "b": 2\n}', '第 2 行最後多了一個逗號'],
  ['{\n  "a": "x,\n  "b": 2\n}', '第 2 行的引號沒有關好'],
  ["{\n  'a': 1\n}", '第 2 行要用雙引號 "'],
  ['{\n  a: 1\n}', '第 2 行有看不懂的字'],
  ['{\n  "a" 1\n}', '第 2 行的名稱後面少一個冒號'],
  ['{\n  "a": \n}', '第 2 行後面少了內容'],
  ['{\n  "a": 1 // 說明\n}', '第 2 行不能寫註解'],
  ['{\n  "a": 1\n', '第 2 行後面少一個 }'],
  ['{}\n{}', '第 2 行多了一段內容'],
  ['{\n  "a": 01\n}', '第 2 行有看不懂的字'],
])('%j 說得出哪一行', (text, title) => {
  expect(() => JSON.parse(text)).toThrow();
  expect(findJsonError(text)?.title).toBe(title);
});

test.each([
  '{}',
  ' [1, -2.5e3, true, null, "a\\"\\u4e2d{", {"b": []}] \n',
  '"字"',
])('%j 是對的', (text) => {
  expect(() => JSON.parse(text)).not.toThrow();
  expect(findJsonError(text)).toBeNull();
});

test('數得出來源和分類', () => {
  expect(
    checkConfigFile('{"api_site":{"a":{},"b":{}},"custom_category":[{}]}')
  ).toEqual({ ok: true, sources: 2, categories: 1 });
  expect(checkConfigFile('[]')).toMatchObject({ ok: false });
});

test('上傳只加沒有的來源，原本的分類留著', () => {
  const merged = mergeConfigFile(
    '{"custom_category":[1],"api_site":{"a":{"api":"x"},"b":{"api":"y"}}}',
    '{"api_site":{"c":{"api":"x"},"b":{"api":"z"},"d":{"api":"w"}}}'
  );
  expect(merged).toMatchObject({
    total: 3,
    added: 2,
    skipped: 1,
    replaced: 1,
    others: false,
  });
  expect(JSON.parse(merged?.text ?? '')).toEqual({
    custom_category: [1],
    api_site: { a: { api: 'x' }, b: { api: 'z' }, d: { api: 'w' } },
  });
  expect(mergeConfigFile('', '{"cache_time":1}')).toBeNull();
});
