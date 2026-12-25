'use client';

import { Film, Hourglass, Music, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import '@/styles/ui/play.css';

import PageLayout from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn } from '@/components/ui';
import { lastPlace, LOBBY, ROOM, roomHref } from '@/components/watch-room/room';
import {
  RoomChat,
  RoomLoading,
  RoomPeople,
  RoomTools,
  RoomWho,
  useRoomPage,
} from '@/components/watch-room/RoomParts';

/** 還沒開始播的房間：房主從這裡去選片，其他人在這裡等，房主一開始就跟過去 */
export default function RoomPage() {
  const router = useRouter();
  const { live } = useSite().features;
  const { currentRoom: room, isOwner } = useRoomPage();

  const go = room && !isOwner ? roomHref(room, false) : null;
  const screen = room?.roomType === 'screen';
  useEffect(() => {
    if (room && screen) router.replace(roomHref(room, isOwner));
    else if (go && go !== ROOM) router.replace(go);
  }, [room, isOwner, screen, go, router]);

  if (!room) {
    return (
      <PageLayout title='觀影室' back={LOBBY}>
        <RoomLoading />
      </PageLayout>
    );
  }

  const music = room.roomType === 'music';
  const place = lastPlace(room.id);
  const Icon = isOwner ? (music ? Music : Film) : Hourglass;
  let title = `等${room.ownerName}選片`;
  let text = '選好會自動開始，你不用按。';
  if (isOwner && place) {
    title = music ? '回去放歌' : '接著剛剛的看';
    text = '你回到剛剛的畫面以後，房裡的人會跟著一起。';
  } else if (isOwner) {
    title = music ? '房間開好了，去放第一首歌' : '房間開好了，選一部片';
    text = music
      ? '你放歌以後，進房的人會同時聽到。'
      : '你按播放以後，進房的人會一起開始。';
  }

  return (
    <PageLayout
      title={room.name}
      sub={isOwner ? `房號 ${room.id}` : `${room.ownerName}開的房間`}
      back={LOBBY}
      wide
      zone={null}
      className='ui-v-play ui-pb-w'
    >
      <div className='ui-play'>
        <div className='ui-play-v'>
          <div className='ui-pb-off' role='status'>
            <Icon className='ui-ic' aria-hidden />
            <h2>{title}</h2>
            <p>{text}</p>
            {isOwner && (
              <div className='ui-acts'>
                {music ? (
                  <Btn kind='p' href={place || '/music?watchRoom=music'}>
                    去放歌
                  </Btn>
                ) : (
                  <>
                    {place && (
                      <Btn kind='p' href={place}>
                        接著看
                      </Btn>
                    )}
                    <Btn
                      kind={place ? undefined : 'p'}
                      icon={Search}
                      href='/search'
                    >
                      {place ? '找別的片' : '找片'}
                    </Btn>
                    {live && !place && <Btn href='/live'>看直播</Btn>}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <div className='ui-play-i ui-pb-i'>
          <div className='ui-only-d ui-pb-h'>
            <h2>{room.name}</h2>
          </div>
          <RoomWho
            title={isOwner ? '你是房主' : `${room.ownerName}控制播放`}
            sub={
              isOwner
                ? music
                  ? '你放歌，大家跟著聽'
                  : '你選片、控制播放'
                : '你會跟著他的進度'
            }
          />
          <RoomTools />
        </div>
        <div className='ui-play-p'>
          <h2 className='ui-pb-one'>聊天</h2>
          <div className='ui-play-b'>
            <RoomPeople />
            <RoomChat />
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
