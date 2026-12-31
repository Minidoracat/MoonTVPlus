import { fetchRoom, findRoom, isOff, knownRoom } from './rooms';

const room = { key: 'r', name: '小橘', platform: 'bilibili', roomId: '1' };

it('貼網址來的房間不在清單裡也能看，看不懂的平台和房間號不行', () => {
  expect(findRoom([room], 'bilibili', '1')).toBe(room);
  expect(findRoom([], 'bilibili', '1231')).toMatchObject({
    platform: 'bilibili',
    roomId: '1231',
  });
  expect(findRoom([room], 'toString', '1')).toBeUndefined();
  expect(findRoom([room], 'bilibili', '1:2')).toBeUndefined();
});

it('剛剛沒開播的房間，再問時斷網或伺服器壞掉，不能說成還沒開播', async () => {
  const why = () => fetchRoom(room).then(() => 'ok', isOff);
  const server = jest.fn();
  global.fetch = server;

  server.mockResolvedValue({
    ok: false,
    json: async () => ({ error: '直播未开启' }),
  });
  expect(await why()).toBe(true);
  expect(knownRoom(room)?.off).toBe(true);

  server.mockRejectedValue(new TypeError('Failed to fetch'));
  expect(await why()).toBe(false);

  server.mockResolvedValue({
    ok: false,
    json: () => Promise.reject(new SyntaxError('<h1>502</h1>')),
  });
  expect(await why()).toBe(false);
});
