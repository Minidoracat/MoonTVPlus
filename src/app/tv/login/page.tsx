'use client';

import { RefreshCw } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useTVKeys } from '@/components/tv/keys';
import TVLayout, { TVBrand } from '@/components/tv/TVLayout';
import { TVBtn, TVQr } from '@/components/tv/ui';
import { toast } from '@/components/ui';

import { safePath } from '@/app/login/entry';

interface Ticket {
  token: string;
  code: string;
  endsAt: number;
}

const STEPS = [
  '打開手機相機，掃右邊的碼',
  '在手機上按「讓電視登入」',
  '電視會自己進去，不用再按',
];

export default function TVLoginPage() {
  const redirect = useSearchParams().get('redirect');
  /** null：還沒拿到；failed：拿不到，會自動再試 */
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [failed, setFailed] = useState(false);
  /** 進行到第幾步，和 STEPS 對應 */
  const [step, setStep] = useState(0);
  const [left, setLeft] = useState(0);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const making = useRef(false);

  const make = useCallback(async () => {
    if (making.current) return false;
    making.current = true;
    let next: Ticket | null = null;
    try {
      const response = await fetch('/api/auth/qr/create', { method: 'POST' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { token, code, ttl } = await response.json();
      // 不用伺服器給的時刻：電視的時鐘常常不準，會一直以為過期了
      next = { token, code, endsAt: Date.now() + ttl * 1000 };
      setLeft(ttl);
      setStep(0);
    } catch {
      // 下面會寫原因，過幾秒再試
    }
    making.current = false;
    setTicket(next);
    setFailed(!next);
    setOffline(false);
    return Boolean(next);
  }, []);

  useEffect(() => {
    void make();
  }, [make]);

  useEffect(() => {
    if (!failed) return undefined;
    // 電視剛開機時 Wi-Fi 常常還沒連上，自己再試就好
    const timer = window.setInterval(make, 5000);
    return () => window.clearInterval(timer);
  }, [failed, make]);

  useEffect(() => {
    if (!ticket || step > 0) return undefined;
    // 只負責倒數。要不要換碼由下面問伺服器：手機可能在最後一秒掃到了
    const timer = window.setInterval(() => {
      const seconds = Math.ceil((ticket.endsAt - Date.now()) / 1000);
      setLeft(Math.max(0, seconds));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [ticket, step]);

  useEffect(() => {
    if (!ticket) return undefined;
    let alive = true;
    let timer = 0;
    let scanned = false;
    const next = () => {
      // 倒數到了就馬上問，不用等滿兩秒
      const rest = ticket.endsAt - Date.now();
      timer = window.setTimeout(poll, rest > 0 ? Math.min(rest, 2000) : 2000);
    };
    const poll = async () => {
      try {
        const response = await fetch(
          `/api/auth/qr/status?token=${encodeURIComponent(ticket.token)}`,
          { cache: 'no-store' }
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { status } = await response.json();
        if (!alive) return;
        setOffline(false);
        if (status === 'confirmed') {
          setStep(2);
          // 帳號的設定寫在整頁裡，要整頁重新載入才會換成這個帳號的
          window.location.replace(safePath(redirect, '/tv'));
          return;
        }
        if (status === 'scanned') {
          scanned = true;
          setStep(1);
        } else if (status !== 'pending') {
          const made = await make();
          if (made && status === 'cancelled') {
            toast('手機上按了不要登入，請掃新的碼');
          } else if (made && scanned) toast('時間過了，請掃新的碼');
          return;
        }
      } catch {
        if (alive) setOffline(true);
      }
      if (alive) next();
    };
    next();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [ticket, make, redirect]);

  // 還沒登入，沒有上一頁可以回
  useTVKeys((key) => key === 'back' || key === 'home');

  const change = async () => {
    setBusy(true);
    if (ticket) {
      // 舊的碼當場作廢，免得手機拿它按了登入，電視卻沒反應
      await fetch('/api/auth/qr/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: ticket.token }),
      }).catch(() => null);
    }
    if (await make()) toast('換好了，請掃新的碼');
    setBusy(false);
  };

  let state = ['正在拿 QR 碼', ''];
  if (failed) {
    state = ['拿不到 QR 碼', '看看電視有沒有連上網路，連上就會自己出現'];
  } else if (offline) {
    state = ['連線斷了', '正在重新連，先不要掃'];
  } else if (ticket) {
    state = [
      ['等你掃碼', ''],
      ['手機掃到了', '請在手機上按「讓電視登入」'],
      ['登入好了', '正在打開首頁'],
    ][step];
  }

  return (
    <TVLayout bare>
      <header className='ui-tv-nav'>
        <TVBrand />
      </header>
      <main className='ui-tv-lg'>
        <div>
          <h1>用手機登入</h1>
          <ol>
            {STEPS.map((text, index) => (
              <li
                key={text}
                className={index === step ? 'ui-on' : undefined}
                aria-current={index === step ? 'step' : undefined}
              >
                {text}
              </li>
            ))}
          </ol>
          <p className='ui-tv-note'>
            會用手機上登入的帳號；要換人，請用他的手機掃。
            <br />
            手機還沒登入本站的話，會先帶你去登入。
          </p>
          <div className='ui-tv-btns'>
            <TVBtn icon={RefreshCw} busy={busy} onClick={change}>
              換一個 QR 碼
            </TVBtn>
          </div>
        </div>
        <div>
          <TVQr
            data={
              ticket
                ? `${window.location.origin}/qr-login?token=${ticket.token}`
                : ''
            }
            size={600}
            label='登入用的 QR 碼'
          />
          <p>
            <span role='status'>
              <b>{state[0]}</b>
              {state[1] && `\u3000${state[1]}`}
            </span>
            {ticket && !offline && step === 0 && (
              <>
                {'　'}
                <span className='ui-num'>{left}</span> 秒後自動換新的碼
              </>
            )}
          </p>
          {ticket && step === 0 && (
            <p className='ui-tv-note'>
              掃不到就在手機打開{' '}
              <span className='ui-tv-url'>{window.location.host}/tv-code</span>
              <br />
              輸入這組號碼{'　'}
              <b className='ui-num'>
                {ticket.code.slice(0, 3)} {ticket.code.slice(3)}
              </b>
            </p>
          )}
        </div>
      </main>
    </TVLayout>
  );
}
