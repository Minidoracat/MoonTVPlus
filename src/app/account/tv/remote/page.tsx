'use client';

import {
  type LucideIcon,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Delete,
  House,
  Keyboard,
  Menu,
  RefreshCw,
  Send,
  Tv,
} from 'lucide-react';
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import type {
  TVRemoteDevice,
  TVRemoteKey,
  TVRemoteTextMode,
} from '@/lib/tv-remote-types';

import { AccountFrame } from '@/components/account/AccountFrame';
import { RowsSkel } from '@/components/account/RowsSkel';
import { useLoad } from '@/components/account/useLoad';
import { Btn, Chip, Empty, Field, Note, toast } from '@/components/ui';

/** 電視版每一頁叫什麼，給「目前停在哪裡」用 */
const PLACES: Record<string, string> = {
  '': '首頁',
  movie: '電影',
  series: '劇集',
  anime: '動漫',
  variety: '綜藝',
  live: '直播',
  search: '搜尋',
  private: '私人影庫',
  me: '我的',
  detail: '影片介紹',
  play: '播放頁',
};

/** 照九宮格的順序排，中間那顆是確認 */
const PAD: [TVRemoteKey, string, string, LucideIcon?][] = [
  ['up', '上', 'ui-u', ChevronUp],
  ['left', '左', 'ui-l', ChevronLeft],
  ['ok', '確認', 'ui-o'],
  ['right', '右', 'ui-r', ChevronRight],
  ['down', '下', 'ui-b', ChevronDown],
];

/** 遙控器的一顆鍵。hold：按住會一直送，和真的遙控器一樣（只給方向鍵） */
function Key({
  label,
  hold,
  className = '',
  onPress,
  children,
}: {
  label?: string;
  hold?: boolean;
  className?: string;
  onPress: (repeat: boolean) => void;
  children: ReactNode;
}) {
  const timer = useRef(0);
  const release = () => window.clearTimeout(timer.current);
  useEffect(() => release, []);
  const again = () => {
    onPress(true);
    timer.current = window.setTimeout(again, 130);
  };
  return (
    <button
      type='button'
      aria-label={label}
      className={`ui-sa-k ${className}`}
      onPointerDown={(event) => {
        if (!hold || event.button) return;
        onPress(false);
        release();
        timer.current = window.setTimeout(again, 360);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        // 手指按下去的時候已經送過了；鍵盤和讀屏軟體只有 click，detail 是 0
        if (!hold || !event.detail) onPress(false);
      }}
    >
      {children}
    </button>
  );
}

export default function RemotePage() {
  const { data, failed, load } = useLoad<{ devices: TVRemoteDevice[] }>(
    '/api/tv-remote/devices'
  );
  const [picked, setPicked] = useState('');
  const [text, setText] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lost, setLost] = useState(false);

  const devices = data?.devices ?? [];
  const device =
    devices.find(({ deviceId }) => deviceId === picked) ?? devices[0];

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setLost(false);
    setRefreshing(false);
  };

  const send = async (kind: 'key' | 'text', command: object) => {
    const response = await fetch(`/api/tv-remote/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: device.deviceId, command }),
    }).catch(() => null);
    setLost(!response?.ok);
    return !!response?.ok;
  };
  const press = (key: TVRemoteKey, repeat = false) =>
    void send('key', { key, repeat });
  const type = (mode: TVRemoteTextMode) => send('text', { mode, text });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (text && (await type('replace'))) {
      toast(`已經送到${device.deviceName}`);
    }
  };

  const reload = (main?: boolean) => (
    <Btn
      kind={main ? 'p' : 'q'}
      sm={!main}
      icon={RefreshCw}
      busy={refreshing}
      onClick={refresh}
    >
      重新整理
    </Btn>
  );

  let body: ReactNode = (
    <>
      <p className='ui-sa-tip'>正在找電視</p>
      <RowsSkel count={3} />
    </>
  );
  if (failed) {
    body = (
      <Empty icon={Tv} title='看不到有哪些電視' acts={reload(true)}>
        可能是網路斷了，或伺服器正在重新啟動。
      </Empty>
    );
  } else if (data && !device) {
    body = (
      <Empty icon={Tv} title='找不到開著的電視' acts={reload(true)}>
        先在電視上打開電視版，用同一個帳號登入，再回來按重新整理。
      </Empty>
    );
  } else if (device) {
    const place = PLACES[device.currentPath.split('/')[2] ?? ''];
    body = (
      <>
        <div className='ui-row' role='group' aria-label='要控制哪一台電視'>
          {devices.map(({ deviceId, deviceName }) => (
            <Chip
              key={deviceId}
              on={deviceId === device.deviceId}
              onClick={() => {
                setPicked(deviceId);
                setLost(false);
              }}
            >
              {deviceName}
            </Chip>
          ))}
          {reload()}
        </div>
        {lost ? (
          <Note kind='bad' title={`${device.deviceName}沒有收到`}>
            電視可能關掉了，或離開了電視版。按「重新整理」看它還在不在。
          </Note>
        ) : (
          <p className='ui-sa-tip' role='status'>
            正在控制{device.deviceName}
            {place && `，剛才停在${place}`}。
          </p>
        )}
        <div className='ui-sa-two'>
          <div className='ui-sa-pad'>
            <Btn icon={ArrowLeft} onClick={() => press('back')}>
              返回
            </Btn>
            <Btn icon={House} onClick={() => press('home')}>
              主頁
            </Btn>
            <Btn icon={Menu} onClick={() => press('menu')}>
              選單
            </Btn>
            {PAD.map(([key, label, place, Icon]) => (
              <Key
                key={key}
                hold={!!Icon}
                label={label}
                className={place}
                onPress={(repeat) => press(key, repeat)}
              >
                {Icon ? <Icon className='ui-ic' aria-hidden /> : label}
              </Key>
            ))}
          </div>
          <div className='ui-stack'>
            <form className='ui-stack' onSubmit={submit}>
              <Field
                label='打字送到電視'
                icon={Keyboard}
                placeholder='例：夜航燈塔'
                enterKeyHint='send'
                autoComplete='off'
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              <div className='ui-row'>
                <Btn type='submit' icon={Send} disabled={!text}>
                  送出
                </Btn>
                <Btn icon={Delete} onClick={() => type('backspace')}>
                  退一格
                </Btn>
                <Btn
                  onClick={() => {
                    setText('');
                    void type('clear');
                  }}
                >
                  清空
                </Btn>
              </div>
            </form>
            <div className='ui-sa-num' role='group' aria-label='數字'>
              {Array.from('1234567890').map((digit) => (
                <Key
                  key={digit}
                  onPress={() => void send('key', { key: 'digit', digit })}
                >
                  {digit}
                </Key>
              ))}
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <AccountFrame page='tv' title='電視遙控器' back='/account/tv?tab=web'>
      {body}
    </AccountFrame>
  );
}
