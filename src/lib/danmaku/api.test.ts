import { loadDanmakuSettings } from './api';

it('以前存的設定沒有新的兩項時補上預設，彈幕外掛少了會直接丟錯', () => {
  localStorage.setItem('danmaku_settings', JSON.stringify({ fontSize: 30 }));
  expect(loadDanmakuSettings()).toMatchObject({
    fontSize: 30,
    modes: [0, 1, 2],
    antiOverlap: true,
  });
});
