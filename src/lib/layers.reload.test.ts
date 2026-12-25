import { setTimeout as sleep } from 'timers/promises';

it('面板開著時重新整理：退掉面板那一筆，按一次返回就回到前一頁', async () => {
  window.history.pushState({ uiLayer: 0 }, '', '/books');
  window.history.pushState({ uiPage: 'a', uiLayer: 0 }, '', '/books/search');
  window.history.pushState(
    { uiPage: 'a', uiLayer: 1, uiInner: true },
    '',
    '/books/search?lib=2'
  );
  const { finishNavigation } = await import('./layers');
  finishNavigation(false);
  await sleep(120);
  expect(window.history.state.uiLayer).toBe(0);
  // 網址留最新的
  expect(window.location.search).toBe('?lib=2');

  window.history.back();
  await sleep(120);
  expect(window.location.pathname).toBe('/books');
});
