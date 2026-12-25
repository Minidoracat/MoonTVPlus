import { readFileSync } from 'node:fs';

/** 照瀏覽器的樣子載入 public/push-sw.js，要它存離線頁，回傳存了哪些檔 */
const savedFiles = async (html: string) => {
  const listeners: Record<string, (event: unknown) => void> = {};
  const saved: string[] = [];
  const cache = {
    match: async () => undefined,
    addAll: async (files: string[]) => saved.push(...files),
    put: async (path: string) => saved.push(path),
  };
  const response = { ok: true, redirected: false, text: async () => html };
  new Function(
    'self',
    'caches',
    'fetch',
    readFileSync('public/push-sw.js', 'utf8')
  )(
    {
      addEventListener: (name: string, run: (event: unknown) => void) => {
        listeners[name] = run;
      },
    },
    { open: async () => cache, keys: async () => [] },
    async () => ({ ...response, clone: () => response })
  );
  await new Promise((waitUntil) => {
    listeners.message({
      data: { type: 'SAVE_OFFLINE_PAGE', build: 'b1' },
      waitUntil,
    });
  });
  return saved;
};

test('檔名被切在兩段資料中間，還是存完整的檔名', async () => {
  const html =
    '<script src="/_next/static/chunks/main-1a.js"></script>' +
    '<script>self.__next_f.push([1,"\\"static/chunks/12-ab.js\\",\\"static/chunks/70"])</script>' +
    '<script>self.__next_f.push([1,"99-3c.js\\",\\"static/css/x.css\\""])</script>';
  expect(await savedFiles(html)).toEqual([
    '/_next/static/chunks/main-1a.js',
    '/_next/static/chunks/12-ab.js',
    '/_next/static/chunks/7099-3c.js',
    '/_next/static/css/x.css',
    '/offline',
  ]);
});
