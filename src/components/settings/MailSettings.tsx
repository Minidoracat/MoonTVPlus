import { Check, Mail, RefreshCw, Send, Users } from 'lucide-react';
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import {
  Badge,
  Btn,
  Field,
  Li,
  List,
  Note,
  Sheet,
  Sw,
  toast,
} from '@/components/ui';

import { LoadingRows } from './parts';
import {
  type PushStatus,
  disablePush,
  enablePush,
  PUSH_API,
  pushSupported,
} from './push';

const EMAIL_API = '/api/user/email-settings';
const TELEGRAM_API = '/api/telegram/bind';

const useLoad = <T,>(url: string) => {
  const [state, setState] = useState<{ data?: T; failed?: boolean }>({});
  /** quiet：畫面留著，讀到新的才換 */
  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setState({});
      try {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const data: T = await response.json();
        setState({ data });
        return data;
      } catch {
        if (!quiet) setState({ failed: true });
        return undefined;
      }
    },
    [url]
  );
  useEffect(() => {
    void load();
  }, [load]);
  return { ...state, load };
};

/** 讀不到的時候：三段各自說、各自重讀 */
const failNote = (what: string, retry: () => void) => (
  <Note
    kind='bad'
    title={`讀不到${what}`}
    acts={
      <Btn sm icon={RefreshCw} onClick={retry}>
        重新整理
      </Btn>
    }
  >
    網路可能斷了，等一下再試。
  </Note>
);

interface EmailState {
  email: string;
  emailNotifications: boolean;
}

function EmailForm({ saved: initial }: { saved: EmailState }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dirty =
    draft.email !== saved.email ||
    draft.emailNotifications !== saved.emailNotifications;

  const change = (part: Partial<EmailState>) => {
    setDraft({ ...draft, ...part });
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next = { ...draft, email: draft.email.trim() };
    let problem = '';
    if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) {
      problem = '信箱寫得不完整，要像 name@example.com 這樣。';
    } else if (!next.email && saved.email) {
      // 後端收到空的信箱不會清掉，卻會回報成功
      problem = '信箱不能清空。不想收信，把下面的開關關掉就好。';
    } else if (!next.email && next.emailNotifications) {
      problem = '要先填信箱，才寄得出去。';
    }
    if (problem) {
      setError(problem);
      input.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(EMAIL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!response.ok) throw new Error(String(response.status));
      setSaved(next);
      setDraft(next);
      toast('已經儲存');
    } catch {
      toast('沒有存成功，請再按一次「儲存」', { bad: true });
    }
    setBusy(false);
  };

  return (
    <form className='ui-stack' noValidate onSubmit={save}>
      <div className='ui-sa-form'>
        <Field
          ref={input}
          type='email'
          label='Email 信箱'
          icon={Mail}
          autoComplete='email'
          placeholder='name@example.com'
          value={draft.email}
          aria-invalid={Boolean(error)}
          hint={
            error ? (
              <span className='ui-bad-t' role='alert'>
                {error}
              </span>
            ) : (
              '站長要先在後台設好寄信，信才寄得出來。'
            )
          }
          onChange={(event) => change({ email: event.target.value })}
        />
      </div>
      <List>
        <Sw
          name='收藏的片更新時寄信給我'
          sub='關掉後只在網站裡通知'
          checked={draft.emailNotifications}
          onChange={(emailNotifications) => change({ emailNotifications })}
        />
      </List>
      <div className='ui-row'>
        <Btn kind='p' type='submit' icon={Check} busy={busy}>
          儲存
        </Btn>
        <span role='status' className='ui-dim'>
          {dirty ? '改了還沒儲存' : ''}
        </span>
      </div>
    </form>
  );
}

function EmailPart() {
  const { data, failed, load } = useLoad<EmailState>(EMAIL_API);
  if (failed) return failNote('你的信箱', () => void load());
  if (!data) return <LoadingRows count={2} />;
  return <EmailForm saved={data} />;
}

function PushPart() {
  const { data, failed, load } = useLoad<PushStatus>(PUSH_API);
  const [busy, setBusy] = useState(false);
  if (failed) return failNote('這台的通知狀態', () => void load());
  if (!data) return <LoadingRows count={1} />;

  const on = data.pushNotifications;
  let problem = '';
  if (!pushSupported()) {
    problem = '這個瀏覽器不支援，換 Chrome、Edge 或 Safari 試試。';
  } else if (Notification.permission === 'denied') {
    problem = '瀏覽器擋住了。到瀏覽器的網站設定允許通知，再按重新整理。';
  } else if (!data.hasDeviceToken) {
    problem = '這次登入沒有記下這台裝置。登出再登入一次，就可以打開。';
  }

  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      if (next) await enablePush(data.publicKey as string);
      else await disablePush();
      toast(next ? '這台會跳出通知了' : '這台不會再跳出通知');
    } catch (error) {
      const reason = /[一-鿿]/.test((error as Error).message)
        ? `。${(error as Error).message}`
        : '，請再試一次';
      toast(`${next ? '沒有打開' : '沒有關掉'}${reason}`, { bad: true });
    }
    await load(true);
    setBusy(false);
  };

  return (
    <>
      {problem && (
        <Note
          kind='warn'
          title='這台現在收不到通知'
          acts={
            <Btn sm icon={RefreshCw} onClick={() => void load()}>
              重新整理
            </Btn>
          }
        >
          {problem}
        </Note>
      )}
      {/* 被擋住但之前開過的，還是要關得掉 */}
      {(!problem || on) && (
        <List>
          <Sw
            name='有新通知時跳出來'
            sub={
              data.configured
                ? '只影響這台。打開時瀏覽器會問要不要允許，請選允許'
                : '網站還在準備，等一下再試'
            }
            checked={on}
            disabled={busy || (!on && !data.configured)}
            onChange={toggle}
          />
        </List>
      )}
      <small>
        iPhone 要先把網站加到主畫面才能用：在 Safari
        按「分享」，選「加入主畫面」。
      </small>
    </>
  );
}

interface TelegramState {
  enabled: boolean;
  binding: { telegramUsername?: string | null } | null;
}
interface BindCode {
  code: string;
  expiresAt: number;
  deepLink?: string;
}

function TelegramPart() {
  const { data, failed, load } = useLoad<TelegramState>(TELEGRAM_API);
  const [code, setCode] = useState<BindCode>();
  const [open, setOpen] = useState(false);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);

  // 在 Telegram 傳完碼之後，這裡自己會知道綁好了
  useEffect(() => {
    if (!open || !code) return undefined;
    const timer = window.setInterval(async () => {
      setExpired(Date.now() > code.expiresAt);
      const state = await load(true);
      if (!state?.binding) return;
      setOpen(false);
      toast('Telegram 綁好了');
    }, 4000);
    return () => window.clearInterval(timer);
  }, [open, code, load]);

  const create = async () => {
    setBusy(true);
    try {
      const response = await fetch(TELEGRAM_API, { method: 'POST' });
      if (!response.ok) throw new Error(String(response.status));
      setCode(await response.json());
      setExpired(false);
      setOpen(true);
      if (open) toast('換了一組新的碼');
    } catch {
      toast('沒有拿到綁定碼，請再按一次', { bad: true });
    }
    setBusy(false);
  };

  if (failed) return failNote(' Telegram 的狀態', () => void load());
  if (!data) return <LoadingRows count={1} />;

  let row = {
    name: '還沒綁定',
    sub: '綁定後可以在 Telegram 收通知，也能用它登入',
    right: (
      <Btn sm busy={busy && !open} onClick={create}>
        產生綁定碼
      </Btn>
    ) as ReactNode,
  };
  if (data.binding) {
    const user = data.binding.telegramUsername;
    row = {
      name: user ? `已經綁定 @${user}` : '已經綁定',
      sub: '通知會傳到這個 Telegram，也能用它登入',
      right: <Badge kind='ok'>已綁定</Badge>,
    };
  } else if (!data.enabled) {
    row = {
      name: '這個網站沒有開 Telegram',
      sub: '想用的話，請站長到後台打開',
      right: undefined,
    };
  }

  return (
    <>
      <List>
        <Li plain icon={Send} {...row} />
      </List>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title='綁定 Telegram'
        foot={
          <>
            <Btn busy={busy} onClick={create}>
              重新產生
            </Btn>
            {code?.deepLink && !expired && (
              <Btn kind='p' icon={Send} href={code.deepLink} newTab>
                打開 Telegram
              </Btn>
            )}
          </>
        }
      >
        <p>打開 Telegram，把這組碼傳給機器人：</p>
        <span className='ui-sa-code ui-num'>{code?.code}</span>
        <p className='ui-dim' role='status'>
          {expired ? (
            '這組碼過期了，按「重新產生」換一組。'
          ) : (
            <>
              要傳的文字是 <b className='ui-num'>/bind {code?.code}</b>。
              {code?.deepLink && '按下面的按鈕會自動帶過去。'}這組碼{' '}
              <span className='ui-num'>10</span> 分鐘內有效，綁好會自動關掉。
            </>
          )}
        </p>
      </Sheet>
    </>
  );
}

export default function MailSettings() {
  if (!getAuthInfoFromBrowserCookie()?.username) {
    return <Note title='這個網站沒有分帳號'>所以沒辦法寄信或傳通知給你。</Note>;
  }
  return (
    <>
      <section className='ui-stack'>
        <p className='ui-sa-tip'>
          <Users className='ui-ic' aria-hidden />
          <span>Email 和 Telegram 跟著帳號，每台裝置都一樣。</span>
        </p>
        <EmailPart />
      </section>
      <section className='ui-stack'>
        <h3>這台裝置的通知</h3>
        <PushPart />
      </section>
      <section className='ui-stack'>
        <h3>Telegram</h3>
        <TelegramPart />
      </section>
    </>
  );
}
