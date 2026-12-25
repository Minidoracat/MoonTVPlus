'use client';

import { House, LogIn, Tv } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import { Avatar, Btn, Note, toast } from '@/components/ui';

import { type Problem, NO_NET } from '../login/entry';
import { EntryFrame } from '../login/frame';

type Step = 'ask' | 'login' | 'done' | 'old';

const HOME = (
  <Btn icon={House} wide href='/'>
    手機回首頁
  </Btn>
);

const tell = (action: 'scan' | 'confirm' | 'cancel', token: string) =>
  fetch(`/api/auth/qr/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => null);

function QrLogin() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const [step, setStep] = useState<Step | null>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const account = getAuthInfoFromBrowserCookie();
    // 只用密碼的站台沒有帳號名稱
    setName(account?.username || '站長');
    if (!token) setStep('old');
    else {
      setStep(account ? 'ask' : 'login');
      // 電視收到後會改寫「手機掃到了」；沒送到也不影響登入
      void tell('scan', token);
    }
  }, [token]);

  const confirm = async () => {
    setProblem(null);
    setBusy(true);
    const response = await tell('confirm', token);
    setBusy(false);
    if (response?.ok) setStep('done');
    else if (response?.status === 401) setStep('login');
    else if (response && response.status < 500) setStep('old');
    else {
      setProblem(
        response
          ? { title: '電視沒有登入成功', text: '等一下再按一次。' }
          : NO_NET
      );
    }
  };

  const cancel = async () => {
    await tell('cancel', token);
    toast('沒有讓電視登入');
    router.replace('/');
  };

  const who = (
    <div className='ui-yb-who'>
      <Avatar name={name} />
      <span>
        <b>{name}</b>
        <small className='ui-dim'>電視會用這個帳號看片，進度也記在這裡</small>
      </span>
    </div>
  );

  if (!step) return null;
  if (step === 'login') {
    return (
      <EntryFrame
        title='這支手機還沒登入'
        sub='先在手機上登入，再回來這裡讓電視登入。'
      >
        <Btn
          kind='p'
          icon={LogIn}
          wide
          href={`/login?redirect=${encodeURIComponent(
            `/qr-login?token=${encodeURIComponent(token)}`
          )}`}
        >
          先登入手機
        </Btn>
        <p className='ui-dim'>登入後會自動回到這一頁，不用重新掃。</p>
      </EntryFrame>
    );
  }
  if (step === 'done') {
    return (
      <EntryFrame
        title='手機這邊好了'
        sub='回頭看電視，幾秒內會進到首頁。沒進去的話，再掃一次電視上的新碼。'
      >
        {who}
        {HOME}
      </EntryFrame>
    );
  }
  if (step === 'old') {
    return (
      <EntryFrame title='QR 碼過期了' sub='電視上會換一張新的。'>
        <ol className='ui-yb-ol'>
          <li>看電視上的 QR 碼，沒有換新就按「換一張」。</li>
          <li>用手機相機再掃一次。</li>
        </ol>
        {HOME}
      </EntryFrame>
    );
  }
  return (
    <EntryFrame
      title={
        <>
          要讓客廳電視
          <br />
          登入你的帳號嗎？
        </>
      }
      sub='先看一下電視，QR 碼是不是正顯示在上面。'
    >
      {who}
      {problem && (
        <Note kind='bad' title={problem.title}>
          {problem.text}
        </Note>
      )}
      <div className='ui-yb-a'>
        <Btn kind='p' icon={Tv} busy={busy} onClick={confirm}>
          讓電視登入
        </Btn>
        <Btn disabled={busy} onClick={cancel}>
          不要登入
        </Btn>
      </div>
      <p className='ui-dim'>不是你自己掃的，請按「不要登入」。</p>
    </EntryFrame>
  );
}

export default function QrLoginPage() {
  return (
    <Suspense>
      <QrLogin />
    </Suspense>
  );
}
