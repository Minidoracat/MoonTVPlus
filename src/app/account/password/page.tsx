'use client';

import { KeyRound, Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { AccountFrame, useMe } from '@/components/account/AccountFrame';
import { logout } from '@/components/account/logout';
import { Btn, Empty, Field, Note } from '@/components/ui';

const DIFFERENT = {
  title: '兩次輸入的密碼不一樣',
  text: '請把新密碼再輸入一次。',
};

export default function PasswordPage() {
  const { name, role } = useMe();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [problem, setProblem] = useState<typeof DIFFERENT>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== again) {
      setProblem(DIFFERENT);
      return;
    }
    setProblem(undefined);
    setBusy(true);
    try {
      const response = await fetch('/api/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: password }),
      });
      if (response.ok) {
        await logout();
        return;
      }
      const { error } = await response.json().catch(() => ({ error: '' }));
      setProblem({ title: '密碼沒有改', text: error || '請再試一次。' });
    } catch {
      setProblem({
        title: '密碼沒有改，連不上伺服器',
        text: '看看網路是不是斷了，再試一次。',
      });
    }
    setBusy(false);
  };

  return (
    <AccountFrame page='password' back='/account/profile'>
      {role === 'owner' ? (
        <Empty icon={KeyRound} title='站長的密碼不在這裡改'>
          站長的密碼寫在伺服器的設定檔，要到那裡改。
        </Empty>
      ) : (
        <form className='ui-sa-form' onSubmit={submit}>
          <Note title='改好後要重新登入'>
            這台和其他裝置都會登出，再用新密碼登入。
          </Note>
          {problem && (
            <Note kind='bad' title={problem.title}>
              {problem.text}
            </Note>
          )}
          {/* 密碼管理工具要靠它知道是哪個帳號 */}
          <input
            type='text'
            name='username'
            autoComplete='username'
            value={name}
            readOnly
            hidden
          />
          <Field
            label='新密碼'
            icon={Lock}
            type='password'
            autoComplete='new-password'
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Field
            label='再輸入一次'
            icon={Lock}
            type='password'
            autoComplete='new-password'
            required
            aria-invalid={problem === DIFFERENT}
            value={again}
            onChange={(event) => setAgain(event.target.value)}
          />
          <Btn kind='p' type='submit' busy={busy}>
            改密碼並重新登入
          </Btn>
        </form>
      )}
    </AccountFrame>
  );
}
