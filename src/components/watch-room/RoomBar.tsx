'use client';

import { Users } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import '@/styles/ui/play.css';

import { Act, Sheet, toast } from '@/components/ui';
import {
  LOBBY,
  rememberPlace,
  roomHref,
  unreadText,
  WATCHING,
} from '@/components/watch-room/room';
import {
  RoomActs,
  RoomMessages,
  RoomSay,
} from '@/components/watch-room/RoomParts';
import { useWatchRoomContext } from '@/components/WatchRoomProvider';

/** 看書看漫畫時不蓋住內容 */
const HIDDEN = [LOBBY, '/manga/read', '/books/read', '/tv', '/login'];

/** 進了房間又逛到別頁時，下面那條「你在「X」裡」。ChatFloatingWindow 在房裡才載入 */
export default function RoomBar() {
  const watchRoom = useWatchRoomContext();
  const {
    currentRoom: room,
    isOwner,
    members,
    unread,
    isConnected,
    signedOut,
  } = watchRoom;
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [chatting, setChatting] = useState(false);
  // 正在一起看的那一頁按了是開聊天，其他頁才是回房間
  const watching =
    room?.roomType === 'music'
      ? isOwner && pathname === '/music'
      : WATCHING.includes(pathname);

  const id = room?.id;
  useEffect(() => {
    if (id && watching) rememberPlace(id, `${pathname}?${search}`);
  }, [id, watching, pathname, search]);

  useEffect(() => {
    if (!isConnected) toast('和房間斷線了，正在重新連線');
  }, [isConnected]);

  useEffect(() => setChatting(false), [pathname]);

  if (
    !room ||
    watchRoom.docked ||
    HIDDEN.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  ) {
    return null;
  }

  const failed = !isConnected && watchRoom.reconnectFailed;
  let act = watching ? '聊天' : '回房間';
  if (failed) act = signedOut ? '重新登入' : '重新連線';
  const lost = signedOut ? '請重新登入' : '和房間斷線了';

  return (
    <div className='ui'>
      <Act
        className='ui-pb-mini'
        href={failed || watching ? undefined : roomHref(room, isOwner)}
        onClick={
          failed
            ? () => watchRoom.manualReconnect()
            : watching
            ? () => setChatting(true)
            : undefined
        }
      >
        <Users className='ui-ic' aria-hidden />
        <span>
          <b>{failed ? lost : `你在「${room.name}」裡`}</b>
          <small aria-live='polite'>
            {isConnected
              ? `${members.length} 人${
                  unread ? `\u3000${unreadText(unread)} 則新訊息` : ''
                }`
              : failed
              ? '影片還能看，只是收不到大家的進度'
              : '正在重新連線…'}
          </small>
        </span>
        <em>{act}</em>
      </Act>
      <Sheet
        open={chatting}
        onClose={() => setChatting(false)}
        title={room.name}
        sub={`${members.length} 人在房裡`}
        foot={<RoomSay />}
      >
        <RoomActs />
        <RoomMessages />
      </Sheet>
    </div>
  );
}
