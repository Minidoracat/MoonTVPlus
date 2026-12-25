'use client';

import { Copy, Send } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useRef, useState } from 'react';

import { Act, Btn, Note, toast } from '@/components/ui';

import {
  type Problem,
  NAME_HINT,
  nameError,
  NO_NET,
  registerError,
  safePath,
} from '../login/entry';
import { EntryField, EntryFrame } from '../login/frame';
import { Turnstile } from '../login/turnstile';

interface Errors {
  username?: string;
  password?: string;
  again?: string;
  invite?: string;
  note?: Problem;
}

const copy = (text: string) => {
  const failed = () =>
    toast('瀏覽器不給複製。長按那行字，自己選起來複製。', { bad: true });
  if (navigator.clipboard) {
    navigator.clipboard
      .writeText(text)
      .then(() => toast('複製好了，貼到 Telegram 傳出去'), failed);
  } else {
    failed();
  }
};

function Register() {
  const router = useRouter();
  const next = safePath(useSearchParams().get('redirect'), '/login');
  const [settings, setSettings] = useState<{
    invite: boolean;
    siteKey: string;
  } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [bind, setBind] = useState<{ code: string; deepLink?: string } | null>(
    null
  );
  const robot = useRef('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    const site = window.RUNTIME_CONFIG ?? {};
    if (!site.ENABLE_REGISTRATION) {
      router.replace('/login');
      return;
    }
    setSettings({
      invite: Boolean(site.REQUIRE_REGISTRATION_INVITE_CODE),
      siteKey: site.REGISTRATION_REQUIRE_TURNSTILE
        ? site.TURNSTILE_SITE_KEY
        : '',
    });
  }, [router]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!settings) return;
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '');
    const username = read('username');
    const password = read('password');
    const inviteCode = read('invite').trim();
    const found: Errors = {
      username: nameError(username),
      password: password.length < 6 ? '密碼至少要 6 個字。' : '',
      again: password !== read('again') ? '兩次打的不一樣，再輸入一次。' : '',
      invite:
        settings.invite && !inviteCode ? '還沒填邀請碼，跟站長拿。' : '',
    };
    if (!Object.values(found).some(Boolean)) {
      if (settings.siteKey && !robot.current) {
        found.note = {
          title: '還沒做真人驗證',
          text: '完成上面的驗證，再按註冊。',
        };
      }
    }
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setBusy(true);
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        inviteCode: settings.invite ? inviteCode : undefined,
        turnstileToken: settings.siteKey ? robot.current : undefined,
      }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    if (response?.ok) {
      if (data.telegramBind?.code) setBind(data.telegramBind);
      else router.replace(next);
      return;
    }
    setBusy(false);
    robot.current = '';
    setRound((now) => now + 1);
    setErrors(
      response ? registerError(response.status, data.error) : { note: NO_NET }
    );
  };

  if (bind) {
    const command = `/bind ${bind.code}`;
    return (
      <EntryFrame
        title='帳號開好了'
        sub='現在就能登入。想在 Telegram 收到新集數通知，可以順便綁定。'
        version
        background='REGISTER_BACKGROUND_IMAGE'
      >
        <div className='ui-yb-code'>
          <p>在 Telegram 傳這行字給機器人</p>
          <code>{command}</code>
          <small className='ui-dim'>
            10 分鐘內有效。過期了，登入後到設定裡再拿一次。
          </small>
          <div className='ui-acts'>
            {bind.deepLink && (
              <Btn icon={Send} href={bind.deepLink} newTab>
                打開 Telegram
              </Btn>
            )}
            <Btn icon={Copy} onClick={() => copy(command)}>
              複製
            </Btn>
          </div>
        </div>
        <Btn kind='p' wide onClick={() => router.replace(next)}>
          去登入
        </Btn>
      </EntryFrame>
    );
  }

  return (
    <EntryFrame
      title='建立帳號'
      sub='一人一個帳號，進度和收藏才不會混在一起。'
      version
      background='REGISTER_BACKGROUND_IMAGE'
    >
      {settings && (
        <form className='ui-yb-b' onSubmit={submit} noValidate>
          <EntryField
            label='帳號'
            name='username'
            autoComplete='username'
            hint={NAME_HINT}
            error={errors.username}
          />
          <EntryField
            label='密碼'
            name='password'
            autoComplete='new-password'
            hint='至少 6 個字'
            error={errors.password}
            secret
          />
          <EntryField
            label='再輸入一次密碼'
            name='again'
            autoComplete='new-password'
            error={errors.again}
            secret
          />
          {settings.invite && (
            <EntryField
              label='邀請碼'
              name='invite'
              autoComplete='off'
              hint='跟站長拿'
              error={errors.invite}
            />
          )}
          {settings.siteKey && (
            <Turnstile
              key={round}
              siteKey={settings.siteKey}
              onToken={(token) => {
                robot.current = token;
              }}
            />
          )}
          {errors.note && (
            <Note kind='bad' title={errors.note.title}>
              {errors.note.text}
            </Note>
          )}
          <Btn kind='p' type='submit' wide busy={busy}>
            註冊
          </Btn>
          <p className='ui-yb-l'>
            已經有帳號？<Act href='/login'>登入</Act>
          </p>
        </form>
      )}
    </EntryFrame>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <Register />
    </Suspense>
  );
}
