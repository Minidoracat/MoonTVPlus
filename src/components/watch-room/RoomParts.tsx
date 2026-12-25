'use client';

import clsx from 'clsx';
import { Copy, Link, LogOut, Mic, MicOff, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/play.css';

import { useFollowBottom } from '@/hooks/useFollowBottom';
import { getStoredRoomInfo } from '@/hooks/useWatchRoom';

import {
  Avatar,
  Badge,
  Btn,
  Cmt,
  confirmBox,
  Empty,
  Field,
  Fold,
  Kv,
  Li,
  List,
  Note,
  Sheet,
  Skel,
  Sw,
  toast,
  Tool,
} from '@/components/ui';
import { inviteUrl, LOBBY } from '@/components/watch-room/room';
import {
  type RoomVoice,
  useWatchRoomContext,
  useWatchRoomContextSafe,
} from '@/components/WatchRoomProvider';

const EMOJI = '😀 😂 😍 🥰 😎 🤔 👍 👏 🎉 ❤️ 🔥 ⭐'.split(' ');

const clock = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DOING = { sync: '一起看片', music: '一起聽歌', screen: '分享螢幕' };

export const copy = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast(`這個瀏覽器不能自動複製，請自己抄下來：${text}`, { bad: true });
  }
};

/** 頁面上有房間的東西時，根版面那條浮動的就不用出現 */
const useDock = () => {
  const dock = useWatchRoomContextSafe()?.dock;
  useEffect(() => dock?.(), [dock]);
};

/**
 * 房間頁共用：重新整理後要先連線才接得回原本的房間，所以等一下；
 * 確定不在房裡就回觀影室。
 */
export const useRoomPage = () => {
  const watchRoom = useWatchRoomContext();
  const router = useRouter();
  const { currentRoom, config, isEnabled } = watchRoom;
  const had = useRef(false);
  const inRoom = Boolean(currentRoom);
  const off = Boolean(config) && !isEnabled;
  useEffect(() => {
    if (inRoom) {
      had.current = true;
      return undefined;
    }
    const check = () => {
      if (had.current || off || !getStoredRoomInfo()) router.replace(LOBBY);
    };
    check();
    // 接不回去時 useWatchRoom 只會清掉記住的房間，不會通知
    const timer = window.setInterval(check, 500);
    return () => window.clearInterval(timer);
  }, [inRoom, off, router]);
  return watchRoom;
};

/** 重新整理後，還沒接回房間時的畫面 */
export function RoomLoading() {
  const { reconnectFailed, signedOut, manualReconnect } = useWatchRoomContext();
  return reconnectFailed ? (
    <Empty
      icon={LogOut}
      title={signedOut ? '請重新登入' : '連不上觀影室'}
      acts={
        <>
          <Btn kind='p' onClick={manualReconnect}>
            {signedOut ? '重新登入' : '重新連線'}
          </Btn>
          <Btn href={LOBBY}>回觀影室</Btn>
        </>
      }
    >
      {signedOut
        ? '你的登入已經過期。登入以後會回到這間房。'
        : '可能是網路斷了，或伺服器正在重新啟動。'}
    </Empty>
  ) : (
    <div role='status'>
      <span className='ui-vh'>正在連回房間</span>
      <Skel kind='b' count={3} />
    </div>
  );
}

/** 房號和邀請連結；只有自己在房裡時放在聊天最上面 */
export function RoomCode() {
  const room = useWatchRoomContextSafe()?.currentRoom;
  if (!room) return null;
  return (
    <Note
      title={
        <>
          房號是 <span className='ui-num'>{room.id}</span>
        </>
      }
      acts={
        <Btn
          icon={Copy}
          onClick={() => copy(inviteUrl(room.id), '連結複製好了')}
        >
          複製邀請連結
        </Btn>
      }
    >
      傳給家人，他們在觀影室輸入就能進來。
    </Note>
  );
}

export function RoomMessages() {
  const watchRoom = useWatchRoomContextSafe();
  const messages = watchRoom?.chatMessages;
  const me = watchRoom?.socket?.id;
  const markRead = watchRoom?.markRead;
  // 訊息只留最近的，數量不會一直變多，所以看最後一則是哪一則
  const end = useFollowBottom(
    messages?.[messages.length - 1]?.id,
    messages?.reduce(
      (last, { userId, timestamp }) => (userId === me ? timestamp : last),
      0
    ) ?? 0
  );
  // 房主的進度每幾秒更新一次，不用跟著重畫整串訊息
  const rows = useMemo(
    () =>
      messages?.map(({ id, userName, content, timestamp }) => (
        <Cmt key={id} name={userName} time={clock.format(timestamp)}>
          {content}
        </Cmt>
      )),
    [messages]
  );
  // 掛著就是看到了；有新訊息時 markRead 會換一份
  useEffect(() => markRead?.(), [markRead]);
  if (!watchRoom?.currentRoom) return null;
  const alone = watchRoom.isOwner && watchRoom.members.length < 2;
  return (
    <div className='ui-pb-chat' role='log' aria-label='聊天'>
      {alone && <RoomCode />}
      {rows?.length
        ? rows
        : !alone && <p className='ui-pb-none'>還沒有訊息，先打聲招呼吧。</p>}
      <div ref={end} />
    </div>
  );
}

export function RoomSay() {
  const watchRoom = useWatchRoomContextSafe();
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  if (!watchRoom?.currentRoom) return null;
  const { isConnected, sendChatMessage } = watchRoom;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    sendChatMessage(text.trim());
    setText('');
  };
  return (
    <form className='ui-pb-in' onSubmit={send}>
      {picking && (
        <div className='ui-pb-em' role='group' aria-label='選一個表情送出'>
          {EMOJI.map((emoji) => (
            <button
              key={emoji}
              type='button'
              disabled={!isConnected}
              onClick={() => {
                sendChatMessage(emoji, 'emoji');
                setPicking(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      <span className='ui-fd-b'>
        <input
          value={text}
          maxLength={200}
          required
          disabled={!isConnected}
          placeholder={isConnected ? '傳訊息給大家' : '連回房間才能傳訊息'}
          aria-label='傳訊息給大家'
          enterKeyHint='send'
          autoComplete='off'
          onChange={(event) => setText(event.target.value)}
        />
      </span>
      <Btn aria-expanded={picking} onClick={() => setPicking(!picking)}>
        表情
      </Btn>
      <Btn type='submit' disabled={!isConnected}>
        送出
      </Btn>
    </form>
  );
}

/** 訊息和輸入列；手機的輸入列固定在底部五格上面 */
export function RoomChat() {
  return (
    <>
      <RoomMessages />
      <RoomSay />
    </>
  );
}

/** 電腦版聊天上面那排：房裡有誰 */
export function RoomPeople() {
  const watchRoom = useWatchRoomContextSafe();
  if (!watchRoom?.currentRoom) return null;
  return (
    <div
      className='ui-only-d ui-pb-mb'
      role='group'
      aria-label={`房裡有 ${watchRoom.members.length} 人`}
    >
      {watchRoom.members.map(({ id, name, isOwner }) => (
        <span key={id}>
          <Avatar name={name} />
          <b>{name}</b>
          {isOwner && <Badge>房主</Badge>}
        </span>
      ))}
    </div>
  );
}

/** 誰在控制播放 */
export function RoomWho({ title, sub }: { title: ReactNode; sub: ReactNode }) {
  useDock();
  const room = useWatchRoomContextSafe()?.currentRoom;
  if (!room) return null;
  return (
    <div className='ui-pb-who'>
      <Avatar name={room.ownerName} />
      <p>
        <b>{title}</b>
        <small>{sub}</small>
      </p>
    </div>
  );
}

/** 麥克風、邀請、離開。前面可以再放一顆這一頁自己的，例：換片 */
export function RoomTools({ children }: { children?: ReactNode }) {
  useDock();
  return <RoomActs>{children}</RoomActs>;
}

/** 浮動那條打開的面板用這個：不能算「頁面上有」，不然那條會消失 */
export function RoomActs({ children }: { children?: ReactNode }) {
  const watchRoom = useWatchRoomContextSafe();
  const [inviting, setInviting] = useState(false);
  const mine = Boolean(watchRoom?.isOwner);
  if (!watchRoom?.currentRoom) return null;
  const { currentRoom: room, isConnected, signedOut, voice } = watchRoom;
  const lost = watchRoom.reconnectFailed ? '和房間斷線了' : '正在重新連線…';

  const leave = async () => {
    const yes = await confirmBox(
      mine
        ? {
            title: '要關掉這間房嗎？',
            text: '你是房主。你離開後房間會關掉，房裡的人也會退出。',
            yes: '離開並關掉房間',
            no: '留下來',
            danger: true,
          }
        : {
            title: '要離開這間房嗎？',
            text: '其他人會繼續。想再進來，用房號或邀請連結就可以。',
            yes: '離開房間',
            no: '留下來',
          }
    );
    if (!yes) return;
    watchRoom.leaveRoom();
    toast(mine ? '房間關掉了' : `已經離開「${room.name}」`);
  };

  return (
    <>
      <div className={clsx('ui-tools', !children && 'ui-pb-t3')}>
        {children}
        <Tool
          icon={voice.mic ? Mic : MicOff}
          className={voice.mic ? 'ui-on' : undefined}
          disabled={!isConnected && !voice.mic}
          onClick={() => voice.setMic(!voice.mic)}
        >
          {voice.mic ? '關麥克風' : '開麥克風'}
        </Tool>
        <Tool icon={UserPlus} onClick={() => setInviting(true)}>
          邀請
        </Tool>
        <Tool icon={LogOut} onClick={leave}>
          離開
        </Tool>
      </div>
      <p className='ui-pb-vs' role='status'>
        {voiceText(voice, watchRoom.members.length)}
      </p>
      {!isConnected && (
        <div className='ui-pb-re' role='status'>
          <Note
            kind='warn'
            title={signedOut ? '請重新登入' : lost}
            acts={
              watchRoom.reconnectFailed && (
                <Btn onClick={watchRoom.manualReconnect}>
                  {signedOut ? '重新登入' : '重新連線'}
                </Btn>
              )
            }
          >
            {signedOut
              ? '你的登入已經過期。登入以後會回到這裡，再跟上大家。'
              : '這段時間不會跟著大家的進度，也收不到訊息。'}
          </Note>
        </div>
      )}
      <Invite open={inviting} onClose={() => setInviting(false)} />
    </>
  );
}

/** useVoiceChat 的錯誤是簡體句子，依內容換成說得出下一步的話 */
const voiceText = (
  { mic, isConnecting, error, strategy }: RoomVoice,
  people: number
) => {
  if (error?.includes('音频播放失败')) {
    return '別人的聲音放不出來。到「邀請」把「聽大家說話」關掉再打開。';
  }
  if (!mic) return '';
  if (isConnecting) return '正在打開麥克風…';
  if (people < 2) return '麥克風開著，房裡現在只有你。';
  if (error && !/服务器中转模式|麦克风未/.test(error)) {
    return '語音接不上，把麥克風關掉再開一次。';
  }
  return error || strategy === 'server-only'
    ? '麥克風開著，聲音由伺服器中轉，會慢一點。'
    : '麥克風開著，大家聽得到你。';
};

function Invite({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currentRoom: room, members, voice } = useWatchRoomContext();
  if (!room) return null;
  const url = inviteUrl(room.id);
  const others = members.length > 1;
  return (
    <Sheet open={open} onClose={onClose} title='邀請家人' sub={room.name}>
      <div className='ui-pb-code'>
        <div>
          <small>房號</small>
          <b className='ui-num'>{room.id}</b>
        </div>
        <Btn icon={Copy} onClick={() => copy(room.id, '房號複製好了')}>
          複製房號
        </Btn>
      </div>
      <div className='ui-stack'>
        <Field
          label='邀請連結'
          value={url}
          readOnly
          onFocus={(event) => event.target.select()}
          hint='打開就會進房。有設密碼的房間，還是要輸入密碼。'
        />
        <Btn
          kind='p'
          wide
          icon={Link}
          onClick={() => copy(url, '連結複製好了')}
        >
          複製連結
        </Btn>
      </div>
      <List title={others ? `房裡有 ${members.length} 人` : '房裡現在只有你'}>
        {members.map((member) => (
          <Li
            key={member.id}
            plain
            thumb={<Avatar name={member.name} />}
            name={member.name}
            sub={member.isOwner ? '房主，控制播放' : '一起看'}
          />
        ))}
      </List>
      <List>
        <Sw
          name='聽大家說話'
          sub='關掉就只看片，不聽麥克風'
          checked={voice.speaker}
          onChange={voice.setSpeaker}
        />
      </List>
      <Fold title='這間房的資料'>
        <Kv
          rows={[
            ['名稱', room.name],
            ['說明', room.description],
            ['一起做', DOING[room.roomType]],
            ['列在觀影室', room.isPublic ? '有' : '沒有，要有房號或連結'],
            ['密碼', room.password || (room.hasPassword ? '有' : '沒有')],
          ]}
        />
      </Fold>
    </Sheet>
  );
}
