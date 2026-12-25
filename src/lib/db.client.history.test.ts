/** @jest-environment jsdom */
export {};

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
