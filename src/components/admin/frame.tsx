'use client';

import {
  type LucideIcon,
  ArrowLeft,
  BellPlus,
  BookImage,
  BookOpen,
  Bot,
  Cast,
  Clapperboard,
  Database,
  FileCode,
  FileText,
  FolderOpen,
  FolderTree,
  HardDrive,
  LayoutDashboard,
  Mail,
  MessageSquarePlus,
  Music,
  Palette,
  Search,
  ScreenShare,
  SearchX,
  Send,
  Server,
  Settings,
  ShieldBan,
  Tags,
  Tv,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import '@/styles/ui/admin.css';

import { getInterfaceConverter } from '@/lib/opencc-client';

import PageLayout, { showRow } from '@/components/PageLayout';
import { isTraditionalChineseEnabled } from '@/components/TraditionalChineseProvider';
import { Btn, Empty, Field, Li, List, SearchBox } from '@/components/ui';

import { findSettings } from './find-index';

interface AdminSection {
  /** 網址 /admin?s=… 用的代號 */
  key: string;
  icon: LucideIcon;
  label: string;
  ownerOnly?: boolean;
}

const section = (
  key: string,
  icon: LucideIcon,
  label: string,
  ownerOnly = false
): AdminSection => ({ key, icon, label, ownerOnly });

/** 後台的每一項。左側選單、手機的後台首頁、找設定都從這裡拿 */
export const ADMIN_GROUPS: { title: string; items: AdminSection[] }[] = [
  {
    title: '看片來源',
    items: [
      section('file', FileText, '設定檔', true),
      section('video', Video, '影片來源'),
      section('script', FileCode, '影片來源腳本'),
      section('tvbox', Server, 'TVBox 橋接'),
      section('live', Tv, '電視直播來源'),
    ],
  },
  {
    title: '網站',
    items: [
      section('site', Settings, '網站設定'),
      section('reg', UserPlus, '註冊'),
      section('theme', Palette, '外觀'),
      section('user', Users, '使用者'),
      section('cast', ScreenShare, '投到電視'),
    ],
  },
  {
    title: '內容',
    items: [
      section('music', Music, '音樂'),
      section('manga', BookImage, '漫畫'),
      section('books', BookOpen, '電子書'),
      section('weblive', Cast, '網路直播'),
    ],
  },
  {
    title: '私人影庫',
    items: [
      section('openlist', FolderOpen, 'OpenList'),
      section('emby', Clapperboard, 'Emby 媒體庫'),
      section('xiaoya', FolderTree, '小雅'),
      section('request', MessageSquarePlus, '求片'),
      section('anime', BellPlus, '追番訂閱'),
      section('pan', HardDrive, '網盤'),
    ],
  },
  {
    title: '進階',
    items: [
      section('ai', Bot, 'AI'),
      section('mail', Mail, '郵件'),
      section('tg', Send, 'Telegram 機器人'),
      section('cat', Tags, '分類'),
      section('ad', ShieldBan, '去廣告'),
      section('data', Database, '資料搬家', true),
    ],
  },
];

/** 現在在哪一項；首頁是 home */
export const useAdminSection = () => useSearchParams().get('s') || 'home';

const labelOf = (key: string) =>
  key === 'find'
    ? '找設定'
    : ADMIN_GROUPS.flatMap((group) => group.items).find(
        (item) => item.key === key
      )?.label ?? '後台首頁';

const groupsFor = (owner: boolean) =>
  ADMIN_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => owner || !item.ownerOnly),
  }));

/**
 * 「找設定」的字。左側選單和那一頁的搜尋框共用：在別頁打字就過去，
 * 在那一頁打字只改網址，重新整理還在。
 */
const useFindText = (active: string) => {
  const q = useSearchParams().get('q') ?? '';
  const [text, setText] = useState(active === 'find' ? q : '');
  const link = useRef<HTMLAnchorElement>(null);
  const hrefOf = (word: string) =>
    `/admin?s=find&q=${encodeURIComponent(word)}`;
  // 只在字真的變了才改網址：剛打開就改的話，會把馬上按下去的那次換頁蓋掉
  const keep = (word: string) =>
    window.history.replaceState(window.history.state, '', hrefOf(word));
  useEffect(() => {
    if (active !== 'find') setText('');
    else if (!text) setText(q);
    else if (text !== q) keep(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => {
    if (active === 'find' || !text) return undefined;
    // 按連結才會經過 SaveBar 的「還沒儲存，要離開嗎」
    const timer = window.setTimeout(() => link.current?.click(), 200);
    return () => window.clearTimeout(timer);
  }, [text, active]);
  return {
    text,
    setText: (word: string) => {
      setText(word);
      if (active === 'find') keep(word);
    },
    link,
    href: hrefOf(text),
  };
};

/** 從「找設定」過來：捲到那一欄，閃一下讓人看到在哪裡 */
const useScrollToSetting = () => {
  const params = useSearchParams();
  const at = params.get('at');
  const place = params.toString();
  useEffect(() => {
    if (!at) return undefined;
    let timer = 0;
    let tries = 0;
    // 表格的欄名在手機上寫在每一格（data-l），只有圖示的按鈕看 aria-label
    const nameOf = (element: HTMLElement) =>
      element.dataset.l ||
      element.textContent?.trim() ||
      element.getAttribute('aria-label') ||
      '';
    const find = (wanted: string) => {
      const names = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".ui-page :is(.ui-fd-l, .ui-li-t > b, .ui-lt, h2, h3, th, td[data-l]:not([data-l='']), button, a.ui-btn, .ui-seg a)"
        )
      ).filter((element) => nameOf(element).startsWith(wanted));
      const same = names.filter((element) => nameOf(element) === wanted);
      // 收在摺疊裡的還沒畫出來，看得到的優先
      return (
        [...same, ...names].find(
          (element) => element.getClientRects().length
        ) ??
        same[0] ??
        names[0]
      );
    };
    const look = ([wanted, ...others]: string[]) => {
      // 有些項目要先讀資料才畫得出來，等兩秒還沒有才標別的
      const found =
        find(wanted) ??
        (tries > 13 ? others.map(find).find(Boolean) : undefined);
      if (!found) {
        if (++tries < 60)
          timer = window.setTimeout(look, 150, [wanted, ...others]);
        return;
      }
      const fold = found.closest('details');
      if (fold) fold.open = true;
      const box =
        found.closest<HTMLElement>('.ui-fd, .ui-li, summary, button, a') ??
        found;
      // 上面的資料晚到會把這一欄推走，兩秒內跟著捲；自己捲了就不再動
      let follow = 14;
      const center = () => {
        box.scrollIntoView({ block: 'center' });
        const top = document.body.scrollTop;
        timer = window.setTimeout(() => {
          if (--follow && document.body.scrollTop === top) center();
        }, 150);
      };
      center();
      box.animate(
        [
          { boxShadow: 'inset 0 0 0 3px var(--accentText)' },
          { boxShadow: 'inset 0 0 0 3px transparent' },
        ],
        { duration: 2000, easing: 'ease-in' }
      );
    };
    if (isTraditionalChineseEnabled()) look(at.split('|'));
    else {
      void getInterfaceConverter('simplified').then((convert) =>
        look((convert?.(at) ?? at).split('|'))
      );
    }
    return () => {
      tries = 60;
      window.clearTimeout(timer);
    };
  }, [at, place]);
};

/** 找設定：打字就列出後台的設定，按了直接到那一欄 */
function AdminFind({
  text,
  onText,
  owner,
}: {
  text: string;
  onText: (text: string) => void;
  owner: boolean;
}) {
  // 用簡體打也找得到：名稱都是繁體，先把打的字轉成繁體再比
  const [traditional, setTraditional] = useState(text);
  useEffect(() => {
    let alive = true;
    void getInterfaceConverter('traditional').then((convert) => {
      if (alive) setTraditional(convert?.(text) ?? text);
    });
    return () => {
      alive = false;
    };
  }, [text]);
  let groups = findSettings(text, owner);
  if (!groups.length) groups = findSettings(traditional, owner);
  return (
    <>
      <AdminHead sub='後台全部的設定都在這裡，按了直接過去' />
      <SearchBox
        value={text}
        placeholder='輸入設定的名稱，例：公告'
        autoFocus={!text}
        onChange={onText}
        onSubmit={() => (document.activeElement as HTMLElement | null)?.blur()}
      />
      {groups.length > 0 ? (
        <div className='ui-aa-all'>
          {groups.map((group) => (
            <div key={group.title}>
              <List title={group.title}>
                {group.items.map((item) => (
                  <Li
                    key={item.page + item.name}
                    name={item.name}
                    sub={item.sub}
                    href={item.href}
                    right={<span className='ui-val'>{item.page}</span>}
                  />
                ))}
              </List>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          icon={SearchX}
          title={`後台沒有「${text.trim()}」`}
          acts={
            <>
              <Btn href='/settings'>打開設定</Btn>
              <Btn onClick={() => onText('')}>看後台全部設定</Btn>
            </>
          }
        >
          播放（先存多少影片、跳過片頭）、字幕、彈幕由每個人自己設，在主站的「設定」和播放時的「播放設定」裡。
        </Empty>
      )}
    </>
  );
}

function AdminMenu({
  active,
  owner,
  text,
  onText,
}: {
  active: string;
  owner: boolean;
  text: string;
  onText: (text: string) => void;
}) {
  const row = (href: string, Icon: LucideIcon, label: string, on = false) => (
    <Link
      key={href}
      ref={on ? showRow : undefined}
      href={href}
      prefetch={false}
      className={on ? 'ui-on' : undefined}
      aria-current={on ? 'page' : undefined}
    >
      <Icon className='ui-ic' aria-hidden />
      <span>{label}</span>
    </Link>
  );
  return (
    <>
      <div className='ui-sg'>
        {row('/', ArrowLeft, '回主站')}
        {row('/admin', LayoutDashboard, '後台首頁', active === 'home')}
        <div className='ui-adm-q'>
          <Field
            type='search'
            icon={Search}
            placeholder='找設定'
            aria-label='找設定'
            autoComplete='off'
            value={text}
            onChange={(event) => onText(event.target.value)}
          />
        </div>
      </div>
      {groupsFor(owner).map((group) => (
        <div key={group.title} className='ui-sg'>
          <h3>{group.title}</h3>
          {group.items.map((item) =>
            row(
              `/admin?s=${item.key}`,
              item.icon,
              item.label,
              item.key === active
            )
          )}
        </div>
      ))}
    </>
  );
}

/** 手機後台首頁的「全部項目」 */
export function AdminList({ owner }: { owner: boolean }) {
  return (
    <>
      {groupsFor(owner).map((group) => (
        <List key={group.title} title={group.title}>
          {group.items.map((item) => (
            <Li
              key={item.key}
              icon={item.icon}
              name={item.label}
              href={`/admin?s=${item.key}`}
            />
          ))}
        </List>
      ))}
    </>
  );
}

/** 後台外框：電腦左側換成後台自己的選單，手機每一項都有「返回」 */
export function AdminFrame({
  owner,
  title,
  children,
}: {
  owner: boolean;
  /** 手機頂欄的字；不給就是這一項的名稱 */
  title?: string;
  children: ReactNode;
}) {
  const active = useAdminSection();
  const { text, setText, link, href } = useFindText(active);
  useScrollToSetting();
  return (
    <PageLayout
      title={title ?? labelOf(active)}
      back={active === 'home' ? '/more' : '/admin'}
      zone={null}
      nav='off'
      find={active === 'find' ? null : '/admin?s=find'}
      findLabel='找設定'
      side={
        <AdminMenu active={active} owner={owner} text={text} onText={setText} />
      }
      active='admin'
      className='ui-adm'
    >
      <Link ref={link} href={href} prefetch={false} hidden tabIndex={-1} />
      {active === 'find' ? (
        <AdminFind text={text} onText={setText} owner={owner} />
      ) : (
        children
      )}
    </PageLayout>
  );
}

/** 每一項最上面那行：電腦的標題、一句說明、右邊最多兩顆按鈕 */
export function AdminHead({
  title,
  sub,
  children,
}: {
  title?: string;
  sub?: ReactNode;
  /** 右邊的按鈕 */
  children?: ReactNode;
}) {
  const active = useAdminSection();
  return (
    <div className='ui-adm-h'>
      <div>
        <h1>{title ?? labelOf(active)}</h1>
        {sub && <p className='ui-dim'>{sub}</p>}
      </div>
      {children && <div className='ui-adm-a'>{children}</div>}
    </div>
  );
}
