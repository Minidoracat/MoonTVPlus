'use client';

import clsx from 'clsx';
import {
  ArrowLeft,
  ChevronDown,
  CircleUserRound,
  Languages,
  LayoutGrid,
  Menu,
  Moon,
  PanelLeftClose,
  Search,
  Sun,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { setSidebarCollapsed } from '@/lib/appearance';
import { goBack, useLayer } from '@/lib/layers';
import { useUnread } from '@/lib/notifications.client';
import { SPECIAL_SOURCE_PATH } from '@/lib/special-source.client';
import { useOverlayFocus } from '@/hooks/useOverlayFocus';

import { type NavItem, activeKey, BOTTOM, useNav } from './shell/nav';
import { useSite } from './SiteProvider';
import {
  isTraditionalChineseEnabled,
  setTraditionalChineseEnabled,
} from './TraditionalChineseProvider';

/** 站名旁邊的標誌：月亮和播放鍵 */
export function Logo() {
  return (
    <svg
      className='ui-logo'
      viewBox='0 0 24 24'
      fill='currentColor'
      aria-hidden
    >
      <path d='M20.4 14.6A9 9 0 1 1 9.4 3.6a7.2 7.2 0 0 0 11 11z' />
      <path d='M15.2 4.4v5.2l4.4-2.6z' />
    </svg>
  );
}

function Brand() {
  const { siteName } = useSite();
  return (
    <Link className='ui-brand' href='/' prefetch={false}>
      <Logo />
      <span>{siteName}</span>
    </Link>
  );
}

/** 選單比畫面長時（後台有二十幾項），把現在在的那一項捲出來 */
export const showRow = (row: HTMLElement | null) =>
  row?.scrollIntoView({ block: 'nearest' });

function Row({ item, on }: { item: NavItem; on: boolean }) {
  return (
    <Link
      ref={on ? showRow : undefined}
      href={item.href}
      prefetch={false}
      className={on ? 'ui-on' : undefined}
      aria-current={on ? 'page' : undefined}
    >
      <item.icon className='ui-ic' aria-hidden />
      <span>{item.label}</span>
    </Link>
  );
}

/** 電腦左側選單 */
function SideMenu({
  active,
  onCollapse,
}: {
  active: string;
  onCollapse: () => void;
}) {
  const nav = useNav();
  const tools = [...nav.find, ...nav.browse, ...nav.other];
  const rows = (items: NavItem[]) =>
    items.map((item) => (
      <Row key={item.key} item={item} on={item.key === active} />
    ));
  return (
    <>
      <div className='ui-sg'>{rows([nav.home])}</div>
      <div className='ui-sg'>
        <h3>看片</h3>
        {rows(nav.watch)}
      </div>
      {nav.read.length > 0 && (
        <div className='ui-sg'>
          <h3>讀和聽</h3>
          {rows(nav.read)}
        </div>
      )}
      <div className='ui-sg'>
        <h3>我的</h3>
        {rows(nav.mine)}
      </div>
      <details
        className='ui-sg'
        open={tools.some((item) => item.key === active)}
      >
        <summary>
          <LayoutGrid className='ui-ic' aria-hidden />
          <span>更多功能</span>
          <ChevronDown className='ui-ic' aria-hidden />
        </summary>
        {rows(tools)}
      </details>
      <div className='ui-sg ui-end'>
        {rows([nav.settings, ...(nav.admin ? [nav.admin] : [])])}
        <button type='button' onClick={onCollapse}>
          <PanelLeftClose className='ui-ic' aria-hidden />
          <span>收起選單</span>
        </button>
      </div>
    </>
  );
}

function AccountIcon() {
  const unread = useUnread();
  return (
    <span className={unread ? 'ui-un' : undefined}>
      <CircleUserRound className='ui-ic' aria-hidden />
      {unread > 0 && <span className='ui-vh'>有新通知</span>}
    </span>
  );
}

/** 電腦右上角：語言、深淺色、帳號。手機的在「設定」和頂欄左邊 */
function TopButtons() {
  const { resolvedTheme, setTheme } = useTheme();
  const [traditional, setTraditional] = useState(true);
  useEffect(() => setTraditional(isTraditionalChineseEnabled()), []);
  return (
    <div className='ui-top-r'>
      <button
        type='button'
        className='ui-btn'
        aria-label='換成另一種中文'
        onClick={() => setTraditionalChineseEnabled(!traditional)}
      >
        <Languages className='ui-ic' aria-hidden />
        <span translate='no'>{traditional ? '繁體中文' : '简体中文'}</span>
      </button>
      <button
        type='button'
        className='ui-btn'
        aria-label='切換深色和淺色'
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      >
        <Sun className='ui-ic ui-when-l' aria-hidden />
        <Moon className='ui-ic ui-when-d' aria-hidden />
        <span className='ui-when-l'>淺色</span>
        <span className='ui-when-d'>深色</span>
      </button>
      <Link className='ui-btn' href='/account' prefetch={false}>
        <AccountIcon />
        <span>帳號</span>
      </Link>
    </div>
  );
}

/**
 * 一區的標題列：電腦的大標題、分頁、右邊的按鈕。
 * 手機的標題在頂欄，這裡只剩分頁。
 */
export function Zone({
  title,
  tabs,
  right,
}: {
  title: ReactNode;
  tabs?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className={clsx('ui-zone', !tabs && !right && 'ui-bare')}>
      <h1>{title}</h1>
      {tabs}
      {right && <div className='ui-zr'>{right}</div>}
    </div>
  );
}

interface PageLayoutProps {
  children: ReactNode;
  /** 手機頂欄的字；不給就放網站名稱 */
  title?: string;
  /** 標題下面的小字，例：第 8 集 */
  sub?: ReactNode;
  /** 給了才有「返回」：站內有上一頁就退一頁，沒有就去這裡 */
  back?: string;
  /** 標題列；不給就照 title 畫一個，不要就給 null */
  zone?: ReactNode;
  /** none 全螢幕播放和閱讀：沒有底部五格和左側選單；off 只拿掉底部五格（後台） */
  nav?: 'none' | 'off';
  /** 播放、直播頁：手機留著底部五格、電腦先收起左側選單 */
  wide?: boolean;
  /** 搜尋去哪一頁；頁面裡已經有搜尋框就給 null */
  find?: string | null;
  /** 手機右上角那顆的字（後台是「找設定」） */
  findLabel?: string;
  placeholder?: string;
  /** 換掉左側選單的內容，網站名稱照舊（後台） */
  side?: ReactNode;
  /** 選單亮哪一項；不給就照網址 */
  active?: string;
  /** 網頁全螢幕：外框全部藏起來，但不能把內容拆掉重畫（播放器會斷） */
  hideNavigation?: boolean;
  className?: string;
}

const PageLayout = ({
  children,
  title,
  sub,
  back,
  zone,
  nav,
  wide,
  find,
  findLabel = '搜尋',
  placeholder = '找影片、漫畫、電子書、音樂',
  side,
  active,
  hideNavigation,
  className,
}: PageLayoutProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const type = useSearchParams().get('type');
  const key = active ?? activeKey(pathname, type);
  const noSide = nav === 'none' || wide;
  const seek =
    find === undefined
      ? pathname.startsWith(SPECIAL_SOURCE_PATH)
        ? SPECIAL_SOURCE_PATH
        : '/search'
      : find;

  // 左側選單收起來的頁，按「選單」才滑出來
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const closeMenu = () => setMenuOpen(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  /** 按下去的那顆會跟著藏起來，焦點交給換出來的那一邊，用鍵盤才接得下去 */
  const collapse = (collapsed: boolean) => {
    setSidebarCollapsed(collapsed);
    const box = menu.current;
    const row =
      box?.querySelector<HTMLElement>('[aria-current]') ??
      box?.querySelector('a') ??
      null;
    (collapsed ? menuButton.current : row)?.focus({ preventScroll: true });
    // 視窗矮的時候，選單剛出來還停在最上面
    if (!collapsed) showRow(row);
  };
  useLayer(menuOpen, closeMenu);
  useOverlayFocus(menuOpen, menu);

  useEffect(() => {
    router.prefetch('/search');
    router.prefetch('/play');
  }, [router]);

  // 站長設了首頁背景圖：每次隨機一張，蓋一層底色讓字看得清楚
  const [background, setBackground] = useState<string>();
  const plain = hideNavigation || pathname === '/play' || nav === 'none';
  useEffect(() => {
    const urls = String(window.RUNTIME_CONFIG?.HOME_BACKGROUND_IMAGE ?? '')
      .split('\n')
      .map((url) => url.trim())
      .filter(Boolean);
    const url = urls[Math.floor(Math.random() * urls.length)];
    const veil = 'color-mix(in srgb, var(--bg) 78%, transparent)';
    setBackground(
      url && !plain
        ? `linear-gradient(${veil}, ${veil}), url(${JSON.stringify(
            url
          )}) center / cover no-repeat`
        : undefined
    );
  }, [plain]);

  const backLink = (classes: string, to = back) =>
    to && (
      <Link
        className={classes}
        href={to}
        prefetch={false}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey) return;
          event.preventDefault();
          goBack(router, to);
        }}
      >
        <ArrowLeft className='ui-ic' aria-hidden />
        <span>返回</span>
      </Link>
    );

  let bottom = key;
  if (!BOTTOM.some((entry) => entry.key === key)) {
    // 帳號從左上角進來，底部不亮任何一格；還不知道是哪一類的也先不亮
    bottom = !key || key === 'account' ? '' : 'more';
  }
  // 手機從「更多」進去的頁，左上角也要有返回；電腦有左側選單，不用
  const phoneBack =
    back ?? (bottom === 'more' && key !== 'more' ? '/more' : undefined);

  return (
    <div
      className={clsx(
        'ui ui-app',
        nav && 'ui-no-nav',
        noSide && 'ui-no-side',
        menuOpen && 'ui-open',
        hideNavigation && 'ui-full',
        className
      )}
      style={background ? { background } : undefined}
    >
      {menuOpen && <div className='ui-scrim' onClick={closeMenu} />}
      <aside
        ref={menu}
        className='ui-side'
        aria-label='主選單'
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a')) closeMenu();
        }}
      >
        <Brand />
        {side ?? (
          <SideMenu
            active={key}
            onCollapse={() => (noSide ? closeMenu() : collapse(true))}
          />
        )}
      </aside>
      <div className='ui-main'>
        <header className='ui-hd'>
          {backLink('ui-hb', phoneBack) || (
            <Link className='ui-hb' href='/account' prefetch={false}>
              <AccountIcon />
              <span>帳號</span>
            </Link>
          )}
          {title ? (
            <div className='ui-ht'>
              <b>{title}</b>
              {sub && <small>{sub}</small>}
            </div>
          ) : (
            <Brand />
          )}
          {seek ? (
            <Link className='ui-hb ui-r' href={seek} prefetch={false}>
              <Search className='ui-ic' aria-hidden />
              <span>{findLabel}</span>
            </Link>
          ) : (
            <span />
          )}
        </header>
        <header className='ui-top'>
          <span className='ui-top-m'>
            <button
              ref={menuButton}
              type='button'
              className='ui-btn ui-q'
              onClick={() => (noSide ? setMenuOpen(true) : collapse(false))}
            >
              <Menu className='ui-ic' aria-hidden />
              <span>選單</span>
            </button>
            <Brand />
          </span>
          {backLink('ui-btn ui-q')}
          {seek && (
            <Link className='ui-find' href={seek} prefetch={false}>
              <Search className='ui-ic' aria-hidden />
              <span>{placeholder}</span>
            </Link>
          )}
          <TopButtons />
        </header>
        {zone === undefined ? title && <Zone title={title} /> : zone}
        <main className='ui-page'>{children}</main>
      </div>
      {!nav && (
        <nav className='ui-nav' aria-label='主要分頁'>
          {BOTTOM.map((entry) => {
            const on = entry.key === bottom;
            return (
              <Link
                key={entry.key}
                href={entry.href}
                prefetch={false}
                className={on ? 'ui-on' : undefined}
                aria-current={on ? 'page' : undefined}
              >
                <span className='ui-ni'>
                  <entry.icon className='ui-ic' aria-hidden />
                </span>
                <span>{entry.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
};

export default PageLayout;
