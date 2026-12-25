// WatchRoom 全局状态管理 Provider
'use client';

import { usePathname, useRouter } from 'next/navigation';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { resolveLoginPath } from '@/lib/tv-mode';
import { useVoiceChat } from '@/hooks/useVoiceChat';
import { useWatchRoom } from '@/hooks/useWatchRoom';

import { toast } from '@/components/ui';
import { ROOM, stateHref, WATCHING } from '@/components/watch-room/room';

import type { ChatMessage, Member, MusicSyncState, Room, RoomType, ScreenState, WatchRoomConfig } from '@/types/watch-room';

// Import type from watch-room-socket
type WatchRoomSocket = import('@/lib/watch-room-socket').WatchRoomSocket;
const WATCH_ROOM_NO_CONNECT_KEY = 'watch_room_no_connect';
const WATCH_ROOM_SCREEN_PATH = '/watch-room/screen';
const WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY = 'watch_room_no_connect_timestamp';
const WATCH_ROOM_NO_CONNECT_TTL_MS = 10 * 60 * 1000;

function isTVPagePath(pathname: string | null) {
  return pathname === '/tv' || Boolean(pathname?.startsWith('/tv/'));
}

export interface RoomVoice {
  mic: boolean;
  setMic: (on: boolean) => void;
  speaker: boolean;
  setSpeaker: (on: boolean) => void;
  isConnecting: boolean;
  error: string | null;
  strategy: string;
}

interface WatchRoomContextType {
  socket: WatchRoomSocket | null;
  isConnected: boolean;
  reconnectFailed: boolean;
  /** 沒有登入（或過期了），所以連不上 */
  signedOut: boolean;
  currentRoom: Room | null;
  members: Member[];
  chatMessages: ChatMessage[];
  isOwner: boolean;
  isEnabled: boolean;
  config: WatchRoomConfig | null;

  // 房间操作
  createRoom: (data: {
    name: string;
    description: string;
    password?: string;
    isPublic: boolean;
    roomType: RoomType;
    userName: string;
  }) => Promise<Room>;
  joinRoom: (data: {
    roomId: string;
    password?: string;
    userName: string;
    ownerToken?: string;
    takeover?: boolean;
  }) => Promise<{ room: Room; members: Member[] }>;
  leaveRoom: () => void;
  getRoomList: () => Promise<Room[]>;

  // 聊天
  sendChatMessage: (content: string, type?: 'text' | 'emoji') => void;

  // 播放控制（供 play/live 页面使用）
  updatePlayState: (state: any) => void;
  seekPlayback: (currentTime: number) => void;
  play: () => void;
  pause: () => void;
  changeVideo: (state: any) => void;
  changeLiveChannel: (state: any) => void;
  startScreenShare: (state: ScreenState) => void;
  stopScreenShare: () => void;
  changeMusic: (state: MusicSyncState) => void;
  updateMusicState: (state: MusicSyncState) => void;
  updateMusicQueue: (state: MusicSyncState) => void;
  playMusic: (state: MusicSyncState) => void;
  pauseMusic: (state: MusicSyncState) => void;
  seekMusic: (state: MusicSyncState) => void;
  clearRoomState: () => void;

  /** 再連一次；沒有登入時改成帶去登入，登入完會回到這一頁 */
  manualReconnect: () => Promise<void>;

  /** 語音放在這裡，換頁、換分頁都不會斷 */
  voice: RoomVoice;
  /** 聊天沒打開時進來的訊息數 */
  unread: number;
  markRead: () => void;
  /** 頁面上有房間的按鈕，根版面那條就不用出現。回傳的函式是「拿掉了」 */
  dock: () => () => void;
  docked: boolean;
}

const WatchRoomContext = createContext<WatchRoomContextType | null>(null);

export const useWatchRoomContext = () => {
  const context = useContext(WatchRoomContext);
  if (!context) {
    throw new Error('useWatchRoomContext must be used within WatchRoomProvider');
  }
  return context;
};

// 安全版本，可以在非 Provider 内使用
export const useWatchRoomContextSafe = () => {
  return useContext(WatchRoomContext);
};

interface WatchRoomProviderProps {
  children: React.ReactNode;
}

export function WatchRoomProvider({ children }: WatchRoomProviderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [config, setConfig] = useState<WatchRoomConfig | null>(null);
  const [isEnabled, setIsEnabled] = useState(false);
  const [failed, setFailed] = useState<'lost' | 'login' | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [shouldDisableWatchRoomConnection, setShouldDisableWatchRoomConnection] = useState<boolean | null>(null);
  const latest = useRef({ isOwner: false, inRoom: false, pathname });

  // 处理房间删除的回调
  const handleRoomDeleted = useCallback((data?: { reason?: string }) => {
    console.log('[WatchRoomProvider] Room deleted:', data);

    toast(
      data?.reason === 'owner_left'
        ? '房主把房間關掉了，你已經離開房間'
        : '房主太久沒回來，這間房已經關掉了',
      { bad: true }
    );
  }, []);

  // 处理房间状态清除的回调（房主离开超过30秒）
  const handleStateCleared = useCallback(() => {
    console.log('[WatchRoomProvider] Room state cleared');

    const { isOwner, pathname: path } = latest.current;
    if (isOwner) return;
    toast('房主離開一陣子了，先停在這裡。他回來就會繼續');
    if (WATCHING.includes(path)) {
      router.push(ROOM);
    }
  }, [router]);

  // 重新整理後接回來的不用說，斷線時還在房裡的才要說
  const handleRejoin = useCallback((ok: boolean) => {
    if (!latest.current.inRoom) return;
    if (ok) toast('連回房間了');
    else toast('斷線太久，這間房已經關掉了', { bad: true });
  }, []);

  const watchRoom = useWatchRoom(handleRoomDeleted, handleStateCleared, handleRejoin);
  const { currentRoom, isConnected, isOwner, chatMessages } = watchRoom;
  latest.current = { isOwner, inRoom: Boolean(currentRoom), pathname };
  const signedOut =
    !isConnected &&
    Boolean(config?.enabled) &&
    config?.serverType === 'internal' &&
    (failed === 'login' || !isLoggedIn);

  // 房主換到另一種（電影、電視直播、網路直播）時跟過去；同一種由各頁自己的同步處理
  const ownerAt = isOwner ? null : stateHref(currentRoom?.currentState ?? null);
  useEffect(() => {
    const here = latest.current.pathname;
    if (ownerAt && WATCHING.includes(here) && !ownerAt.startsWith(`${here}?`)) {
      router.push(ownerAt);
    }
  }, [ownerAt, router]);

  // 同一間房從房主變成一般成員，就是換到另一台裝置了
  const owned = useRef<string>();
  useEffect(() => {
    if (!isOwner && currentRoom && currentRoom.id === owned.current) {
      toast('這間房換到你的另一台裝置了，這台現在是一般成員');
    }
    owned.current = isOwner ? currentRoom?.id : undefined;
  }, [currentRoom, isOwner]);

  const [mic, setMic] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const { isConnecting, error, strategy } = useVoiceChat({
    socket: watchRoom.socket,
    roomId: currentRoom?.id || null,
    isMicEnabled: mic,
    isSpeakerEnabled: speaker,
    members: watchRoom.members,
  });
  // 離開或換房間就關麥克風，進別間不會還開著
  useEffect(() => setMic(false), [currentRoom?.id]);
  useEffect(() => {
    // 沒開麥克風時改走中轉也會留下提到麥克風的錯誤，那不是不准用
    if (!error?.startsWith('无法访问麦克风')) return;
    setMic(false);
    toast('沒辦法用麥克風。請在瀏覽器的網站設定允許使用麥克風，再開一次', {
      bad: true,
    });
  }, [error]);

  const [readId, setReadId] = useState<string>();
  const lastId = chatMessages[chatMessages.length - 1]?.id;
  const markRead = useCallback(() => setReadId(lastId), [lastId]);
  // 訊息只留最近的，不能記「看過幾則」。看過的那則已經不在，就全部算新的
  const unread =
    chatMessages.length - 1 - chatMessages.findIndex(({ id }) => id === readId);

  const [docks, setDocks] = useState(0);
  const dock = useCallback(() => {
    setDocks((count) => count + 1);
    return () => setDocks((count) => count - 1);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const refreshWatchRoomConnectionState = () => {
      const noConnect = window.localStorage.getItem(WATCH_ROOM_NO_CONNECT_KEY) === '1';
      const lastActiveAt = Number(window.localStorage.getItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY) || 0);
      const isScreenPage = pathname === WATCH_ROOM_SCREEN_PATH;
      const isTVPage = isTVPagePath(pathname);
      const isExpired = !lastActiveAt || Date.now() - lastActiveAt > WATCH_ROOM_NO_CONNECT_TTL_MS;

      if (noConnect && isExpired) {
        window.localStorage.removeItem(WATCH_ROOM_NO_CONNECT_KEY);
        window.localStorage.removeItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY);
      }

      setShouldDisableWatchRoomConnection(isTVPage || (!isScreenPage && noConnect && !isExpired));
    };

    refreshWatchRoomConnectionState();
    const interval = window.setInterval(refreshWatchRoomConnectionState, 30_000);

    return () => window.clearInterval(interval);
  }, [pathname]);

  // 检查登录状态
  useEffect(() => {
    const checkLoginStatus = () => {
      const authInfo = getAuthInfoFromBrowserCookie();
      const loggedIn = !!(authInfo && authInfo.username);
      setIsLoggedIn(loggedIn);
    };

    // 初始检查
    checkLoginStatus();

    // 定期检查登录状态（每秒检查一次）
    const interval = setInterval(checkLoginStatus, 1000);

    return () => clearInterval(interval);
  }, []);

  // 手动重连
  const manualReconnect = useCallback(async () => {
    if (signedOut) {
      const { pathname: path, search } = window.location;
      window.location.assign(
        `${resolveLoginPath(path)}?redirect=${encodeURIComponent(path + search)}`
      );
      return;
    }
    console.log('[WatchRoomProvider] Manual reconnect initiated');
    setFailed(null);

    const { watchRoomSocketManager } = await import('@/lib/watch-room-socket');
    const success = await watchRoomSocketManager.reconnect();

    if (success) {
      console.log('[WatchRoomProvider] Manual reconnect succeeded');
    } else {
      console.error('[WatchRoomProvider] Manual reconnect failed');
      setFailed((now) => now || 'lost');
    }
  }, [signedOut]);

  // 加载配置
  useEffect(() => {
    if (shouldDisableWatchRoomConnection === null) {
      return;
    }

    if (shouldDisableWatchRoomConnection) {
      watchRoom.disconnect();
      setConfig({
        enabled: false,
        serverType: 'internal',
      });
      setIsEnabled(false);
      return;
    }

    const loadConfig = async () => {
      try {
        // 使用公共 API 获取观影室配置（不需要管理员权限）
        const response = await fetch('/api/server-config');
        if (response.ok) {
          const data = await response.json();
          // API 返回格式: { SiteName, StorageType, Version, WatchRoom }
          const watchRoomConfig: WatchRoomConfig = {
            enabled: data.WatchRoom?.enabled ?? false, // 默认不启用
            serverType: data.WatchRoom?.serverType ?? 'internal',
            externalServerUrl: data.WatchRoom?.externalServerUrl,
          };

          // 如果使用外部服务器，需要获取认证信息（需要登录）
          if (watchRoomConfig.serverType === 'external' && watchRoomConfig.enabled) {
            // 检查用户是否已登录
            if (!isLoggedIn) {
              console.log('[WatchRoom] User not logged in, skipping auth info request');
              // 用户未登录，不调用认证接口
            } else {
              try {
                const authResponse = await fetch('/api/watch-room-auth');
                if (authResponse.ok) {
                  const authData = await authResponse.json();
                  watchRoomConfig.externalServerAuth = authData.externalServerAuth;
                  // 多应用隔离 ID（未配置时不携带，兼容旧版外部服务器）
                  watchRoomConfig.externalAppId = authData.externalAppId || undefined;
                } else {
                  console.error('[WatchRoom] Failed to load auth info:', authResponse.status);
                  // 如果无法获取认证信息，禁用观影室
                  watchRoomConfig.enabled = false;
                }
              } catch (error) {
                console.error('[WatchRoom] Error loading auth info:', error);
                // 如果无法获取认证信息，禁用观影室
                watchRoomConfig.enabled = false;
              }
            }
          }

          setConfig(watchRoomConfig);
          setIsEnabled(watchRoomConfig.enabled);

          // 只在启用了观影室时才连接；站內的伺服器不讓沒登入的人連，就不用試
          if (
            watchRoomConfig.enabled &&
            (isLoggedIn || watchRoomConfig.serverType === 'external')
          ) {
            console.log('[WatchRoom] Connecting with config:', watchRoomConfig);

            // 设置重连回调
            const { watchRoomSocketManager } = await import('@/lib/watch-room-socket');
            watchRoomSocketManager.setReconnectFailedCallback((needLogin) => {
              console.log('[WatchRoomProvider] Reconnect failed callback triggered');
              setFailed(needLogin ? 'login' : 'lost');
            });

            watchRoomSocketManager.setReconnectSuccessCallback(() => {
              console.log('[WatchRoomProvider] Reconnect success callback triggered');
              setFailed(null);
            });

            await watchRoom.connect(watchRoomConfig);
          } else {
            console.log('[WatchRoom] Watch room is disabled or not logged in, skipping connection');
          }
        } else {
          console.error('[WatchRoom] Failed to load config:', response.status);
          // 加载配置失败时，不连接，保持禁用状态
          const defaultConfig: WatchRoomConfig = {
            enabled: false,
            serverType: 'internal',
          };
          setConfig(defaultConfig);
          setIsEnabled(false);
        }
      } catch (error) {
        console.error('[WatchRoom] Error loading config:', error);
        // 加载配置失败时，不连接，保持禁用状态
        const defaultConfig: WatchRoomConfig = {
          enabled: false,
          serverType: 'internal',
        };
        setConfig(defaultConfig);
        setIsEnabled(false);
      }
    };

    loadConfig();
  }, [isLoggedIn, shouldDisableWatchRoomConnection]); // 添加 isLoggedIn 作为依赖

  // 仅在 Provider 卸载时断开，避免路由切换时误断开房间连接
  useEffect(() => {
    return () => {
      watchRoom.disconnect();
    };
  }, []);

  const contextValue: WatchRoomContextType = {
    socket: watchRoom.socket,
    isConnected: watchRoom.isConnected,
    reconnectFailed: Boolean(failed) || signedOut,
    signedOut,
    currentRoom: watchRoom.currentRoom,
    members: watchRoom.members,
    chatMessages: watchRoom.chatMessages,
    isOwner,
    isEnabled,
    config,
    createRoom: watchRoom.createRoom,
    joinRoom: watchRoom.joinRoom,
    leaveRoom: watchRoom.leaveRoom,
    getRoomList: watchRoom.getRoomList,
    sendChatMessage: watchRoom.sendChatMessage,
    updatePlayState: watchRoom.updatePlayState,
    seekPlayback: watchRoom.seekPlayback,
    play: watchRoom.play,
    pause: watchRoom.pause,
    changeVideo: watchRoom.changeVideo,
    changeLiveChannel: watchRoom.changeLiveChannel,
    startScreenShare: watchRoom.startScreenShare,
    stopScreenShare: watchRoom.stopScreenShare,
    changeMusic: watchRoom.changeMusic,
    updateMusicState: watchRoom.updateMusicState,
    updateMusicQueue: watchRoom.updateMusicQueue,
    playMusic: watchRoom.playMusic,
    pauseMusic: watchRoom.pauseMusic,
    seekMusic: watchRoom.seekMusic,
    clearRoomState: watchRoom.clearRoomState,
    manualReconnect,
    voice: { mic, setMic, speaker, setSpeaker, isConnecting, error, strategy },
    unread,
    markRead,
    dock,
    docked: docks > 0,
  };

  return (
    <WatchRoomContext.Provider value={contextValue}>
      {children}
    </WatchRoomContext.Provider>
  );
}
