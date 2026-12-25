'use client';

import {
  DoorOpen,
  Film,
  Hourglass,
  Lock,
  MonitorUp,
  Music,
  Plus,
  RefreshCw,
  Tv,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/play.css';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { getStoredRoomInfo } from '@/hooks/useWatchRoom';

import PageLayout from '@/components/PageLayout';
import {
  Btn,
  confirmBox,
  Empty,
  Field,
  Fold,
  Li,
  List,
  Note,
  Opts,
  Pic,
  Sheet,
  Skel,
  Sw,
  toast,
} from '@/components/ui';
import {
  ago,
  canWatchScreen,
  roomDoing,
  roomError,
  roomHref,
} from '@/components/watch-room/room';
import { useWatchRoomContext } from '@/components/WatchRoomProvider';

import type { Room, RoomType } from '@/types/watch-room';

/** 要加入哪一間。token 是房主把連結傳到自己另一台裝置時帶的 */
interface Target {
  id: string;
  name?: string;
  owner?: string;
  token?: string;
  /** 已經問過，可以離開原本的房間 */
  sure?: boolean;
  wrong?: boolean;
}

/** 「換到電腦繼續」的房主憑證。放在網址 # 後面，瀏覽器不會送到伺服器 */
const hashToken = () =>
  typeof window === 'undefined'
    ? undefined
    : new URLSearchParams(window.location.hash.slice(1)).get('owner') ||
      undefined;

const userName = () => getAuthInfoFromBrowserCookie()?.username || '游客';

export default function WatchRoomPage() {
  return (
    <Suspense fallback={null}>
      <Lobby />
    </Suspense>
  );
}

function Lobby() {
  const router = useRouter();
  const query = useSearchParams();
  const linkId = query.get('room')?.trim().toUpperCase();
  const [linkToken, setLinkToken] = useState(hashToken);
  const watchRoom = useWatchRoomContext();
  const { currentRoom, isOwner, isConnected, leaveRoom, getRoomList } =
    watchRoom;

  const [creating, setCreating] = useState(false);
  const [asking, setAsking] = useState<Target | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [rooms, setRooms] = useState<Room[] | null>(null);

  const load = useCallback(async () => {
    try {
      setRooms(await getRoomList());
      return true;
    } catch {
      return false; // 沒連上：畫面依連線狀態說明
    }
  }, [getRoomList]);

  useEffect(() => {
    if (!isConnected) return undefined;
    void load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, [isConnected, load]);

  const tried = useRef(false);
  // 憑證讀到就從網址列拿掉，不留在瀏覽紀錄，也不會被一起複製出去
  useEffect(() => {
    const take = () => {
      const token = hashToken();
      if (!token) return;
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, '', pathname + search);
      tried.current = false;
      setLinkToken(token);
    };
    take();
    // 已經開著這一間的邀請連結，再貼上帶憑證的，瀏覽器不會重新載入
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, []);

  // 從邀請連結來的，加入後蓋掉這一筆，返回才不會又自動加入一次
  const go = (href: string) =>
    linkId ? router.replace(href) : router.push(href);

  /** 換房間前先問。加入成功才會離開原本那間，打錯房號或密碼還留在原地 */
  const leaveCurrent = async (yes: string, check = '') => {
    if (!currentRoom) return true;
    const sure = await confirmBox({
      title: `先離開「${currentRoom.name}」嗎？`,
      text: `一次只能在一間房。${
        isOwner ? '你是那間的房主，離開後它會關掉，房裡的人也會退出。' : ''
      }${check}`,
      yes,
      no: '留在原本的房間',
      danger: isOwner,
    });
    // 站外的伺服器可能是舊版，不會幫忙離開
    if (sure && watchRoom.config?.serverType === 'external') leaveRoom();
    return sure;
  };

  const enter = async (target: Target, password?: string) => {
    if (currentRoom?.id === target.id) {
      if (isOwner && linkId) toast('你就是這間房的房主，帶你回房間');
      go(roomHref(currentRoom, isOwner));
      return;
    }
    const listed = rooms?.find((room) => room.id === target.id);
    if (listed?.roomType === 'screen' && !canWatchScreen()) {
      toast('這個瀏覽器看不到分享的螢幕，請換 Chrome、Edge 或 Safari', {
        bad: true,
      });
      return;
    }
    if (listed?.hasPassword && password === undefined) {
      setAsking({ ...target, name: listed.name, owner: listed.ownerName });
      return;
    }
    const check = listed ? '' : `先看一下房號 ${target.id} 有沒有打錯。`;
    if (!target.sure && !(await leaveCurrent('離開，加入這間', check))) return;
    setBusy(target.id);
    try {
      const { room } = await watchRoom.joinRoom({
        roomId: target.id,
        password: password || undefined,
        userName: userName(),
        ownerToken: target.token,
        takeover: Boolean(target.token),
      });
      setAsking(null);
      go(roomHref(room, room.ownerId === watchRoom.socket?.id));
    } catch (error) {
      // 沒列出來的房間，要試過才知道有密碼
      if ((error as Error).message === '密码错误') {
        setAsking({ ...target, sure: true, wrong: password !== undefined });
      } else {
        toast(roomError(error), { bad: true });
      }
    } finally {
      setBusy(null);
    }
  };

  const enterRef = useRef(enter);
  enterRef.current = enter;
  useEffect(() => {
    if (!linkId || !isConnected || tried.current) return undefined;
    const run = () => {
      tried.current = true;
      void enterRef.current({ id: linkId, token: linkToken });
    };
    // 剛重新整理時，原本的房間還在接回來，等它一下
    const timer = window.setTimeout(
      run,
      currentRoom || !getStoredRoomInfo() ? 0 : 2500
    );
    return () => window.clearTimeout(timer);
  }, [linkId, linkToken, isConnected, currentRoom]);

  // 第一次連線要幾秒，先不說連不上
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (isConnected) return undefined;
    const timer = window.setTimeout(() => setLate(true), 10000);
    return () => window.clearTimeout(timer);
  }, [isConnected]);

  const others = rooms?.filter((room) => room.id !== currentRoom?.id);
  const offline = late || watchRoom.reconnectFailed;

  return (
    <PageLayout title='觀影室'>
      <Offline late={offline} />
      {busy && busy === linkId && (
        <div role='status'>
          <Note title='正在加入這間房…'>
            房號 <span className='ui-num'>{linkId}</span>
          </Note>
        </div>
      )}
      <div className='ui-pb-rg'>
        <section className='ui-pb-do'>
          <p>人在不同地方，也能同步看同一部片。房主按播放，大家一起播。</p>
          <Btn
            kind='p'
            wide
            icon={Plus}
            disabled={!isConnected}
            onClick={() => setCreating(true)}
          >
            開房間
          </Btn>
          <form
            className='ui-pb-join'
            onSubmit={(event) => {
              event.preventDefault();
              if (code.trim()) void enter({ id: code.trim().toUpperCase() });
            }}
          >
            <Field
              label='有房號？直接加入'
              placeholder='6 個英文或數字'
              value={code}
              required
              autoComplete='off'
              autoCapitalize='characters'
              spellCheck={false}
              maxLength={12}
              onChange={(event) => setCode(event.target.value)}
            />
            <Btn
              type='submit'
              disabled={!isConnected}
              busy={Boolean(busy) && busy === code.trim().toUpperCase()}
            >
              加入
            </Btn>
          </form>
        </section>
        <section className='ui-pb-ls'>
          {currentRoom && (
            <List title='你在這間房裡'>
              <RoomRow
                room={{ ...currentRoom, memberCount: watchRoom.members.length }}
                act='回去'
                mine
                href={roomHref(currentRoom, isOwner)}
              />
            </List>
          )}
          <div className='ui-sec-h'>
            <h2>開著的房間</h2>
            <Btn
              kind='q'
              icon={RefreshCw}
              disabled={!isConnected}
              onClick={async () => {
                toast((await load()) ? '已經更新' : roomError(null));
              }}
            >
              重新整理
            </Btn>
          </div>
          <RoomList
            rooms={others}
            late={offline}
            busy={busy}
            onPick={(room) => enter({ id: room.id })}
          />
        </section>
      </div>
      <CreateSheet
        open={creating}
        onClose={() => setCreating(false)}
        beforeCreate={() => leaveCurrent('離開，開新的')}
        onDone={(room) => {
          setCreating(false);
          go(roomHref(room, true));
        }}
      />
      <PasswordSheet
        target={asking}
        busy={Boolean(busy)}
        onClose={() => setAsking(null)}
        onSubmit={(password) => asking && enter(asking, password)}
      />
    </PageLayout>
  );
}

/** 連不上、沒開放、還在連時，說明原因和能做的事 */
function Offline({ late }: { late: boolean }) {
  const { config, isEnabled, isConnected, signedOut, manualReconnect } =
    useWatchRoomContext();
  if (config && !isEnabled) {
    const sharing = localStorage.getItem('watch_room_no_connect') === '1';
    return (
      <Note
        kind='warn'
        title={
          sharing ? '你正在另一個分頁分享螢幕' : '這個網站沒有開放觀影室'
        }
      >
        {sharing
          ? '分享的時候，其他分頁不能用觀影室。先到那個分頁停止分享並離開房間。'
          : '要用的話，請找站長打開。如果剛剛還能用，可能是伺服器正在重新啟動，等一下重新整理。'}
      </Note>
    );
  }
  if (isConnected || !late) return null;
  return (
    <Note
      kind='bad'
      title={signedOut ? '請重新登入' : '連不上觀影室'}
      acts={
        <Btn onClick={manualReconnect}>
          {signedOut ? '重新登入' : '重新連線'}
        </Btn>
      }
    >
      {signedOut
        ? '你的登入已經過期。登入以後會回到這裡，才能開房間、加入房間。'
        : '可能是網路斷了，或伺服器正在重新啟動。連上以後才能開房間、加入房間。'}
    </Note>
  );
}

function RoomList({
  rooms,
  late,
  busy,
  onPick,
}: {
  rooms?: Room[];
  late: boolean;
  busy: string | null;
  onPick: (room: Room) => void;
}) {
  const { config, isEnabled, currentRoom } = useWatchRoomContext();
  if (!rooms) {
    return late || (config && !isEnabled) ? (
      <Empty icon={DoorOpen} title='現在看不到房間'>
        觀影室可以用的時候，開著的房間會出現在這裡。
      </Empty>
    ) : (
      <Skel kind='b' count={3} />
    );
  }
  if (!rooms.length) {
    if (currentRoom) return <p className='ui-dim'>現在沒有別的房間。</p>;
    return (
      <Empty icon={DoorOpen} title='現在沒有人開房間'>
        開一間，把房號或連結傳給家人就能一起看。
      </Empty>
    );
  }
  return (
    <List>
      {rooms.map((room) => (
        <RoomRow
          key={room.id}
          room={room}
          act={busy === room.id ? '正在加入' : '加入'}
          disabled={Boolean(busy)}
          onClick={() => onPick(room)}
        />
      ))}
    </List>
  );
}

const ICON = { play: Film, live: Tv, screen: MonitorUp, music: Music };

function RoomRow({
  room,
  act,
  mine,
  ...rest
}: {
  room: Room;
  act: string;
  /** 自己在這一間：最後寫房號 */
  mine?: boolean;
  href?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const state = room.currentState;
  const Icon = state ? ICON[state.type] : Hourglass;
  return (
    <Li
      {...rest}
      thumb={
        state?.type === 'music' && state.song.pic ? (
          <Pic kind='b' src={state.song.pic} alt='' />
        ) : (
          <span className='ui-im ui-b ui-pb-ph'>
            <Icon className='ui-ic' aria-hidden />
          </span>
        )
      }
      name={
        <>
          {room.name}
          {room.hasPassword && <Lock className='ui-ic ui-pb-lk' aria-hidden />}
        </>
      }
      sub={
        <>
          {roomDoing(room)}
          <br />
          <span className='ui-num'>{room.memberCount}</span>
          {` 人\u3000${room.ownerName}開的\u3000`}
          {mine ? (
            <span className='ui-num'>房號 {room.id}</span>
          ) : room.hasPassword ? (
            '要密碼'
          ) : (
            ago(room.createdAt)
          )}
        </>
      }
      right={<span className='ui-pb-go'>{act}</span>}
    />
  );
}

function PasswordSheet({
  target,
  busy,
  onClose,
  onSubmit,
}: {
  target: Target | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (password: string) => void;
}) {
  const [password, setPassword] = useState('');
  useEffect(() => setPassword(''), [target?.id]);
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (password.trim()) onSubmit(password.trim());
  };
  return (
    <Sheet
      open={Boolean(target)}
      onClose={onClose}
      title={target?.name ? `加入「${target.name}」` : '輸入房間密碼'}
      sub='這間房要密碼'
      foot={
        <Btn
          kind='p'
          busy={busy}
          disabled={!password.trim()}
          onClick={() => submit()}
        >
          加入
        </Btn>
      }
    >
      <form className='ui-stack' onSubmit={submit}>
        {target?.wrong && (
          <div role='alert'>
            <Note kind='bad' title='密碼不對'>
              請再問一次{target.owner ? target.owner : '房主'}，大小寫也要一樣。
            </Note>
          </div>
        )}
        <Field
          label='密碼'
          type='password'
          icon={Lock}
          value={password}
          maxLength={20}
          autoFocus
          autoComplete='off'
          placeholder={`問${target?.owner || '房主'}密碼是什麼`}
          onChange={(event) => setPassword(event.target.value)}
        />
      </form>
    </Sheet>
  );
}

function CreateSheet({
  open,
  onClose,
  beforeCreate,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  beforeCreate: () => Promise<boolean>;
  onDone: (room: Room) => void;
}) {
  const { createRoom } = useWatchRoomContext();
  const [me, setMe] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<RoomType>('sync');
  const [isPublic, setPublic] = useState(false);
  const [password, setPassword] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMe(userName());
    setName(`${userName()}的房間`);
  }, []);

  const create = async () => {
    if (!(await beforeCreate())) return;
    setBusy(true);
    try {
      onDone(
        await createRoom({
          name: name.trim(),
          description: description.trim(),
          password: password.trim() || undefined,
          isPublic,
          roomType: type,
          userName: me,
        })
      );
    } catch (error) {
      toast(`房間沒有開成。${roomError(error)}`, { bad: true });
    } finally {
      setBusy(false);
    }
  };

  const music =
    typeof window !== 'undefined' && window.RUNTIME_CONFIG?.MUSIC_ENABLED;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='開房間'
      sub={`大家會看到你的名字：${me}`}
      foot={
        <Btn kind='p' busy={busy} disabled={!name.trim()} onClick={create}>
          開房間
        </Btn>
      }
    >
      <div className='ui-stack'>
        <Field
          label='房間名稱'
          value={name}
          maxLength={50}
          hint={name.trim() ? undefined : '先幫房間取個名字，家人才認得出來。'}
          onChange={(event) => setName(event.target.value)}
        />
        <div>
          <p className='ui-fd-l'>要一起做什麼</p>
          <Opts
            label='要一起做什麼'
            value={type}
            onChange={setType}
            options={[
              {
                value: 'sync' as RoomType,
                label: '一起看片',
                sub: '電影、劇集、直播，大家進度一樣',
                icon: Film,
              },
              {
                value: 'music' as RoomType,
                label: '一起聽歌',
                sub: '房主放歌，大家同時聽到',
                icon: Music,
              },
              {
                value: 'screen' as RoomType,
                label: '分享我的螢幕',
                sub: '要用電腦的瀏覽器才能分享',
                icon: MonitorUp,
              },
            ].filter((option) => option.value !== 'music' || music)}
          />
        </div>
        <List>
          <Sw
            name='讓站上的人看得到這個房間'
            sub='關掉的話，要有房號或連結才進得來'
            checked={isPublic}
            onChange={setPublic}
          />
        </List>
        <Fold title='設密碼、寫說明' sub='可以不填'>
          <div className='ui-stack'>
            <Field
              label='密碼'
              placeholder='不填就不用密碼'
              value={password}
              maxLength={20}
              autoComplete='off'
              onChange={(event) => setPassword(event.target.value)}
            />
            <Field
              label='說明'
              placeholder='例：每週六晚上八點'
              value={description}
              maxLength={200}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </Fold>
      </div>
    </Sheet>
  );
}
