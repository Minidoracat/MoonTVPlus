import { act, renderHook } from '@testing-library/react';

import { watchRoomSocketManager } from '@/lib/watch-room-socket';

import { getStoredRoomInfo, useWatchRoom } from './useWatchRoom';

import type { Room } from '@/types/watch-room';

// 監聽用真的 Socket，才看得出「拿掉監聽」會不會把別人的一起拿掉；只有網路是假的
const mockSocket = jest
  .requireActual('socket.io-client')
  .io('http://tv.example', { autoConnect: false });
jest.mock('socket.io-client', () => ({ io: () => mockSocket }));

const room = (id: string): Room => ({
  id,
  name: '週末電影夜',
  description: '',
  hasPassword: false,
  isPublic: true,
  roomType: 'music',
  ownerId: 'someone',
  ownerName: '房主',
  memberCount: 2,
  currentState: null,
  createdAt: 0,
});
const joined = (id: string) => ({ success: true, room: room(id), members: [] });
const ask = jest.fn();
const onRejoin = jest.fn();
let seq = 0;

const fire = (event: string, ...args: unknown[]) =>
  act(async () => {
    mockSocket
      .listeners(event)
      .slice()
      .forEach((listener: (...all: unknown[]) => void) =>
        listener.apply(mockSocket, args)
      );
  });
const online = async () => {
  mockSocket.id = `s${(seq += 1)}`;
  mockSocket.connected = true;
  await fire('connect');
  await act(async () => {
    jest.advanceTimersByTime(300);
  });
};
const offline = () => {
  mockSocket.connected = false;
  return fire('disconnect');
};

/** 連上、進到 R1 */
const inRoom = async () => {
  const { result } = renderHook(() =>
    useWatchRoom(undefined, undefined, onRejoin)
  );
  act(() => {
    void result.current.connect({ enabled: true, serverType: 'internal' });
  });
  await online();
  ask.mockResolvedValueOnce(joined('R1'));
  await act(async () => {
    await result.current.joinRoom({ roomId: 'R1', userName: '家人甲' });
  });
  ask.mockReset();
  return result;
};

beforeAll(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  Object.assign(mockSocket, {
    connect: jest.fn(),
    disconnect: jest.fn(),
    emit: jest.fn(),
    timeout: () => ({ emitWithAck: ask }),
  });
});
beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  watchRoomSocketManager.disconnect();
  mockSocket.off();
  mockSocket.connected = false;
  localStorage.clear();
});

it('登入 4 小時過期一次，每一次都會補登入再連', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
  const failed = jest.fn();
  watchRoomSocketManager.setReconnectFailedCallback(failed);
  await inRoom();
  ask.mockResolvedValue(joined('R1'));
  for (let time = 1; time <= 3; time += 1) {
    await fire('play:update', { type: 'play' });
    await offline();
    await fire('connect_error', new Error('未登录'));
    expect(mockSocket.connect).toHaveBeenCalledTimes(time);
    await online();
  }
  expect(failed).not.toHaveBeenCalled();
});

it('重新連上只加入一次；問到一半又斷線，下次連上會再問', async () => {
  const result = await inRoom();
  await offline();
  ask.mockRejectedValueOnce(new Error('socket has been disconnected'));
  await online();
  await offline();
  expect(result.current.currentRoom?.id).toBe('R1');
  expect(onRejoin).not.toHaveBeenCalled();

  ask.mockResolvedValue(joined('R1'));
  await online();
  await act(async () => {
    await result.current.connect({ enabled: true, serverType: 'internal' });
    jest.advanceTimersByTime(300);
  });
  expect(ask).toHaveBeenCalledTimes(2);
  expect(onRejoin.mock.calls).toEqual([[true]]);
});

it('斷線時房間關掉了：伺服器說了才算，不會停在一間不存在的房', async () => {
  const result = await inRoom();
  await offline();
  ask.mockResolvedValueOnce({ success: false, error: '房间不存在' });
  await online();
  expect(onRejoin.mock.calls).toEqual([[false]]);
  expect(result.current.currentRoom).toBeNull();
  expect(getStoredRoomInfo()).toBeNull();
});

it('換到電腦：電腦記住新的憑證；手機不再是房主，但留著舊憑證才回得來', async () => {
  const result = await inRoom();
  const mine = { ...room('R2'), ownerId: mockSocket.id };
  ask.mockResolvedValueOnce({
    success: true,
    room: { ...mine, ownerToken: 'new' },
    members: [],
  });
  const data = { roomId: 'R2', userName: '房主', ownerToken: 'old' };
  await act(async () => {
    await result.current.joinRoom({ ...data, takeover: true });
  });
  expect(result.current.isOwner).toBe(true);
  expect(getStoredRoomInfo()?.ownerToken).toBe('new');

  await fire('room:member-joined', { id: mockSocket.id, isOwner: false });
  expect(result.current.isOwner).toBe(false);
  await offline();
  // 舊版的站外伺服器會把房主憑證送給每個人，不能收下
  ask.mockResolvedValueOnce({
    success: true,
    room: { ...room('R2'), ownerToken: 'leaked' },
    members: [],
  });
  await online();
  expect(getStoredRoomInfo()?.ownerToken).toBe('new');
  expect(result.current.currentRoom?.ownerToken).toBeUndefined();
});

it('一起聽歌：房主離開太久被清掉，回來按播放就接得上', async () => {
  const result = await inRoom();
  const state = { type: 'music', song: { id: '1' }, isPlaying: false };
  await fire('music:change', state);
  await fire('state:cleared');
  expect(result.current.currentRoom?.currentState).toBeNull();
  await fire('music:play', state);
  expect(result.current.currentRoom?.currentState).toEqual({
    ...state,
    isPlaying: true,
  });
});
