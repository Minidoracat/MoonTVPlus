import type { Room } from '@/types/watch-room';

type RoomState = Room['currentState'];

export const LOBBY = '/watch-room';
export const ROOM = '/watch-room/room';
export const MUSIC_ROOM = '/watch-room/music';
export const SCREEN_ROOM = '/watch-room/screen';
/** 在這幾頁就是在和大家一起看 */
export const WATCHING = ['/play', '/live', '/web-live'];

/** 房主正在看的那一頁；還沒開始就沒有 */
export const stateHref = (state: RoomState): string | null => {
  if (state?.type === 'play') {
    const params = new URLSearchParams({
      id: state.videoId,
      source: state.source,
      episode: String(state.episode || 1),
    });
    if (state.videoName) params.set('title', state.videoName);
    if (state.videoYear) params.set('year', state.videoYear);
    if (state.searchTitle) params.set('stitle', state.searchTitle);
    return `/play?${params}`;
  }
  if (state?.type === 'live') {
    // 網路直播放的是「平台:房間號」；一般直播是 https:// 開頭，也有冒號
    const web = /^([^:/]+):(?!\/\/)(.+)$/.exec(state.channelUrl);
    return web
      ? `/web-live?${new URLSearchParams({ platform: web[1], roomId: web[2] })}`
      : `/live?${new URLSearchParams({
          id: state.channelId,
          ...(state.source && { source: state.source }),
        })}`;
  }
  return null;
};

// 房主在播什麼，伺服器不會回給房主自己，所以在這個分頁記住他最後在哪一頁
const PLACE_KEY = 'watch_room_place';
export const rememberPlace = (roomId: string, href: string) =>
  sessionStorage.setItem(PLACE_KEY, `${roomId} ${href}`);
export const lastPlace = (roomId: string) => {
  const [id, href] = (sessionStorage.getItem(PLACE_KEY) ?? '').split(' ');
  return id === roomId ? href : null;
};

/** 人在這間房裡時該待的那一頁 */
export const roomHref = (room: Room, isOwner: boolean) => {
  if (room.roomType === 'screen') return SCREEN_ROOM;
  if (isOwner) return lastPlace(room.id) || ROOM;
  if (room.roomType === 'music') return MUSIC_ROOM;
  return stateHref(room.currentState) || ROOM;
};

export const inviteUrl = (roomId: string) =>
  `${window.location.origin}${LOBBY}?room=${roomId}`;

/** 列表上那一行：正在看什麼 */
export const roomDoing = (room: Room) => {
  const state = room.currentState;
  switch (state?.type) {
    case 'play':
      return `正在看\u3000${state.videoName}${
        state.episode ? ` 第 ${state.episode} 集` : ''
      }`;
    case 'live':
      return `正在看\u3000${state.channelName}`;
    case 'music':
      return `正在聽\u3000${state.song.name}`;
    case 'screen':
      return '正在看分享的螢幕';
    default:
      return '還沒開始';
  }
};

export const ago = (from: number, now = Date.now()) => {
  const minutes = Math.floor((now - from) / 60000);
  if (minutes < 1) return '剛剛';
  if (minutes < 60) return `${minutes} 分鐘前`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} 小時前` : `${Math.floor(hours / 24)} 天前`;
};

export const unreadText = (count: number) => (count > 99 ? '99+' : `${count}`);

/** 伺服器回的是簡體代碼句，換成說得出下一步的話 */
export const roomError = (error: unknown) => {
  const text = error instanceof Error ? error.message : '';
  if (text === '房间不存在') {
    return '找不到這間房。房主可能已經關掉了，請確認房號有沒有打錯。';
  }
  if (text === '密码错误') return '密碼不對，請再問一次房主。';
  if (text.startsWith('你是该房间房主')) {
    return '這間房是你開的。請在開房的那台裝置回去，或先關掉再重開。';
  }
  if (text === 'Not connected') {
    return '還沒連上觀影室，請等幾秒再試一次。';
  }
  return '伺服器沒有接受，請再試一次。';
};

export const canWatchScreen = () => typeof RTCPeerConnection !== 'undefined';

/** 分享螢幕要電腦的瀏覽器，而且網站要用 HTTPS 打開 */
export const canShareScreen = () =>
  window.isSecureContext &&
  Boolean(navigator.mediaDevices?.getDisplayMedia) &&
  canWatchScreen();
