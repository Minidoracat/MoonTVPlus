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

test('同一個詞的繁體、簡體寫法只留剛找的那個', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { addSearchHistory } = await import('./db.client');
  let saved = ['庆余年', '繁花'];
  await new Promise<void>((deleted) => {
    global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        saved = [JSON.parse(`${options.body}`).keyword, ...saved];
      } else if (options?.method === 'DELETE') {
        const word = new URL(url, 'http://x').searchParams.get('keyword');
        saved = saved.filter((text) => text !== word);
        deleted();
      }
      return { ok: true, status: 200, json: async () => saved } as Response;
    }) as typeof fetch;
    void addSearchHistory('慶餘年');
  });
  expect(saved).toEqual(['慶餘年', '繁花']);
});

test('新的沒存成功，就不拿掉原本那個寫法', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { addSearchHistory } = await import('./db.client');
  const fetched = jest.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') throw new Error('斷線');
    return { ok: true, status: 200, json: async () => ['庆余年'] } as Response;
  });
  global.fetch = fetched as unknown as typeof fetch;
  await addSearchHistory('慶餘年');
  expect(
    fetched.mock.calls.map(([, options]) => options?.method)
  ).not.toContain('DELETE');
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
