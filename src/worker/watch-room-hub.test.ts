/** @jest-environment <rootDir>/jest.node-fetch-env.js */
import { createHmac, webcrypto } from 'crypto';
import { NextRequest } from 'next/server';

import { GET } from '@/app/api/watch-room-auth/route';
import { middleware } from '@/middleware';

import type { DurableObjectState, ExecutionContext } from './cf-runtime';
import { LOGIN_HEADER, WatchRoomHub } from './watch-room-hub';
import worker from '../../cloudflare-worker';

import type { Room } from '@/types/watch-room';

type Listener = (...args: unknown[]) => void;
type Answer = { success: boolean; error?: string; room: Room };
interface Client {
  id: string;
  /** 伺服器送到這個連線的每一樣東西，照網路上的樣子 */
  got: string[];
  send: (event: string, ...args: unknown[]) => void;
  ask: <T = Answer>(event: string, ...args: unknown[]) => T;
}

// server.js 一載入就開站，所以把 Next、HTTP、Socket.IO 換成假的，只留觀影室的邏輯
let mockOnConnection: Listener;
let mockRequireLogin: (
  socket: unknown,
  next: (error?: Error) => void
) => Promise<void>;
const mockSockets = new Map<string, { rooms: Set<string>; emit: Listener }>();
const mockTo = (target: string, except?: string) => ({
  emit: (...args: unknown[]) =>
    mockSockets.forEach((socket, id) => {
      if (id !== except && (id === target || socket.rooms.has(target))) {
        socket.emit(...args);
      }
    }),
});
jest.mock('next', () => () => ({
  getRequestHandler: () => undefined,
  prepare: () => Promise.resolve(),
}));
jest.mock('http', () => ({
  ...jest.requireActual('http'),
  createServer: () => ({ once: () => ({ listen: () => undefined }) }),
}));
jest.mock('socket.io', () => ({
  Server: class {
    use = (guard: typeof mockRequireLogin) => {
      mockRequireLogin = guard;
    };
    on = (_event: string, listener: Listener) => {
      mockOnConnection = listener;
    };
    to = mockTo;
  },
}));

const nodeClient = (): Client => {
  const id = `node-${mockSockets.size}`;
  const got: string[] = [];
  const rooms = new Set<string>();
  const listeners = new Map<string, Listener>();
  const emit = (...args: unknown[]) => got.push(JSON.stringify(args));
  const send: Client['send'] = (event, ...args) =>
    listeners.get(event)?.(...args);
  mockSockets.set(id, { rooms, emit });
  mockOnConnection({
    id,
    emit,
    on: (event: string, listener: Listener) => listeners.set(event, listener),
    join: (room: string) => rooms.add(room),
    leave: (room: string) => rooms.delete(room),
    to: (room: string) => mockTo(room, id),
  });
  return {
    id,
    got,
    send,
    ask: (event, ...args) => {
      send(event, ...args, emit);
      return JSON.parse(got[got.length - 1])[0];
    },
  };
};

/** 站本身：真的 middleware 加上真的 /api/watch-room-auth */
const mockSite = jest.fn(async (input: string | Request, init?: object) => {
  const request = new NextRequest(input, init);
  const response = await middleware(request);
  return response.headers.get('x-middleware-next') ? GET(request) : response;
});
jest.mock(
  '../../.open-next/worker.js',
  () => ({
    __esModule: true,
    default: { fetch: (request: Request) => mockSite(request) },
  }),
  { virtual: true }
);

const mockWires: { got: string[]; receive: Listener }[] = [];
const mockPair = () => {
  const wire = { got: [] as string[], receive: (() => undefined) as Listener };
  mockWires.push(wire);
  return {
    1: {
      accept: () => undefined,
      close: () => undefined,
      send: (frame: string) => wire.got.push(frame),
      addEventListener: (type: string, listener: Listener) => {
        if (type === 'message') wire.receive = listener;
      },
    },
  };
};
jest.mock('./cf-runtime', () => ({
  WebSocketPair: function () {
    return mockPair();
  },
}));

const hub = new WatchRoomHub(
  {
    storage: { setAlarm: () => Promise.resolve() },
  } as unknown as DurableObjectState,
  null
);
const workerClient = (): Client => {
  void hub.fetch({
    headers: new Map([
      ['Upgrade', 'websocket'],
      [LOGIN_HEADER, '200'],
    ]),
  } as unknown as Request);
  const { got, receive } = mockWires[mockWires.length - 1];
  return {
    id: JSON.parse(got[0].slice(1)).sid,
    got,
    send: (event, ...args) =>
      receive({ data: `42${JSON.stringify([event, ...args])}` }),
    ask: (event, ...args) => {
      receive({ data: `421${JSON.stringify([event, ...args])}` });
      return JSON.parse(got[got.length - 1].slice(3))[0];
    },
  };
};

beforeAll(async () => {
  Object.assign(globalThis, {
    crypto: webcrypto,
    fetch: mockSite,
    // 只有 Workers 准許回 101
    Response: class extends Response {
      constructor(body: BodyInit | null, init?: ResponseInit) {
        super(body, init?.status === 101 ? undefined : init);
      }
    },
  });
  Object.assign(process.env, {
    NEXT_PUBLIC_STORAGE_TYPE: 'localstorage',
    WATCH_ROOM_ENABLED: 'true',
    WATCH_ROOM_SERVER_TYPE: 'internal',
    ENABLE_TV_MODE: 'false',
    PASSWORD: 'site-secret',
  });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  // 定時清房間會讓測試結束不了
  jest
    .spyOn(global, 'setInterval')
    .mockReturnValue(0 as unknown as NodeJS.Timeout);
  jest.requireActual('../../server.js');
  await new Promise(setImmediate);
});

describe.each([
  ['server.js', nodeClient],
  ['watch-room-hub.ts', workerClient],
])('%s', (_name, connect) => {
  const open = (owner: Client) =>
    owner.ask('room:create', {
      name: '週末電影夜',
      description: '',
      password: 'abc-secret',
      isPublic: true,
      roomType: 'sync',
      userName: '房主',
    }).room;
  const join = (client: Client, roomId: string, extra: object) =>
    client.ask('room:join', {
      roomId,
      userName: '家人',
      password: 'abc-secret',
      ...extra,
    });

  it('密碼、房主憑證、房主的播放網址都不會送給別人', () => {
    const owner = connect();
    const friend = connect();
    const stranger = connect();
    const { id, ownerToken, hasPassword } = open(owner);
    expect(ownerToken).toBeTruthy();
    expect(hasPassword).toBe(true);

    expect(join(friend, id, { password: 'xxx' }).error).toBe('密码错误');
    expect(join(friend, id, {}).room).toMatchObject({ id, hasPassword: true });
    const film = {
      type: 'play',
      url: '/api/emby/play/owner-sub-token/a.mkv',
      videoId: '1',
      source: 'emby',
      videoName: '夜航燈塔',
    };
    const listed = () =>
      stranger.ask<Room[]>('room:list').find((room) => room.id === id);
    const channel = { type: 'live', channelId: 'c1', source: 'home' };
    owner.send('live:change', {
      ...channel,
      channelUrl: 'http://tv.example/owner-sub-token/1.ts',
    });
    expect(listed()?.currentState).toEqual({ ...channel, channelUrl: '' });
    owner.send('live:change', { ...channel, channelUrl: 'huya:1002' });
    expect(listed()?.currentState).toMatchObject({ channelUrl: 'huya:1002' });
    owner.send('play:change', film);
    owner.send('play:update', film);
    join(connect(), id, { userName: '晚到的人' });
    expect(listed()).toMatchObject({
      hasPassword: true,
      ownerName: '房主',
      currentState: { type: 'play', videoId: '1', videoName: '夜航燈塔' },
    });

    const seen = [friend, stranger].flatMap((client) => client.got).join('\n');
    expect(seen).toContain('play:change');
    expect(seen).toContain('play:update');
    expect(seen).toContain('live:change');
    for (const secret of [
      'abc-secret',
      ownerToken as string,
      'owner-sub-token',
      'lastOwnerHeartbeat',
    ]) {
      expect(seen).not.toContain(secret);
    }
  });

  it('帶著憑證重連還是房主；沒有憑證，用同一個名字也進不來', () => {
    const { id, ownerToken } = open(connect());
    const back = connect();
    const again = join(back, id, { userName: '房主', ownerToken });
    expect(again.room.ownerId).toBe(back.id);
    expect(again.room).not.toHaveProperty('ownerToken');

    const fake = join(connect(), id, { userName: '房主', ownerToken: 'x' });
    expect(fake.error).toMatch('你是该房间房主');
  });
});

/** 帶著 cookie 連線，回傳被拒絕的理由；連上了就沒有 */
const nodeRefusal = async (cookie: string, close = jest.fn()) => {
  const socket = { handshake: { headers: { cookie } }, conn: { close } };
  const error = await new Promise<Error | undefined>((resolve) => {
    void mockRequireLogin(socket, resolve);
  });
  return error?.message;
};
const knock = (cookie: string) =>
  worker.fetch(
    new Request('https://tv.example/socket.io/?EIO=4&transport=websocket', {
      // 外面自己說登入過了不算數
      headers: { Upgrade: 'websocket', [LOGIN_HEADER]: '200', cookie },
    }),
    { WATCH_ROOM: { idFromName: () => 'hub', get: () => hub } },
    {} as ExecutionContext
  );
const workerRefusal = async (cookie: string) => {
  await knock(cookie);
  const { got, receive } = mockWires[mockWires.length - 1];
  receive({ data: '40' });
  receive({ data: '421["room:list"]' });
  const refused = got.find((frame) => frame.startsWith('44'));
  if (refused) expect(got).toHaveLength(2);
  else expect(got[2]).toMatch(/^431\[/);
  return refused && JSON.parse(refused.slice(2)).message;
};

describe.each([
  ['server.js', nodeRefusal],
  ['cloudflare-worker.ts', workerRefusal],
])('%s 只讓有登入的人連', (_name, refusal) => {
  const cookie = (auth: object) =>
    `theme=dark; auth=${encodeURIComponent(JSON.stringify(auth))}`;
  const signed = (hoursAgo: number) => {
    const timestamp = Date.now() - hoursAgo * 60 * 60 * 1000;
    const who = { username: '家人甲', role: 'user', timestamp };
    return {
      ...who,
      signature: createHmac('sha256', 'site-secret')
        .update(JSON.stringify(who))
        .digest('hex'),
      tokenId: 't',
      refreshToken: 'r',
      refreshExpires: Date.now() + 60_000,
    };
  };

  it('只設密碼的站', async () => {
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'localstorage';
    const good = { username: 'default', password: 'site-secret' };
    expect(await refusal(cookie(good))).toBeUndefined();
    expect(await refusal('')).toBe('未登录');
    expect(await refusal(cookie({ username: 'demo' }))).toBe('未登录');
    expect(await refusal(cookie({ ...good, password: 'x' }))).toBe('未登录');
  });

  it('有帳號的站', async () => {
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'kvrocks';
    const good = signed(0);
    expect(await refusal(cookie(good))).toBeUndefined();
    expect(await refusal('')).toBe('未登录');
    expect(await refusal(cookie({ username: 'demo' }))).toBe('未登录');
    expect(await refusal(cookie({ ...good, username: 'demo' }))).toBe('未登录');
    expect(await refusal(cookie(signed(5)))).toBe('未登录');
  });
});

it('問不到登入狀態時是斷線，不說沒登入，瀏覽器才會照常重連', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockSite.mockRejectedValueOnce(new Error('連不到'));
  const close = jest.fn();
  await nodeRefusal('auth=x', close);
  expect(close).toHaveBeenCalledTimes(1);

  const wires = mockWires.length;
  mockSite.mockResolvedValueOnce(new Response(null, { status: 500 }) as never);
  expect((await knock('auth=x')).status).toBe(503);
  expect(mockWires).toHaveLength(wires);
});
