'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';

import { Act, Btn, Kv, Note } from '@/components/ui';

import {
  type Problem,
  NAME_HINT,
  nameError,
  NO_NET,
  registerError,
} from '../login/entry';
import { EntryField, EntryFrame } from '../login/frame';

/** 登入頁看得懂這個原因，會說「確認身分的時間過了」 */
const EXPIRED = `/login?error=${encodeURIComponent('OIDC会话已过期')}`;

interface Identity {
  email?: string;
  name?: string;
  trust_level?: number;
}

export default function OidcRegisterPage() {
  const router = useRouter();
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [offline, setOffline] = useState(false);
  const [errors, setErrors] = useState<{ username?: string; note?: Problem }>(
    {}
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/oidc/session-info').then(
      async (response) => {
        const data = response.ok
          ? await response.json().catch(() => null)
          : null;
        if (data) setIdentity(data);
        else router.replace(EXPIRED);
      },
      () => setOffline(true)
    );
  }, [router]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const username = String(new FormData(event.currentTarget).get('username'));
    const wrong = nameError(username);
    setErrors({ username: wrong });
    if (wrong) return;
    setBusy(true);
    const response = await fetch('/api/auth/oidc/complete-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    }).catch(() => null);
    if (response?.ok) {
      // 登入狀態在 cookie 裡，整頁重開才會全部重讀
      window.location.replace('/');
      return;
    }
    const { error = '' } = (await response?.json().catch(() => null)) ?? {};
    if (error.includes('OIDC会话')) {
      router.replace(EXPIRED);
      return;
    }
    setBusy(false);
    setErrors(response ? registerError(response.status, error) : { note: NO_NET });
  };

  return (
    <EntryFrame
      title='幫自己取個帳號名稱'
      sub='你的身分已經確認好了，只差這一步。'
      version
    >
      {offline && (
        <Note
          kind='bad'
          title={NO_NET.title}
          acts={
            <Btn sm icon={RefreshCw} onClick={() => window.location.reload()}>
              再試一次
            </Btn>
          }
        >
          檢查一下網路，再試一次。
        </Note>
      )}
      {!identity && !offline && (
        <p className='ui-dim' role='status'>
          正在讀取你的身分…
        </p>
      )}
      {identity && (
        <>
          <Kv
            rows={[
              ['Email', identity.email],
              ['名稱', identity.name],
              ['信任等級', identity.trust_level],
            ]}
          />
          <form className='ui-yb-b' onSubmit={submit} noValidate>
            <EntryField
              label='帳號'
              name='username'
              autoComplete='username'
              hint={NAME_HINT}
              error={errors.username}
            />
            {errors.note && (
              <Note kind='bad' title={errors.note.title}>
                {errors.note.text}
              </Note>
            )}
            <Btn kind='p' type='submit' wide busy={busy}>
              完成註冊
            </Btn>
          </form>
          <p className='ui-yb-l'>
            不註冊了，<Act href='/login'>回登入</Act>
          </p>
        </>
      )}
    </EntryFrame>
  );
}
