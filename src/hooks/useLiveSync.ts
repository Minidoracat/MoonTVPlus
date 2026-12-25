// React Hook for Live Page Synchronization
'use client';

import { useCallback, useEffect } from 'react';

import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import type { LiveState } from '@/types/watch-room';

interface UseLiveSyncOptions {
  currentChannelId: string;
  currentChannelName: string;
  currentChannelUrl: string;
  currentSourceKey?: string;
  /** 房主每次通知都會叫，同一台也會重複通知 */
  onChannelChange?: (channelId: string, source?: string) => void;
}

export function useLiveSync({
  currentChannelId,
  currentChannelName,
  currentChannelUrl,
  currentSourceKey,
  onChannelChange,
}: UseLiveSyncOptions) {
  const watchRoom = useWatchRoomContextSafe();

  // 检查是否在房间内
  const isInRoom = !!(watchRoom && watchRoom.currentRoom);
  const isOwner = watchRoom?.isOwner || false;
  const currentRoom = watchRoom?.currentRoom;
  const socket = watchRoom?.socket;


  // 房主：广播频道切换
  const broadcastChannelChange = useCallback(() => {
    if (!isOwner || !socket || !watchRoom) return;

    if (!currentChannelId || !currentChannelName || !currentChannelUrl) return;

    const state: LiveState = {
      type: 'live',
      channelId: currentChannelId,
      channelName: currentChannelName,
      channelUrl: currentChannelUrl,
      ...(currentSourceKey && { source: currentSourceKey }),
    };

    console.log('[LiveSync] Broadcasting channel change:', state);
    watchRoom.changeLiveChannel(state);
  }, [isOwner, socket, currentChannelId, currentChannelName, currentChannelUrl, currentSourceKey, watchRoom]);

  // 房员：接收并同步房主的频道切换
  useEffect(() => {
    if (!socket || !currentRoom || isOwner || !isInRoom) return;

    const handleLiveChange = (state: LiveState) => {
      console.log('[LiveSync] Received channel change:', state);
      onChannelChange?.(state.channelId, state.source);
    };

    socket.on('live:change', handleLiveChange);

    return () => {
      socket.off('live:change', handleLiveChange);
    };
  }, [socket, currentRoom, isOwner, onChannelChange, isInRoom]);

  // 房主：当频道改变时自动广播
  useEffect(() => {
    if (!isOwner || !currentChannelId || !isInRoom) return;

    const timer = setTimeout(() => {
      broadcastChannelChange();
    }, 500); // 延迟广播，避免频繁触发

    return () => clearTimeout(timer);
  }, [isOwner, currentChannelId, currentChannelUrl, broadcastChannelChange, isInRoom]);

  return {
    isInRoom,
    isOwner,
    shouldDisableControls: isInRoom && !isOwner, // 房员禁用频道切换
    broadcastChannelChange, // 导出供手动调用
  };
}
