import {
  ago,
  LOBBY,
  MUSIC_ROOM,
  rememberPlace,
  ROOM,
  roomDoing,
  roomHref,
  SCREEN_ROOM,
} from '@/components/watch-room/room';

import type { LiveState, PlayState, Room } from '@/types/watch-room';

const room = (extra: Partial<Room>) =>
  ({
    id: 'ABC123',
    roomType: 'sync',
    currentState: null,
    ...extra,
  } as Room);

const live = (channelUrl: string) =>
  ({
    type: 'live',
    channelId: 'ch1',
    channelName: '台',
    channelUrl,
  } as LiveState);

const play = {
  type: 'play',
  videoId: 'v 1',
  source: 'src',
  videoName: '夜航燈塔',
  episode: 3,
} as PlayState;

describe('房間要去哪一頁', () => {
  beforeEach(() => sessionStorage.clear());

  it('房員跟到房主正在播的畫面', () => {
    const url = new URL(
      roomHref(room({ currentState: play }), false),
      'http://x'
    );
    expect(url.pathname).toBe('/play');
    expect(url.searchParams.get('id')).toBe('v 1');
    expect(url.searchParams.get('source')).toBe('src');
  });

  it('一般直播網址的 https: 不會被當成網路直播', () => {
    const plain = room({ currentState: live('https://tv.example/a.m3u8') });
    const web = room({ currentState: live('bilibili:123') });
    expect(roomHref(plain, false)).toMatch(/^\/live\?/);
    expect(roomHref(web, false)).toMatch(/^\/web-live\?/);
  });

  it('電視直播帶著房主的來源；舊版頁面沒給來源就只帶頻道', () => {
    const old = live('https://tv.example/a.m3u8');
    const now = { ...old, source: '來源 b' };
    const query = (state: LiveState) =>
      Object.fromEntries(
        new URL(roomHref(room({ currentState: state }), false), 'http://x')
          .searchParams
      );
    expect(query(old)).toEqual({ id: 'ch1' });
    expect(query(now)).toEqual({ id: 'ch1', source: '來源 b' });
  });

  it('還沒開始就在房間頁等；放歌和分享螢幕有自己的頁', () => {
    expect(roomHref(room({}), false)).toBe(ROOM);
    expect(roomHref(room({ roomType: 'music' }), false)).toBe(MUSIC_ROOM);
    expect(roomHref(room({ roomType: 'screen' }), true)).toBe(SCREEN_ROOM);
  });

  it('房主回到這間房最後的畫面，不會回到別間的', () => {
    expect(roomHref(room({}), true)).toBe(ROOM);
    rememberPlace('ABC123', '/play?id=1');
    expect(roomHref(room({}), true)).toBe('/play?id=1');
    expect(roomHref(room({ id: 'OTHER1' }), true)).toBe(ROOM);
    expect(ROOM).not.toBe(LOBBY);
  });
});

it('列表說得出看到第幾集、開多久了', () => {
  expect(roomDoing(room({ currentState: play }))).toBe(
    '正在看　夜航燈塔 第 3 集'
  );
  expect(ago(0, 59_000)).toBe('剛剛');
  expect(ago(0, 20 * 60_000)).toBe('20 分鐘前');
  expect(ago(0, 25 * 3600_000)).toBe('1 天前');
});
