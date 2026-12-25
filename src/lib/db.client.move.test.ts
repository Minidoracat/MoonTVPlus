/** @jest-environment jsdom */
import type { PlayRecord } from './db.client';

jest.mock('./user-cache', () => ({}));

const record = { title: '夜航燈塔', index: 5, total_episodes: 12 } as PlayRecord;

test('換過去又馬上換回來，前一次最後的刪除不會刪掉剛搬回來的紀錄', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { migratePlayRecord } = await import('./db.client');
  const saved: Record<string, PlayRecord> = { 'a+1': record };
  let release: () => void = () => undefined;
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  let deletes = 0;
  await new Promise<void>((bothDeleted) => {
    global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        const body = JSON.parse(`${options.body}`);
        saved[body.key] = body.record;
        // 第一筆寫進去了，但回應很慢
        if (body.key === 'b+1') await slow;
      } else {
        delete saved[new URL(url, 'http://x').searchParams.get('key') ?? ''];
        deletes += 1;
        if (deletes === 2) bothDeleted();
      }
      return { ok: true, status: 200 } as Response;
    }) as typeof fetch;

    void migratePlayRecord('a', '1', 'b', '1', record)
      .then(() => migratePlayRecord('b', '1', 'a', '1', record))
      .then(release);
  });
  expect(Object.keys(saved)).toEqual(['a+1']);
});
