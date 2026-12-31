'use client';

import { useRef } from 'react';

import { Act, Li, Pic } from '@/components/ui';

import { queue } from '@/app/live/channels';
import { useSeen } from '@/app/live/shared';

/** 站長在後台加的直播房間 */
export interface Room {
  key: string;
  name: string;
  platform: string;
  roomId: string;
}

/** 平台上問到的：有沒有開播、標題、封面。平台沒給的就沒有 */
export interface RoomInfo {
  /** 還沒開播 */
  off?: boolean;
  /** 主播 */
  name?: string;
  title?: string;
  cover?: string;
  online?: number | string;
}

const PLATFORMS: Record<string, [name: string, url: string]> = {
  huya: ['虎牙', 'https://huya.com/'],
  bilibili: ['哔哩哔哩', 'https://live.bilibili.com/'],
  douyin: ['抖音', 'https://live.douyin.com/'],
};

export const platformName = (platform: string) =>
  PLATFORMS[platform]?.[0] ?? platform;

/** 清單裡的那一間；貼網址來的不在清單裡，平台和房間號看得懂就直接看 */
export const findRoom = (
  rooms: Room[],
  platform: string,
  roomId: string
): Room | undefined =>
  rooms.find((r) => r.platform === platform && r.roomId === roomId) ??
  (Object.hasOwn(PLATFORMS, platform) && /^[\w-]+$/.test(roomId)
    ? {
        key: `${platform}:${roomId}`,
        name: `${platformName(platform)} ${roomId}`,
        platform,
        roomId,
      }
    : undefined);

/** 平台上原本那一頁 */
export const roomUrl = ({ platform, roomId }: Room) =>
  PLATFORMS[platform] && PLATFORMS[platform][1] + roomId;

const query = ({ platform, roomId }: Room) =>
  new URLSearchParams({ platform, roomId }).toString();

export const roomPath = (room: Room) => `/web-live?${query(room)}`;

/** 人數。有的平台給數字，有的直接給「1.2万」 */
export const people = (online: number | string) => {
  const count = Number(online);
  if (Number.isNaN(count)) return online;
  return count < 10000
    ? count.toLocaleString()
    : `${(count / 10000).toFixed(1)} 萬`;
};

export interface RoomStream extends RoomInfo {
  url: string;
  originalUrl?: string;
}

/** 伺服器說沒開播時的錯誤訊息 */
const OFF = '直播未开启';

/** fetchRoom 丟出來的是不是「還沒開播」；斷網、伺服器壞掉都不算 */
export const isOff = (error: unknown) =>
  error instanceof Error && error.message === OFF;

/** 問平台要直播畫面和房間資料，要不到就丟出錯誤 */
export const fetchRoom = async (room: Room): Promise<RoomStream> => {
  const response = await fetch(`/api/web-live/stream?${query(room)}`);
  const data = await response.json();
  if (!response.ok) {
    keepRoom(room, { off: data.error === OFF });
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  keepRoom(room, data);
  return data;
};

const FRESH = 5 * 60 * 1000;
const kept = new Map<string, { info: RoomInfo; at: number }>();

const keepRoom = (room: Room, info: RoomInfo) =>
  kept.set(query(room), { info, at: Date.now() });

export const knownRoom = (room: Room) => {
  const entry = kept.get(query(room));
  return entry && Date.now() - entry.at < FRESH ? entry.info : undefined;
};

// 一次最多問三間，不要一打開清單就同時打平台十幾次
const ask = queue(3);

const loadRoom = (room: Room) =>
  ask(async () => {
    // 失敗也記著，5 分鐘內不重問；卡片就只寫名稱和平台
    if (!knownRoom(room)) await fetchRoom(room).catch(() => undefined);
    return knownRoom(room) ?? {};
  });

const useRoom = (ref: React.RefObject<HTMLElement>, room: Room) =>
  useSeen(
    ref,
    query(room),
    () => knownRoom(room),
    () => loadRoom(room)
  );

interface RoomProps {
  room: Room;
  /** 觀影室裡由房主選房間 */
  disabled?: boolean;
}

const see = (room: Room, info?: RoomInfo) => (
  <>
    <span>{platformName(room.platform)}</span>
    {info?.online !== undefined && (
      <span>
        <span className='ui-num'>{people(info.online)}</span> 人在看
      </span>
    )}
  </>
);

/** 用封面挑房間 */
export function RoomCard({ room, disabled }: RoomProps) {
  const ref = useRef<HTMLElement>(null);
  const info = useRoom(ref, room);
  return (
    <Act ref={ref} className='ui-pc' href={roomPath(room)} disabled={disabled}>
      <Pic kind='b' src={info?.cover}>
        {info?.off && <em className='ui-flag'>還沒開播</em>}
      </Pic>
      <span className='ui-tx'>
        <b>{info?.title || room.name}</b>
        {info?.title && <small>{info.name || room.name}</small>}
        <small className='ui-pb-see'>{see(room, info)}</small>
      </span>
    </Act>
  );
}

/** 播放器旁邊的一列 */
export function RoomRow({ room, disabled }: RoomProps) {
  const ref = useRef<HTMLDivElement>(null);
  const info = useRoom(ref, room);
  return (
    <div ref={ref}>
      <Li
        href={roomPath(room)}
        disabled={disabled}
        thumb={<Pic kind='b' src={info?.cover} />}
        name={info?.title || room.name}
        sub={
          <span className='ui-pb-see'>
            {info?.title && <span>{info.name || room.name}</span>}
            {info?.off ? <span>還沒開播</span> : see(room, info)}
          </span>
        }
      />
    </div>
  );
}
