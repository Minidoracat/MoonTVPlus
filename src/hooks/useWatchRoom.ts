// React Hook for Watch Room
'use client';

import { useCallback, useEffect, useRef,useState } from 'react';

import { type WatchRoomSocket,watchRoomSocketManager } from '@/lib/watch-room-socket';

import type {
  ChatMessage,
  ClientToServerEvents,
  LiveState,
  Member,
  MusicSyncState,
  PlayState,
  Room,
  RoomType,
  ScreenState,
  StoredRoomInfo,
  WatchRoomConfig,
} from '@/types/watch-room';

const STORAGE_KEY = 'watch_room_info';
/** 問到一半斷線時伺服器不會再回，要有時限才不會一直等 */
const ANSWER_MS = 10_000;
/** 畫面上留幾則訊息；一直留著，每來一則就要重畫全部 */
const KEEP_MESSAGES = 300;

type JoinData = Parameters<ClientToServerEvents['room:join']>[0];

/**
 * 伺服器不送密碼與房主憑證，房主自己的那份由本機補上（own）。
 * 站長接的外部觀影室伺服器可能還是舊版：沒有 hasPassword，而且把密碼送給每個人，這裡一起拿掉。
 */
const localRoom = (room: Room, own?: Pick<Room, 'password' | 'ownerToken'>): Room => ({
  ...room,
  hasPassword: room.hasPassword ?? Boolean(room.password),
  password: own?.password,
  ownerToken: own?.ownerToken,
});

export function useWatchRoom(
  onRoomDeleted?: (data?: { reason?: string }) => void,
  onStateCleared?: () => void,
  /** 斷線後重新加入原本的房間，ok 是伺服器有沒有讓人進去 */
  onRejoin?: (ok: boolean) => void
) {
  const [socket, setSocket] = useState<WatchRoomSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  /** 進房用的是哪一條連線；同一條不用再加入一次 */
  const joinedOn = useRef<string>();

  // 自己加入的和斷線後接回來的都走這裡
  const enterRoom = useCallback((sock: WatchRoomSocket, data: JoinData, joined: Room, people: Member[]) => {
    // 根据服务器返回的 room.ownerId 判断是否是房主
    const isRoomOwner = joined.ownerId === sock.id;
    // 換到這台裝置繼續時伺服器會換一把憑證。換走的那台留著舊的，斷線後才能用成員身分回來
    const ownerToken = (isRoomOwner && joined.ownerToken) || data.ownerToken;
    const room = localRoom(joined, isRoomOwner ? { password: data.password, ownerToken } : undefined);
    joinedOn.current = sock.id;
    setCurrentRoom(room);
    setMembers(people);
    setIsOwner(isRoomOwner);
    storeRoomInfo({
      roomId: room.id,
      roomName: room.name,
      isOwner: isRoomOwner,
      userName: data.userName,
      password: data.password,
      ownerToken,
      timestamp: Date.now(),
    });
    return { room, members: people };
  }, []);

  const forgetRoom = useCallback(() => {
    joinedOn.current = undefined;
    setCurrentRoom(null);
    setMembers([]);
    setChatMessages([]);
    setIsOwner(false);
  }, []);

  // 重新加入房间（自动重连）
  const scheduleRejoin = useCallback((delay = 300) => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }

    reconnectTimeoutRef.current = setTimeout(async () => {
      const sock = watchRoomSocketManager.getSocket();
      const info = getStoredRoomInfo();
      if (!info || !sock?.connected || joinedOn.current === sock.id) return;

      const { roomId, password, userName, ownerToken } = info;
      const data = { roomId, password, userName, ownerToken };
      const response = await sock
        .timeout(ANSWER_MS)
        .emitWithAck('room:join', data)
        .catch(() => null);
      // 問到一半又斷線：連上時會再問一次
      if (!response) return;
      if (response.success && response.room && response.members) {
        enterRoom(sock, data, response.room, response.members);
        onRejoin?.(true);
      } else {
        console.error('[WatchRoom] Failed to rejoin room:', response.error);
        forgetRoom();
        clearStoredRoomInfo();
        onRejoin?.(false);
      }
    }, delay);
  }, [enterRoom, forgetRoom, onRejoin]);

  // 连接到服务器
  const connect = useCallback(async (config: WatchRoomConfig) => {
    try {
      const sock = await watchRoomSocketManager.connect(config);
      setSocket(sock);
      setIsConnected(true);

      // 尝试自动重连房间
      scheduleRejoin();
    } catch (error) {
      console.error('[WatchRoom] Failed to connect:', error);
      // 之後自己連上時，下面的 connect 監聽才接得到
      setSocket(watchRoomSocketManager.getSocket());
      setIsConnected(false);
    }
  }, [scheduleRejoin]);

  // 断开连接
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }
    watchRoomSocketManager.disconnect();
    setSocket(null);
    setIsConnected(false);
    forgetRoom();
  }, [forgetRoom]);

  // 创建房间
  const createRoom = useCallback(
    async (data: { name: string; description: string; password?: string; isPublic: boolean; roomType: RoomType; userName: string }) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) {
        throw new Error('Not connected');
      }

      const response = await sock.timeout(ANSWER_MS).emitWithAck('room:create', data);
      if (!response.success || !response.room) {
        throw new Error(response.error || '创建房间失败');
      }
      setChatMessages([]);
      // 创建房间时，手动设置房主的成员信息
      const me = { id: sock.id!, name: data.userName, isOwner: true, lastHeartbeat: Date.now() };
      return enterRoom(sock, { ...data, roomId: response.room.id }, response.room, [me]).room;
    },
    [enterRoom]
  );

  // 加入房间
  const joinRoom = useCallback(
    async (data: JoinData) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) {
        throw new Error('Not connected');
      }

      const response = await sock.timeout(ANSWER_MS).emitWithAck('room:join', data);
      if (!response.success || !response.room || !response.members) {
        throw new Error(response.error || '加入房间失败');
      }
      setChatMessages([]);
      return enterRoom(sock, data, response.room, response.members);
    },
    [enterRoom]
  );

  // 离开房间
  const leaveRoom = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock) return;

    sock.emit('room:leave');
    forgetRoom();
    clearStoredRoomInfo();
  }, [forgetRoom]);

  // 获取房间列表
  const getRoomList = useCallback(async (): Promise<Room[]> => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock || !watchRoomSocketManager.isConnected()) {
      throw new Error('Not connected');
    }

    return new Promise((resolve) => {
      sock.emit('room:list', (rooms) => {
        resolve(rooms.map((room) => localRoom(room)));
      });
    });
  }, []);

  // 发送聊天消息
  const sendChatMessage = useCallback(
    (content: string, type: 'text' | 'emoji' = 'text') => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !currentRoom) return;

      sock.emit('chat:message', { content, type });
    },
    [currentRoom]
  );

  // 更新播放状态
  const updatePlayState = useCallback(
    (state: PlayState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) {
        console.log('[WatchRoom] Cannot update play state:', { hasSocket: !!sock, isOwner });
        return;
      }

      console.log('[WatchRoom] Emitting play:update with state:', state);
      sock.emit('play:update', state);
    },
    [isOwner]
  );

  // 跳转播放进度
  const seekPlayback = useCallback(
    (currentTime: number) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock) {
        console.log('[WatchRoom] Cannot seek - no socket');
        return;
      }

      console.log('[WatchRoom] Emitting play:seek with time:', currentTime);
      sock.emit('play:seek', currentTime);
    },
    []
  );

  // 播放
  const play = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock) {
      console.log('[WatchRoom] Cannot play - no socket');
      return;
    }

    console.log('[WatchRoom] Emitting play:play');
    sock.emit('play:play');
  }, []);

  // 暂停
  const pause = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock) {
      console.log('[WatchRoom] Cannot pause - no socket');
      return;
    }

    console.log('[WatchRoom] Emitting play:pause');
    sock.emit('play:pause');
  }, []);

  // 切换视频
  const changeVideo = useCallback(
    (state: PlayState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock) {
        console.log('[WatchRoom] Cannot change video - no socket');
        return;
      }
      if (!isOwner) {
        console.log('[WatchRoom] Cannot change video - not owner');
        return;
      }

      console.log('[WatchRoom] Emitting play:change with state:', state);
      sock.emit('play:change', state);
    },
    [isOwner]
  );

  // 切换直播频道
  const changeLiveChannel = useCallback(
    (state: LiveState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('live:change', state);
    },
    [isOwner]
  );

  // 开始屏幕共享
  const startScreenShare = useCallback(
    (state: ScreenState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('screen:start', state);
    },
    [isOwner]
  );

  // 停止屏幕共享
  const stopScreenShare = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock || !isOwner) return;

    sock.emit('screen:stop');
  }, [isOwner]);

  const changeMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:change', state);
    },
    [isOwner]
  );

  const updateMusicState = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:update', state);
    },
    [isOwner]
  );

  const updateMusicQueue = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:update', state);
    },
    [isOwner]
  );

  const playMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:play', state);
    },
    [isOwner]
  );

  const pauseMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:pause', state);
    },
    [isOwner]
  );

  const seekMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:seek', state);
    },
    [isOwner]
  );

  // 清除房间播放状态（房主离开播放/直播页面时调用）
  const clearRoomState = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock) {
      console.log('[WatchRoom] Cannot clear state - no socket');
      return;
    }
    if (!isOwner) {
      console.log('[WatchRoom] Cannot clear state - not owner');
      return;
    }

    console.log('[WatchRoom] Emitting state:clear');
    sock.emit('state:clear');
  }, [isOwner]);

  // 设置事件监听
  useEffect(() => {
    if (!socket) return;

    // 拿掉時只拿自己的：同一條連線上還有別人的監聽，例如重新登入要靠的 connect
    const offs: (() => void)[] = [];
    const on: typeof socket.on = (event, handler) => {
      // never：泛型套泛型，TypeScript 認不出兩邊是同一種監聽
      offs.push(() => socket.off(event, handler as never));
      return socket.on(event, handler as never);
    };
    const setState = (currentState: Room['currentState']) =>
      setCurrentRoom((prev) => prev && { ...prev, currentState });

    // 房间事件
    on('room:joined', (data) => {
      setCurrentRoom(data.room);
      setMembers(data.members);
    });

    on('room:member-joined', (member) => {
      // 換到另一台裝置繼續時，伺服器用這個告訴原本那台它不再是房主
      if (member.id === socket.id) setIsOwner(member.isOwner);
      setMembers((prev) => {
        const next = prev.filter((existing) => existing.id !== member.id);
        next.push(member);
        return next;
      });
    });

    on('room:member-left', (userId) => {
      setMembers((prev) => prev.filter((m) => m.id !== userId));
    });

    on('room:deleted', (data?: { reason?: string }) => {
      console.log('[WatchRoom] Room deleted:', data);

      // 调用回调显示Toast
      onRoomDeleted?.(data);

      forgetRoom();
      clearStoredRoomInfo();
    });

    // 播放、换集、换源、直播换台
    on('play:update', setState);
    on('play:change', setState);
    on('live:change', setState);

    // 屏幕共享事件
    on('screen:start', setState);
    on('screen:stop', () => setState(null));

    // 房主每次都送完整的狀態，所以房主離開太久被清掉以後也接得回來
    on('music:change', setState);
    on('music:update', setState);
    on('music:queue', setState);
    on('music:play', (state) => setState({ ...state, isPlaying: true }));
    on('music:pause', (state) => setState({ ...state, isPlaying: false }));
    on('music:seek', setState);

    // 聊天事件
    on('chat:message', (message) => {
      setChatMessages((prev) => [...prev.slice(1 - KEEP_MESSAGES), message]);
    });

    // 状态清除事件（房主心跳超时）
    on('state:cleared', () => {
      console.log('[WatchRoom] Room state cleared by server (owner inactive)');

      // 清除当前房间的播放/直播状态
      setState(null);

      // 调用回调显示Toast
      onStateCleared?.();
    });

    // 连接状态
    on('connect', () => {
      setIsConnected(true);
      scheduleRejoin();
    });

    on('disconnect', () => {
      setIsConnected(false);
    });

    return () => offs.forEach((off) => off());
  }, [socket, onRoomDeleted, onStateCleared, scheduleRejoin, forgetRoom]);

  // 清理
  useEffect(() => {
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, []);

  return {
    socket,
    isConnected,
    currentRoom,
    members,
    chatMessages,
    isOwner,
    connect,
    disconnect,
    createRoom,
    joinRoom,
    leaveRoom,
    getRoomList,
    sendChatMessage,
    updatePlayState,
    seekPlayback,
    play,
    pause,
    changeVideo,
    changeLiveChannel,
    startScreenShare,
    stopScreenShare,
    changeMusic,
    updateMusicState,
    updateMusicQueue,
    playMusic,
    pauseMusic,
    seekMusic,
    clearRoomState,
  };
}

// 存储房间信息到 localStorage
function storeRoomInfo(info: StoredRoomInfo) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(info));
}

// 获取存储的房间信息
export function getStoredRoomInfo(): StoredRoomInfo | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return null;

  try {
    const info: StoredRoomInfo = JSON.parse(stored);
    // 检查是否过期（24小时）
    if (Date.now() - info.timestamp > 24 * 60 * 60 * 1000) {
      clearStoredRoomInfo();
      return null;
    }
    return info;
  } catch {
    return null;
  }
}

// 清除存储的房间信息
function clearStoredRoomInfo() {
  localStorage.removeItem(STORAGE_KEY);
}
