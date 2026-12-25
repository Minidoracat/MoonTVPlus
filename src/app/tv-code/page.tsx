'use client';

import { ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

import { Btn, Note } from '@/components/ui';

import { type Problem, NO_NET } from '../login/entry';
import { BackBtn, EntryField, EntryFrame } from '../login/frame';

/** 手機掃不到電視的 QR 碼時，改輸入六位數字；找到後走一樣的確認頁 */
export default function TVCodePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    if (code.length < 6) {
      setError('號碼是六位數字，還沒打完。');
      return;
    }
    setError('');
    setBusy(true);
    const response = await fetch('/api/tv-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response?.ok && data) {
      router.push(`/qr-login?token=${encodeURIComponent(data.token)}`);
      return;
    }
    setBusy(false);
    if (response?.status === 404 && data) {
      setError(
        `號碼不對，或電視已經換了新的。看著電視再打一次，還可以試 ${data.left} 次。`
      );
    } else if (response?.status === 429) {
      const minutes = Math.ceil(
        Number(response.headers.get('Retry-After')) / 60
      );
      setProblem({
        title: '試太多次了',
        text: `${minutes} 分鐘後再試，或直接用手機相機掃電視上的 QR 碼。`,
      });
    } else {
      setProblem(
        response ? { title: '網站出了問題', text: '等一下再按一次。' } : NO_NET
      );
    }
  };

  return (
    <EntryFrame
      title='輸入電視上的號碼'
      sub='電視的登入畫面右下角有六位數字，每兩分鐘會換一組。'
    >
      <form className='ui-yb-b' onSubmit={submit} noValidate>
        <EntryField
          label='六位數字'
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
            setError('');
          }}
          inputMode='numeric'
          autoComplete='off'
          autoFocus
          error={error}
        />
        {problem && (
          <Note kind='bad' title={problem.title}>
            {problem.text}
          </Note>
        )}
        <Btn kind='p' type='submit' icon={ArrowRight} wide busy={busy}>
          下一步
        </Btn>
        <BackBtn fallback='/account/tv?tab=web' />
      </form>
      <p className='ui-dim'>下一步會先問你要不要讓電視登入，還不會直接登入。</p>
    </EntryFrame>
  );
}
