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
import type { ReactNode } from 'react';

import '@/styles/ui/admin.css';

import PageLayout from '@/components/PageLayout';
import { Li, List } from '@/components/ui';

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
  ADMIN_GROUPS.flatMap((group) => group.items).find((item) => item.key === key)
    ?.label ?? '後台首頁';

const groupsFor = (owner: boolean) =>
  ADMIN_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => owner || !item.ownerOnly),
  }));

function AdminMenu({ active, owner }: { active: string; owner: boolean }) {
  const row = (href: string, Icon: LucideIcon, label: string, on = false) => (
    <Link
      key={href}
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
        {row('/admin?s=find', Search, '找設定', active === 'find')}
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
  return (
    <PageLayout
      title={title ?? labelOf(active)}
      back={active === 'home' ? '/more' : '/admin'}
      zone={null}
      nav='off'
      find={active === 'find' ? null : '/admin?s=find'}
      placeholder='找設定'
      side={<AdminMenu active={active} owner={owner} />}
      active='admin'
      className='ui-adm'
    >
      {children}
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
