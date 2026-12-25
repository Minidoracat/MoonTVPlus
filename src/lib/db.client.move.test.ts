/** @jest-environment jsdom */
import type { PlayRecord } from './db.client';

jest.mock('./user-cache', () => ({}));

const record = { title: '夜航燈塔', index: 5, total_episodes: 12 } as PlayRecord;

/** 讓已經有結果的 Promise 接著往下跑 */
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

test.each([
  ['搬過去之後刪舊的沒成功', 'DELETE'],
  ['換走前最後一次沒存成功', 'POST'],
])('%s：過幾秒補做時不會寫回舊的', async (_, method) => {
  jest.useFakeTimers();
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { migratePlayRecord, savePlayRecord } = await import('./db.client');
  const saved: Record<string, PlayRecord> = {};
  let broken = true;
  global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
    if (broken && options?.method === method) {
      broken = false;
      throw new Error('斷線');
    }
    if (options?.method === 'POST') {
      const body = JSON.parse(`${options.body}`);
      saved[body.key] = body.record;
    } else {
      delete saved[new URL(url, 'http://x').searchParams.get('key') ?? ''];
    }
    return { ok: true, status: 200 } as Response;
  }) as typeof fetch;

  await savePlayRecord('a', '1', record);
  await migratePlayRecord('a', '1', 'b', '1', record);
  await settle();
  await savePlayRecord('b', '1', { ...record, index: 6 });
  jest.advanceTimersByTime(3000);
  await settle();
  jest.useRealTimers();
  expect(broken).toBe(false);
  expect(saved).toEqual({ 'b+1': { ...record, index: 6 } });
});

test('一直存不進去的時候，不會先把舊的刪掉', async () => {
  jest.useFakeTimers();
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { migratePlayRecord, savePlayRecord } = await import('./db.client');
  const removed: string[] = [];
  global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') throw new Error('斷線');
    removed.push(url);
    return { ok: true, status: 200 } as Response;
  }) as typeof fetch;

  await migratePlayRecord('c', '1', 'd', '1', record);
  await settle();
  await savePlayRecord('d', '1', { ...record, index: 6 });
  jest.advanceTimersByTime(3000);
  await settle();
  jest.useRealTimers();
  expect(removed).toEqual([]);
});

test('換過去又馬上換回來，前一次最後的刪除不會刪掉剛搬回來的紀錄', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { migratePlayRecord } = await import('./db.client');
  const saved: Record<string, PlayRecord> = { 'a+1': record };
  let release: () => void = () => undefined;
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(`${options.body}`);
      saved[body.key] = body.record;
      // 第一筆寫進去了，但回應很慢
      if (body.key === 'b+1') await slow;
    } else {
      delete saved[new URL(url, 'http://x').searchParams.get('key') ?? ''];
    }
    return { ok: true, status: 200 } as Response;
  }) as typeof fetch;

  await migratePlayRecord('a', '1', 'b', '1', record);
  await settle();
  expect(Object.keys(saved)).toEqual(['a+1', 'b+1']);
  await migratePlayRecord('b', '1', 'a', '1', record);
  release();
  await settle();
  expect(Object.keys(saved)).toEqual(['a+1']);
});

test.each([
  ['還是連不上，原本那筆留著', true, ['e+1']],
  ['連上了，只剩最後那筆', false, ['h+1']],
])('換了來源沒存成，又換一個，補做時%s', async (_, still, left) => {
  jest.useFakeTimers();
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  const { migratePlayRecord } = await import('./db.client');
  const saved: Record<string, PlayRecord> = { 'e+1': record };
  let broken = true;
  global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      if (broken) throw new Error('斷線');
      const body = JSON.parse(`${options.body}`);
      saved[body.key] = body.record;
    } else if (options?.method === 'DELETE') {
      delete saved[new URL(url, 'http://x').searchParams.get('key') ?? ''];
    }
    return { ok: true, status: 200, json: async () => saved } as Response;
  }) as typeof fetch;

  await migratePlayRecord('e', '1', 'g', '1', record);
  await settle();
  await migratePlayRecord('g', '1', 'h', '1', { ...record, index: 6 });
  broken = still;
  for (let i = 0; i < 3; i++) {
    jest.advanceTimersByTime(3000);
    await settle();
  }
  jest.useRealTimers();
  expect(Object.keys(saved)).toEqual(left);
});
