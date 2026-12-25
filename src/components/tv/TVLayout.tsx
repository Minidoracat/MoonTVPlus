'use client';

import clsx from 'clsx';
import {
  Cat,
  CircleUserRound,
  Clover,
  Film,
  FolderOpen,
  House,
  Radio,
  Search,
  Tv,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import {
  type HTMLAttributes,
  type ReactNode,
  forwardRef,
  useImperativeHandle,
  useRef,
} from 'react';

import { Logo } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Act } from '@/components/ui';

import { useTVFocus } from './keys';

const MENU = [
  { label: '首頁', href: '/tv', icon: House },
  { label: '搜尋', href: '/tv/search', icon: Search },
  { label: '電影', href: '/tv/movie', icon: Film },
  { label: '劇集', href: '/tv/series', icon: Tv },
  { label: '動漫', href: '/tv/anime', icon: Cat },
  { label: '綜藝', href: '/tv/variety', icon: Clover },
  { label: '直播', href: '/tv/live', icon: Radio },
  { label: '私人影庫', href: '/tv/private', icon: FolderOpen },
  { label: '我的', href: '/tv/me', icon: CircleUserRound },
];

export function TVBrand() {
  const { siteName } = useSite();
  return (
    <span className='ui-tv-brand'>
      <Logo />
      {siteName}
    </span>
  );
}

/** 電視版每一頁的外框：固定深色、整個畫面、上面一排選單，並先停好焦點 */
const TVLayout = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement> & {
    children: ReactNode;
    /** 不要選單和邊距：詳情、登入、播放 */
    bare?: boolean;
    /** 第一段內容出來了，焦點才從選單移到內容 */
    ready?: boolean;
  }
>(({ children, bare, ready = true, className, ...rest }, ref) => {
  const pathname = usePathname();
  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => root.current as HTMLDivElement);
  useTVFocus(root, ready);

  return (
    <div
      onContextMenu={(event) => event.preventDefault()}
      {...rest}
      ref={root}
      className={clsx('ui ui-tv-app', className)}
    >
      {bare ? (
        children
      ) : (
        <>
          <header className='ui-tv-nav'>
            <TVBrand />
            <nav aria-label='電視選單' data-tv-menu data-tv-row>
              {MENU.map(({ label, href, icon: Icon }) => {
                const on = pathname === href;
                return (
                  <Act
                    key={href}
                    href={href}
                    aria-current={on ? 'page' : undefined}
                    className={clsx('ui-tv-m', on && 'ui-on')}
                  >
                    <Icon className='ui-ic' aria-hidden />
                    {label}
                  </Act>
                );
              })}
            </nav>
          </header>
          <main className='ui-tv-b'>{children}</main>
        </>
      )}
    </div>
  );
});

export default TVLayout;
