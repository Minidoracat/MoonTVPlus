'use client';

import dynamic from 'next/dynamic';

import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

const RoomBar = dynamic(() => import('./RoomBar'), { ssr: false });

/** 掛在根版面：進了房間才載入，沒用觀影室的人不用多下載 */
export default function ChatFloatingWindow() {
  return useWatchRoomContextSafe()?.currentRoom ? <RoomBar /> : null;
}
