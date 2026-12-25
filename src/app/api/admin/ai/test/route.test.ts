import type { NextRequest } from 'next/server';

import { POST } from './route';

let mockUser: { username: string } | null;
const mockGetUser = jest.fn();

jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/auth', () => ({ getAuthInfoFromCookie: () => mockUser }));
jest.mock('@/lib/db', () => ({
  db: { getUserInfoV2: (name: string) => mockGetUser(name) },
}));

const KEY = 'sk-secret';
const mockFetch = jest.fn();
const reply = (status: number, body: unknown) =>
  mockFetch.mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => body,
  });

async function run(input: Record<string, string>) {
  const response = await POST({
    json: async () => ({ ApiKey: KEY, Model: 'm', ...input }),
  } as unknown as NextRequest);
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  global.fetch = mockFetch;
  AbortSignal.timeout ??= () => new AbortController().signal;
  mockUser = { username: 'admin' };
  mockGetUser.mockResolvedValue({ role: 'admin', banned: false });
  mockFetch.mockReset();
});

test('網址拼法和真正送出時一樣', async () => {
  reply(200, { choices: [{}] });
  await run({ BaseURL: 'https://a.example/v1/' });
  await run({ Protocol: 'openai-responses', BaseURL: 'https://a.example/v1' });
  await run({ Protocol: 'claude', BaseURL: 'https://b.example' });
  await run({ Protocol: 'claude', BaseURL: 'https://b.example/v1' });
  expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
    'https://a.example/v1/chat/completions',
    'https://a.example/v1/responses',
    'https://b.example/v1/messages',
    'https://b.example/v1/messages',
  ]);
});

test('錯誤訊息裡的金鑰不會傳回畫面', async () => {
  reply(500, { error: { message: `bad key ${KEY}` } });
  const { status, body } = await run({ BaseURL: 'https://a.example/v1' });
  expect(status).toBe(502);
  expect(body.error).toContain('bad key');
  expect(JSON.stringify(body)).not.toContain(KEY);
});

test('模型下架時說是模型名稱，不管服務回哪個代碼', async () => {
  reply(400, { error: { message: 'unknown provider for model m' } });
  const { body } = await run({ BaseURL: 'https://a.example/v1' });
  expect(body.error).toContain('模型名稱');
});

test('有回應但不是 AI 服務，不能算連上', async () => {
  reply(200, { hello: 'world' });
  const { status } = await run({ BaseURL: 'https://a.example' });
  expect(status).toBe(502);
});

test('一般使用者和沒登入的人不能測', async () => {
  mockGetUser.mockResolvedValue({ role: 'user', banned: false });
  expect((await run({ BaseURL: 'https://a.example' })).status).toBe(401);
  mockUser = null;
  expect((await run({ BaseURL: 'https://a.example' })).status).toBe(401);
  expect(mockFetch).not.toHaveBeenCalled();
});
