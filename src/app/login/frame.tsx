'use client';

import { ArrowLeft, Eye, EyeOff, Languages, Moon, Sun } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  type InputHTMLAttributes,
  type ReactNode,
  useEffect,
  useState,
} from 'react';

import '@/styles/ui/sys.css';

import { goBack } from '@/lib/layers';
import { CURRENT_VERSION } from '@/lib/version';

import { Logo } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import {
  isTraditionalChineseEnabled,
  setTraditionalChineseEnabled,
} from '@/components/TraditionalChineseProvider';
import { Btn, Field } from '@/components/ui';

/** 登入、註冊、掃碼、離線、出錯共用的外框；沒有登入也看得到，所以沒有選單 */
export function EntryFrame({
  title,
  sub,
  version,
  background,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  /** 下面寫站台版本 */
  version?: boolean;
  /** 站長在後台設的背景圖，一行一張、每次隨機挑 */
  background?: 'LOGIN_BACKGROUND_IMAGE' | 'REGISTER_BACKGROUND_IMAGE';
  children?: ReactNode;
}) {
  const { siteName } = useSite();
  const { resolvedTheme, setTheme } = useTheme();
  const [traditional, setTraditional] = useState(true);
  const [image, setImage] = useState('');

  useEffect(() => {
    setTraditional(isTraditionalChineseEnabled());
    const images = String(
      (background && window.RUNTIME_CONFIG?.[background]) || ''
    )
      .split('\n')
      .map((url) => url.trim())
      .filter(Boolean);
    if (images.length) {
      setImage(images[Math.floor(Math.random() * images.length)]);
    }
  }, [background]);

  const veil = 'color-mix(in srgb, var(--bg) 88%, transparent)';
  return (
    <div
      className='ui ui-yb'
      style={
        image
          ? {
              background: `linear-gradient(${veil}, ${veil}), url(${JSON.stringify(
                image
              )}) center / cover no-repeat`,
            }
          : undefined
      }
    >
      <header className='ui-yb-h'>
        <button
          type='button'
          className='ui-btn ui-q'
          aria-label='換成另一種中文'
          onClick={() => setTraditionalChineseEnabled(!traditional)}
        >
          <Languages className='ui-ic' aria-hidden />
          <span translate='no'>{traditional ? '繁體中文' : '简体中文'}</span>
        </button>
        <button
          type='button'
          className='ui-btn ui-q'
          aria-label='切換深色和淺色'
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        >
          <Sun className='ui-ic ui-when-l' aria-hidden />
          <Moon className='ui-ic ui-when-d' aria-hidden />
          <span className='ui-when-l'>淺色</span>
          <span className='ui-when-d'>深色</span>
        </button>
      </header>
      <main className='ui-yb-m'>
        <div className='ui-yb-i'>
          <p className='ui-yb-br'>
            <Logo />
            <span>{siteName}</span>
          </p>
          <h1>{title}</h1>
          {sub && <p className='ui-dim'>{sub}</p>}
        </div>
        <div className='ui-yb-b'>{children}</div>
      </main>
      <footer className='ui-yb-f'>
        {version && `版本 ${CURRENT_VERSION}`}
      </footer>
    </div>
  );
}

/** 一個欄位；error 有字就變紅，secret 是可以按「顯示」的密碼 */
export function EntryField({
  hint,
  error,
  secret,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: string;
  hint?: string;
  error?: string;
  secret?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className={error ? 'ui-yb-bad' : undefined}>
      <Field
        {...rest}
        type={secret && !shown ? 'password' : 'text'}
        autoCapitalize='none'
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        hint={error ? <span role='alert'>{error}</span> : hint}
        right={
          secret && (
            <button
              type='button'
              className='ui-yb-eye'
              aria-label={shown ? '隱藏密碼' : '顯示密碼'}
              onClick={() => setShown(!shown)}
            >
              <Icon className='ui-ic' aria-hidden />
              <span>{shown ? '隱藏' : '顯示'}</span>
            </button>
          )
        }
      />
    </div>
  );
}

/** 站內換過頁的記號，由 lib/layers.ts 寫入，整頁重開就會清掉 */
const INNER = 'uiInner';

/** 回上一頁；直接打開這一頁、站內沒有上一頁時不出現 */
export function BackBtn({ fallback = '/' }: { fallback?: string }) {
  const router = useRouter();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    // 站內連結通到不存在的網址時，瀏覽器是整頁重開，要另外看從哪一頁來的
    const linked =
      window.history.length > 1 &&
      document.referrer.startsWith(`${window.location.origin}/`);
    setShown(Boolean(sessionStorage.getItem(INNER)) || linked);
  }, []);
  if (!shown) return null;
  return (
    <Btn
      icon={ArrowLeft}
      onClick={() =>
        sessionStorage.getItem(INNER)
          ? goBack(router, fallback)
          : window.history.back()
      }
    >
      回上一頁
    </Btn>
  );
}
