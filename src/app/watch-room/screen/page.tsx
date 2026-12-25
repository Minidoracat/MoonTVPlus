'use client';

import {
  Copy,
  Hourglass,
  MonitorUp,
  MonitorX,
  SquareArrowOutUpRight,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import '@/styles/ui/play.css';

import {
  type ScreenShareQualityPreset,
  useScreenShare,
} from '@/hooks/useScreenShare';

import PageLayout from '@/components/PageLayout';
import { Btn, Note, Opts, Tabs, toast } from '@/components/ui';
import {
  canShareScreen,
  canWatchScreen,
  inviteUrl,
  LOBBY,
  roomHref,
  unreadText,
} from '@/components/watch-room/room';
import {
  copy,
  RoomChat,
  RoomLoading,
  RoomPeople,
  RoomTools,
  RoomWho,
  useRoomPage,
} from '@/components/watch-room/RoomParts';

const NEW_TAB_KEY_PREFIX = 'watch_room_screen_home_opened_';
// 分享時其他分頁不連觀影室，同一個帳號才不會進房兩次（WatchRoomProvider 會看）
const NO_CONNECT_KEY = 'watch_room_no_connect';
const NO_CONNECT_TIMESTAMP_KEY = 'watch_room_no_connect_timestamp';
const QUALITY_KEY = 'watch_room_screen_quality';

const QUALITY: {
  value: ScreenShareQualityPreset;
  label: string;
  size: string;
  sub: string;
}[] = [
  {
    value: 'smooth',
    label: '流暢',
    size: '720p',
    sub: '一般用這個，網路慢也順',
  },
  { value: 'hd', label: '高清', size: '1080p', sub: '字比較小時用' },
  { value: 'ultra', label: '超清', size: '1440p', sub: '網路和電腦都要夠快' },
];

/** 分享螢幕：房主分享，其他人等畫面自己出現 */
export default function WatchRoomScreenPage() {
  const router = useRouter();
  const { currentRoom: room, isOwner, members, unread } = useRoomPage();
  const [quality, setQuality] = useState<ScreenShareQualityPreset>('smooth');
  const [tab, setTab] = useState<'share' | 'chat'>('share');
  const [seen, setSeen] = useState(false);
  const {
    isSharing,
    isStarting,
    error,
    captureSettings,
    localVideoRef,
    remoteVideoRef,
    startSharing,
    stopSharing,
  } = useScreenShare(quality);

  const id = room?.id;
  const able = Boolean(room) && (isOwner ? canShareScreen() : canWatchScreen());
  const hosting = isOwner && able;

  useEffect(() => {
    if (room && room.roomType !== 'screen') {
      router.replace(roomHref(room, isOwner));
    }
  }, [room, isOwner, router]);

  useEffect(() => {
    const saved = localStorage.getItem(QUALITY_KEY);
    if (QUALITY.some(({ value }) => value === saved)) {
      setQuality(saved as ScreenShareQualityPreset);
    }
  }, []);

  useEffect(() => {
    if (!id || !hosting) return undefined;
    const beat = () => {
      localStorage.setItem(NO_CONNECT_KEY, '1');
      localStorage.setItem(NO_CONNECT_TIMESTAMP_KEY, String(Date.now()));
    };
    beat();
    const timer = window.setInterval(beat, 30_000);
    const key = `${NEW_TAB_KEY_PREFIX}${id}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.open('/', '_blank', 'noopener,noreferrer');
    }
    return () => {
      localStorage.removeItem(NO_CONNECT_KEY);
      localStorage.removeItem(NO_CONNECT_TIMESTAMP_KEY);
      window.clearInterval(timer);
    };
  }, [id, hosting]);

  // 走到別頁就停止分享並告訴大家，不然看的人會停在最後一格畫面
  const stop = useRef<(() => void) | null>(null);
  stop.current = hosting && isSharing ? () => stopSharing(true) : null;
  useEffect(() => () => stop.current?.(), []);

  // 重新整理後伺服器還記得在分享，但擷取的畫面已經沒了
  const lost = hosting && isSharing && !isStarting && !captureSettings;
  useEffect(() => {
    if (lost) stop.current?.();
  }, [lost]);

  if (!room) {
    return (
      <PageLayout title='觀影室' back={LOBBY}>
        <RoomLoading />
      </PageLayout>
    );
  }

  const owner = room.ownerName;
  // 剛接上時兩邊會各談一次，第二次失敗不影響已經有的畫面
  const unseen = error && !(isSharing && seen);
  return (
    <PageLayout
      title={room.name}
      sub={`${members.length} 人`}
      back={LOBBY}
      wide
      zone={null}
      className='ui-v-play ui-pb-w'
    >
      <div className='ui-play'>
        <div className='ui-play-v'>
          <div className='ui-pl ui-pb-sv' hidden={!able || !isSharing}>
            {isOwner ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                aria-label='你分享出去的畫面'
              />
            ) : (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                controls
                aria-label={`${owner}分享的畫面`}
                onEmptied={() => setSeen(false)}
                onLoadedMetadata={({ currentTarget: video }) => {
                  setSeen(true);
                  video.play().catch((reason: Error) => {
                    if (reason.name !== 'NotAllowedError') return;
                    // 還沒點過這一頁，瀏覽器不准出聲：先靜音播，畫面才會動
                    video.muted = true;
                    void video.play();
                    toast('有畫面，但瀏覽器先關掉聲音，按畫面上的喇叭就能打開');
                  });
                }}
              />
            )}
          </div>
          {(!able || !isSharing) && (
            <Off
              isOwner={isOwner}
              able={able}
              isSharing={isSharing}
              owner={owner}
            />
          )}
        </div>
        <div className='ui-play-i ui-pb-i'>
          <div className='ui-only-d ui-pb-h'>
            <h2>{room.name}</h2>
          </div>
          {isOwner ? (
            <RoomWho title='你是房主' sub='畫面由你分享' />
          ) : (
            <RoomWho
              title={isSharing ? `${owner}在分享螢幕` : `${owner}會分享螢幕`}
              sub='你只要看就好'
            />
          )}
          <RoomTools />
        </div>
        <div className='ui-play-p'>
          {isOwner ? (
            <Tabs
              label='分享設定和聊天'
              value={tab}
              onChange={setTab}
              items={[
                { value: 'share', label: '分享設定' },
                {
                  value: 'chat',
                  label: unread
                    ? `聊天\u3000${unreadText(unread)} 則新訊息`
                    : '聊天',
                },
              ]}
            />
          ) : (
            <h2 className='ui-pb-one'>聊天</h2>
          )}
          <div className='ui-play-b'>
            {!isOwner && unseen && (
              <div role='alert'>
                <Note
                  kind='bad'
                  title='畫面接不上'
                  acts={
                    <Btn onClick={() => window.location.reload()}>
                      重新整理
                    </Btn>
                  }
                >
                  重新整理會再接一次。還是不行，請{owner}停止分享再開始。
                </Note>
              </div>
            )}
            {isOwner && tab === 'share' ? (
              able ? (
                <>
                  <p className='ui-lt' aria-hidden>
                    畫質（開始以後不能換）
                  </p>
                  <Opts
                    label='畫質（開始以後不能換）'
                    value={quality}
                    onChange={(value) => {
                      setQuality(value);
                      localStorage.setItem(QUALITY_KEY, value);
                    }}
                    options={QUALITY.map(({ value, label, size, sub }) => ({
                      value,
                      label,
                      sub: (
                        <>
                          <span className='ui-num'>{size}</span>
                          {`\u3000${sub}`}
                        </>
                      ),
                      disabled: isStarting || isSharing,
                    }))}
                  />
                  <div className='ui-pb-act ui-stack'>
                    {error && (
                      <div role='alert'>
                        <Note
                          kind='bad'
                          title={
                            isSharing ? '有人接不到你的畫面' : '沒有開始分享'
                          }
                        >
                          {isSharing
                            ? '先停止分享，再按一次「開始分享」。'
                            : '可能是沒有選畫面，或瀏覽器擋下來了。再按一次「開始分享」，選一個分頁。'}
                        </Note>
                      </div>
                    )}
                    <Btn
                      kind={isSharing ? undefined : 'p'}
                      wide
                      icon={isSharing ? MonitorX : MonitorUp}
                      busy={isStarting}
                      onClick={() =>
                        isSharing ? stopSharing(true) : startSharing()
                      }
                    >
                      {isSharing ? '停止分享' : '開始分享'}
                    </Btn>
                    {isSharing && captureSettings?.width && (
                      <p className='ui-dim ui-num' role='status'>
                        實際送出 {captureSettings.width}×
                        {captureSettings.height}
                        {captureSettings.frameRate &&
                          `\u3000每秒 ${Math.round(
                            captureSettings.frameRate
                          )} 張`}
                      </p>
                    )}
                    <Btn wide icon={SquareArrowOutUpRight} href='/' newTab>
                      開新分頁逛網站
                    </Btn>
                    <p className='ui-dim'>
                      分享時這一頁不要關。選「分頁」會比選整個螢幕順。
                    </p>
                  </div>
                </>
              ) : (
                <Note
                  title='換到電腦繼續'
                  acts={
                    <Btn
                      icon={Copy}
                      onClick={() =>
                        // 帶房主憑證，同一個帳號在電腦打開才接得到房主。放在 # 後面才不會送到伺服器、留在日誌裡
                        copy(
                          `${inviteUrl(room.id)}#owner=${room.ownerToken}`,
                          '連結複製好了，只給自己用，不要傳給別人'
                        )
                      }
                    >
                      複製這間房的連結
                    </Btn>
                  }
                >
                  把連結傳到電腦，用瀏覽器打開就能分享。
                </Note>
              )
            ) : (
              <>
                <RoomPeople />
                <RoomChat />
              </>
            )}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}

/** 還沒有畫面時，說現在在等什麼、能不能在這台裝置用 */
function Off({
  isOwner,
  able,
  isSharing,
  owner,
}: {
  isOwner: boolean;
  able: boolean;
  isSharing: boolean;
  owner: string;
}) {
  let Icon = MonitorUp;
  let title = '還沒開始分享';
  let text = '按「開始分享」，再選要給大家看的瀏覽器分頁。';
  if (isOwner && !able) {
    title = window.isSecureContext
      ? '手機不能分享螢幕'
      : '這個網址不能分享螢幕';
    text = window.isSecureContext
      ? '用電腦打開這間房就可以。用手機的人一樣看得到。'
      : '網址要是 https 開頭，瀏覽器才准分享螢幕。請站長給你正確的網址。';
    if (isSharing) {
      title = '正在用你的電腦分享';
      text = '畫面要在電腦上停止。這裡可以看聊天。';
    }
  } else if (!able) {
    Icon = MonitorX;
    title = '這個瀏覽器看不到分享的畫面';
    text = '換 Chrome、Edge 或 Safari 打開這間房就可以。聊天還是能用。';
  } else if (!isOwner) {
    Icon = Hourglass;
    title = `等${owner}開始分享`;
    text = '開始後畫面會自動出現，你不用按。';
  }
  return (
    <div className='ui-pb-off' role='status'>
      <Icon className='ui-ic' aria-hidden />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
