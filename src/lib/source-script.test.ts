let made = 0;
jest.mock('nanoid', () => ({ nanoid: () => `id-${++made}` }));
jest.mock('cheerio/slim', () => ({}));

const store = new Map<string, string>();
jest.mock('@/lib/db', () => ({
  db: {
    getGlobalValue: async (key: string) => store.get(key) ?? null,
    setGlobalValue: async (key: string, value: string) => {
      store.set(key, value);
    },
  },
}));

import { listSourceScripts, saveSourceScript } from './source-script';

it('代號不能和別支一樣，新增和編輯都擋；自己的代號不變可以存', async () => {
  const a = await saveSourceScript({ key: 'a', name: '甲', code: '1' });
  await saveSourceScript({ key: 'b', name: '乙', code: '2' });

  await expect(
    saveSourceScript({ key: 'b', name: '丙', code: '3' })
  ).rejects.toThrow('代號「b」');
  await expect(
    saveSourceScript({ id: a.id, key: 'b', name: '甲', code: '1' })
  ).rejects.toThrow('代號「b」');

  await saveSourceScript({ id: a.id, key: 'a', name: '甲改', code: '4' });
  const saved = await listSourceScripts();
  expect(saved.map(({ key, name }) => `${key} ${name}`).sort()).toEqual([
    'a 甲改',
    'b 乙',
  ]);
});
