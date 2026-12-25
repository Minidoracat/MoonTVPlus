import type { NextRequest } from 'next/server';

import type { MovieRequest } from '@/lib/types';

import { GET as GET_ONE } from './[id]/route';
import { GET, POST } from './route';

let mockAuth: { username: string; role: string };
let mockSaved: MovieRequest;

jest.mock('nanoid', () => ({ nanoid: () => 'new' }));
jest.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status: number }) {
      return { status: init?.status ?? 200, json: async () => body };
    }
  },
}));
jest.mock('@/lib/auth', () => ({ getAuthInfoFromCookie: () => mockAuth }));
jest.mock('@/lib/config', () => ({
  getConfig: async () => ({ SiteConfig: {} }),
}));
jest.mock('@/lib/db', () => ({
  getStorage: () => ({
    getUserMovieRequests: async () => ['r1'],
    getMovieRequest: async () => mockSaved,
    getAllMovieRequests: async () => [mockSaved],
    updateMovieRequest: async (_id: string, next: MovieRequest) => {
      mockSaved = next;
    },
    addUserMovieRequest: async () => undefined,
    addNotification: async () => undefined,
  }),
}));

const get = async (query = '') => {
  const url = `http://x/api/movie-requests${query}`;
  const { requests } = await (await GET({ url } as NextRequest)).json();
  return requests[0];
};
const getOne = async () => {
  const response = await GET_ONE({} as NextRequest, { params: { id: 'r1' } });
  return (await response.json()).request;
};

beforeEach(() => {
  mockAuth = { username: 'me', role: 'user' };
  mockSaved = {
    id: 'r1',
    title: '海上',
    mediaType: 'movie',
    requestedBy: ['amy', 'bob'],
    requestCount: 2,
    status: 'pending',
    createdAt: 1,
    updatedAt: 1,
  };
});

it('一般使用者拿得到人數，拿不到是誰求的', async () => {
  for (const request of [
    await get(),
    await get('?detail=true'),
    await get('?my=true'),
    await getOne(),
  ]) {
    expect(request).toMatchObject({ requestCount: 2, requestedBy: [] });
  }
});

it.each(['admin', 'owner'])('%s 看得到是誰求的', async (role) => {
  mockAuth.role = role;
  expect((await get()).requestedBy).toEqual(['amy', 'bob']);
  expect((await getOne()).requestedBy).toEqual(['amy', 'bob']);
  expect((await get('?detail=false')).requestedBy).toEqual([]);
});

it('加入別人的求片：回應不帶名單，存起來的名單要完整', async () => {
  const response = await POST({
    json: async () => ({ title: '海上', mediaType: 'movie' }),
  } as unknown as NextRequest);
  expect((await response.json()).request).toMatchObject({
    requestCount: 3,
    requestedBy: [],
  });
  expect(mockSaved.requestedBy).toEqual(['amy', 'bob', 'me']);
});
