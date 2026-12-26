import type { NextRequest } from 'next/server';

import { POST } from './route';

const mockFind = jest.fn();
jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/bangumi-names.server', () => ({
  findBangumiNames: (films: unknown) => mockFind(films),
}));

const send = async (body: unknown) =>
  (
    await POST({
      json: async () => {
        if (body === undefined) throw new Error('不是 JSON');
        return body;
      },
    } as unknown as NextRequest)
  ).status;

it('格式不對的不拿去問 Bangumi', async () => {
  const film = { title: 'リラックマ', year: 2026 };
  for (const body of [
    undefined,
    null,
    {},
    { films: 'リラックマ' },
    { films: [null] },
    { films: [{ title: ' ' }] },
    { films: [{ title: 'あ'.repeat(201) }] },
    { films: [{ ...film, year: '2026' }] },
    { films: Array(41).fill(film) },
  ]) {
    expect(await send(body)).toBe(400);
  }
  expect(mockFind).not.toHaveBeenCalled();

  mockFind.mockResolvedValue([null, null]);
  expect(await send({ films: [film, { title: 'mofusand' }] })).toBe(200);
});
