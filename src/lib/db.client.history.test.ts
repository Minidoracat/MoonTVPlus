/** @jest-environment jsdom */
export {};

beforeEach(() => {
  jest.resetModules();
  localStorage.clear();
});

jest.mock('./user-cache', () => ({}));
jest.mock('./danmaku/traditional-to-simplified', () => ({
  loadTraditionalToSimplifiedConverter: async () => (text: string) =>
    text.replace(/慶/g, '庆').replace(/餘/g, '余'),
}));

test('主機拿掉另一種寫法，畫面跟著拿掉；等的時候又搜了別的就不動', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  document.cookie = `auth=${encodeURIComponent('{"username":"me"}')}`;
  const { addSearchHistory, getSearchHistory } = await import('./db.client');
  let saved = ['庆余年', '繁花'];
  let answer: () => void = () => undefined;
  global.fetch = jest.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      const { keyword } = JSON.parse(`${options.body}`);
      saved = [keyword, ...saved.filter((word) => word !== '庆余年')];
      const now = saved;
      if (keyword === '三體') await new Promise<void>((r) => (answer = r));
      return { ok: true, status: 200, json: async () => now } as Response;
    }
    return { ok: true, status: 200, json: async () => saved } as Response;
  }) as typeof fetch;
  expect(await getSearchHistory()).toEqual(['庆余年', '繁花']);
  await addSearchHistory('慶餘年');
  expect(await getSearchHistory()).toEqual(['慶餘年', '繁花']);

  const slow = addSearchHistory('三體');
  await addSearchHistory('漫長的季節');
  answer();
  await slow;
  expect(await getSearchHistory()).toEqual([
    '漫長的季節',
    '三體',
    '慶餘年',
    '繁花',
  ]);
});

test('在特殊入口搜的，記好時已經回到一般頁，一般搜尋頁不會收到', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  window.history.replaceState({}, '', '/under');
  const { addSearchHistory, getSearchHistory } = await import('./db.client');
  const told = jest.fn();
  window.addEventListener('searchHistoryUpdated', told);
  const adding = addSearchHistory('甲');
  window.history.replaceState({}, '', '/search');
  await adding;
  expect(told).not.toHaveBeenCalled();
  window.history.replaceState({}, '', '/under');
  expect(await getSearchHistory()).toEqual(['甲']);
  window.history.replaceState({}, '', '/');
});

test('只存在瀏覽器時，換一種寫法再搜不會多擠掉一個', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'localstorage' } });
  const { addSearchHistory, getSearchHistory } = await import('./db.client');
  const others = Array.from({ length: 19 }, (_, at) => `片${at}`);
  for (const word of ['庆余年', ...others].reverse()) {
    await addSearchHistory(word);
  }
  await addSearchHistory('慶餘年');
  expect(await getSearchHistory()).toEqual(['慶餘年', ...others]);
});
