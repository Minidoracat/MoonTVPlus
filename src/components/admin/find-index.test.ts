import { findSettings } from './find-index';

const names = (query: string, owner = true) =>
  findSettings(query, owner).flatMap((group) =>
    group.items.map((item) => item.name)
  );

test('別的說法、分段的字都找得到', () => {
  expect(names('忘記密碼')).toEqual(['幫人換密碼']);
  expect(names('tmdb 金鑰')).toEqual(['TMDB 金鑰']);
  expect(names('字幕顏色')).toEqual([]);
});

test('管理員找不到只有站長能用的項目', () => {
  expect(names('訂閱網址')).toEqual(['訂閱網址']);
  expect(names('訂閱網址', false)).toEqual([]);
  expect(names('恢復預設', false)).toEqual([]);
});

test('每一項的網址都讀得回參數', () => {
  for (const group of findSettings('', true)) {
    for (const { name, href } of group.items) {
      const params = new URL(href, 'https://example.com').searchParams;
      expect([name, Boolean(params.get('s'))]).toEqual([name, true]);
      expect([name, Boolean(params.get('at') || params.get('do'))]).toEqual([
        name,
        true,
      ]);
    }
  }
});
