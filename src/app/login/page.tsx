'use client';

import { Send, UserRound } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import {
  type FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { Act, Btn, Note } from '@/components/ui';

import {
  type Problem,
  loginError,
  NO_NET,
  oidcError,
  safePath,
} from './entry';
import { EntryField, EntryFrame } from './frame';
import { Turnstile } from './turnstile';

const REMEMBERED = 'rememberedCredentials';
/** Telegram 那邊按「確認登入」的時限 */
const TELEGRAM_WAIT = 5 * 60 * 1000;

interface Settings {
  /** 只用密碼的站台不問帳號 */
  askName: boolean;
  siteKey: string;
  register: boolean;
  telegram: boolean;
  oidc: boolean;
  oidcText: string;
  saved: { username?: string; password?: string } | null;
}

const readSaved = (): Settings['saved'] => {
  try {
    return JSON.parse(localStorage.getItem(REMEMBERED) || 'null');
  } catch {
    localStorage.removeItem(REMEMBERED);
    return null;
  }
};

function Login() {
  const params = useSearchParams();
  const redirect = params.get('redirect');
  const failure = params.get('error');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [errors, setErrors] = useState({ username: '', password: '' });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [telegram, setTelegram] = useState<{
    token: string;
    deepLink: string;
  } | null>(null);
  const [asking, setAsking] = useState(false);
  const robot = useRef('');
  const [round, setRound] = useState(0);

  const enter = useCallback(
    // 觀影室「換到電腦繼續」的憑證在 # 後面，轉來登入時還在網址上，要一起帶回去
    () =>
      window.location.replace(safePath(redirect) + window.location.hash),
    [redirect]
  );

  useEffect(() => {
    const site = window.RUNTIME_CONFIG ?? {};
    const askName = Boolean(
      site.STORAGE_TYPE && site.STORAGE_TYPE !== 'localstorage'
    );
    const oidcText = site.OIDC_BUTTON_TEXT || '';
    setSettings({
      askName,
      siteKey: site.LOGIN_REQUIRE_TURNSTILE ? site.TURNSTILE_SITE_KEY : '',
      register: askName && Boolean(site.ENABLE_REGISTRATION),
      telegram: askName && Boolean(site.ENABLE_TELEGRAM_LOGIN),
      oidc: askName && Boolean(site.ENABLE_OIDC_LOGIN),
      oidcText,
      saved: readSaved(),
    });
    if (failure) setProblem(oidcError(failure, oidcText));
  }, [failure]);

  useEffect(() => {
    if (!telegram) return undefined;
    const started = Date.now();
    let over = false;
    const stop = (title: string) => {
      setTelegram(null);
      setProblem({ title, text: '再按一次「用 Telegram 登入」，或用帳號密碼。' });
    };
    const timer = window.setInterval(async () => {
      if (Date.now() - started > TELEGRAM_WAIT) {
        stop('等太久了，Telegram 還沒有確認');
        return;
      }
      const { status } = await fetch(
        `/api/telegram/login/status?token=${encodeURIComponent(telegram.token)}`
      )
        .then((response) => response.json())
        .catch(() => ({}));
      if (over) return;
      if (status === 'confirmed') {
        window.clearInterval(timer);
        enter();
      } else if (status === 'denied') {
        stop('你在 Telegram 按了不要登入');
      } else if (status === 'expired') {
        stop('Telegram 的確認過期了');
      }
    }, 2000);
    return () => {
      over = true;
      window.clearInterval(timer);
    };
  }, [telegram, enter]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!settings) return;
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username') ?? '');
    const password = String(form.get('password'));
    const next = {
      username: settings.askName && !username ? '還沒填帳號。' : '',
      password: password ? '' : '還沒填密碼。',
    };
    setErrors(next);
    setProblem(null);
    if (next.username || next.password) return;
    if (settings.siteKey && !robot.current) {
      setProblem({
        title: '還沒做真人驗證',
        text: '完成密碼下面的驗證，再按登入。',
      });
      return;
    }

    const account = settings.askName ? { username, password } : { password };
    setBusy(true);
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        settings.siteKey
          ? { ...account, turnstileToken: robot.current }
          : account
      ),
    }).catch(() => null);
    if (response?.ok) {
      if (form.get('remember')) {
        localStorage.setItem(REMEMBERED, JSON.stringify(account));
      } else {
        localStorage.removeItem(REMEMBERED);
      }
      enter();
      return;
    }
    setBusy(false);
    robot.current = '';
    setRound((now) => now + 1);
    const { password: wrong = '', problem: blocked = null } = response
      ? loginError(
          response.status,
          response.headers.get('Retry-After'),
          settings.askName
        )
      : { problem: NO_NET };
    setErrors({ username: '', password: wrong });
    setProblem(blocked);
  };

  const askTelegram = async () => {
    setProblem(null);
    setAsking(true);
    const response = await fetch('/api/telegram/login/create', {
      method: 'POST',
    }).catch(() => null);
    const session = response?.ok
      ? await response.json().catch(() => null)
      : null;
    setAsking(false);
    if (!session?.token) {
      setProblem(
        response
          ? {
              title: 'Telegram 登入現在用不了',
              text: '改用帳號密碼，並請站長看一下 Telegram 設定。',
            }
          : NO_NET
      );
      return;
    }
    window.open(session.deepLink, '_blank', 'noopener,noreferrer');
    setTelegram(session);
  };

  return (
    <EntryFrame
      title='登入'
      sub={
        settings && !settings.askName
          ? '輸入站長給你的密碼就能進來。'
          : '用家裡的帳號登入，接著看上次的進度。'
      }
      version
      background='LOGIN_BACKGROUND_IMAGE'
    >
      {problem && (
        <Note kind='bad' title={problem.title}>
          {problem.text}
        </Note>
      )}
      {settings && (
        <>
          <form className='ui-yb-b' onSubmit={submit} noValidate>
            {settings.askName && (
              <EntryField
                label='帳號'
                name='username'
                autoComplete='username'
                defaultValue={settings.saved?.username}
                error={errors.username}
              />
            )}
            <EntryField
              label='密碼'
              name='password'
              autoComplete='current-password'
              defaultValue={settings.saved?.password}
              error={errors.password}
              secret
            />
            {settings.siteKey && (
              <Turnstile
                key={round}
                siteKey={settings.siteKey}
                onToken={(token) => {
                  robot.current = token;
                }}
              />
            )}
            <label className='ui-yb-ck'>
              <input
                className='ui-cb'
                type='checkbox'
                name='remember'
                defaultChecked={Boolean(settings.saved)}
              />
              <span>在這台裝置記住密碼</span>
            </label>
            <Btn kind='p' type='submit' wide busy={busy}>
              登入
            </Btn>
          </form>
          {(settings.telegram || settings.oidc) && (
            <>
              <p className='ui-yb-or'>或</p>
              <div className='ui-yb-a'>
                {telegram && (
                  <Note
                    title='到 Telegram 按「確認登入」'
                    acts={
                      <>
                        <Btn sm icon={Send} href={telegram.deepLink} newTab>
                          再打開 Telegram
                        </Btn>
                        <Btn sm onClick={() => setTelegram(null)}>
                          取消
                        </Btn>
                      </>
                    }
                  >
                    確認後這裡會自動進去，5 分鐘內有效。
                  </Note>
                )}
                {settings.telegram && !telegram && (
                  <Btn icon={Send} busy={asking} onClick={askTelegram}>
                    用 Telegram 登入
                  </Btn>
                )}
                {settings.oidc && (
                  <Btn
                    icon={UserRound}
                    onClick={() =>
                      window.location.assign('/api/auth/oidc/login')
                    }
                  >
                    {settings.oidcText || '用公司帳號登入'}
                  </Btn>
                )}
              </div>
            </>
          )}
          {settings.askName && (
            <p className='ui-yb-l'>
              {settings.register ? (
                <>
                  還沒有帳號？<Act href='/register'>註冊</Act>
                </>
              ) : (
                '沒有帳號？請站長幫你開一個。'
              )}
            </p>
          )}
        </>
      )}
    </EntryFrame>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
