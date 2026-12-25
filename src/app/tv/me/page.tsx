'use client';

import clsx from 'clsx';
import { Check, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  type AuthInfo,
  clearAuthCookie,
  getAuthInfoFromBrowserCookie,
} from '@/lib/auth';
import { TOKEN_CONFIG } from '@/lib/token-config';
import {
  type TVPlayerUpDownAction,
  DEFAULT_TV_PLAYER_UP_DOWN_ACTION,
  loadTVPlayerUpDownAction,
  saveTVPlayerUpDownAction,
} from '@/lib/tv-preferences';

import TVLayout from '@/components/tv/TVLayout';
import { TVAsk, TVBtn, TVHead, TVQr } from '@/components/tv/ui';
import { usePhoneRemote } from '@/components/tv/usePhoneRemote';
import { Act } from '@/components/ui';

const ROLES = { owner: '站長', admin: '管理員', user: '一般帳號' };

const UP_DOWN: [TVPlayerUpDownAction, string, string][] = [
  ['wake-menu', '叫出按鈕', '選集、換來源、設定'],
  ['volume', '調音量', '電視遙控器沒有音量鍵時用'],
];

/** 什麼時候登入這台的。cookie 上的 timestamp 每幾小時會換新，不是登入的時間 */
const loginTime = ({ refreshExpires }: AuthInfo) => {
  if (!refreshExpires) return '';
  const date = new Date(refreshExpires - TOKEN_CONFIG.REFRESH_TOKEN_AGE);
  const clock = [date.getHours(), date.getMinutes()]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${clock}`;
};

export default function TVMePage() {
  const router = useRouter();
  const [me, setMe] = useState<AuthInfo | null>(null);
  const [upDown, setUpDown] = useState(DEFAULT_TV_PLAYER_UP_DOWN_ACTION);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const remote = usePhoneRemote();

  useEffect(() => {
    const auth = getAuthInfoFromBrowserCookie();
    if (!auth) router.replace('/tv/login?redirect=/tv/me');
    setMe(auth);
    setUpDown(loadTVPlayerUpDownAction());
  }, [router]);

  const logout = async () => {
    setLeaving(true);
    // 連不上伺服器也把這台的登入拿掉，不然看起來登出了其實沒有
    await fetch('/api/logout', { method: 'POST' }).catch(() => null);
    clearAuthCookie();
    // 整頁重開，前一個人的紀錄才不會留在記憶體裡
    window.location.replace('/tv/login');
  };

  if (!me) return <TVLayout ready={false}>{null}</TVLayout>;

  // 只用密碼的站台沒有帳號名稱，也不知道什麼時候登入
  const name = me.username || ROLES.owner;
  const time = loginTime(me);
  return (
    <TVLayout>
      <div className='ui-tv-me'>
        <div>
          <div className='ui-tv-who'>
            <span className='ui-tv-logo' aria-hidden>
              {Array.from(name)[0].toUpperCase()}
            </span>
            <div>
              <h1>{name}</h1>
              <p className='ui-tv-note'>
                {me.username
                  ? ROLES[me.role ?? 'user']
                  : '這個網站只用一組密碼'}
                {time && (
                  <>
                    {'　'}
                    <span className='ui-num'>{time}</span> 登入這台電視
                  </>
                )}
              </p>
            </div>
          </div>
          <TVHead>播放時，上下鍵要做什麼</TVHead>
          <div
            className='ui-tv-opt'
            role='radiogroup'
            aria-label='播放時，上下鍵要做什麼'
          >
            {UP_DOWN.map(([value, label, hint]) => {
              const on = value === upDown;
              return (
                <Act
                  key={value}
                  role='radio'
                  aria-checked={on}
                  data-tv-first={on || undefined}
                  className={clsx('ui-tv-li', on && 'ui-on')}
                  onClick={() => {
                    setUpDown(value);
                    saveTVPlayerUpDownAction(value);
                  }}
                >
                  <span className='ui-tv-tick'>
                    <Check className='ui-ic' aria-hidden />
                  </span>
                  <b>{label}</b>
                  <small>{hint}</small>
                </Act>
              );
            })}
          </div>
          <p className='ui-tv-note'>
            按確定才會改，只改這台電視。選「調音量」的話，播放時長按確定叫出按鈕。
          </p>
          <div className='ui-tv-btns'>
            <TVBtn icon={LogOut} red onClick={() => setAsking(true)}>
              登出這台電視
            </TVBtn>
          </div>
        </div>
        <div className='ui-tv-info'>
          <TVHead>用手機當遙控器</TVHead>
          <TVQr data={remote.url} size={460} label='手機遙控器的 QR 碼' />
          <p>
            {remote.lan
              ? '手機和電視連同一個 Wi-Fi，用手機掃這個碼。'
              : '手機登入同一個帳號，掃這個碼。'}
            可以選片，也可以打字。
          </p>
          <p className='ui-tv-note'>
            掃不到就在手機輸入
            <br />
            {remote.url.replace(/^https?:\/\//, '')}
          </p>
        </div>
      </div>
      {asking && (
        <TVAsk
          title='要登出這台電視嗎？'
          text={
            <>
              下次要再用手機掃碼才能進來。
              {/* 電視用的是手機那份登入，撤掉就一起沒了；只用密碼的站沒有這回事 */}
              {me.tokenId && '幫它掃碼的手機也會一起登出。'}
              觀看紀錄和收藏都會留著。
            </>
          }
          onClose={() => setAsking(false)}
        >
          <TVBtn onClick={() => setAsking(false)}>不登出</TVBtn>
          <TVBtn icon={LogOut} red busy={leaving} onClick={logout}>
            登出這台電視
          </TVBtn>
        </TVAsk>
      )}
    </TVLayout>
  );
}
