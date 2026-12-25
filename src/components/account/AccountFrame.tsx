'use client';

import {
  type LucideIcon,
  CircleUserRound,
  IdCard,
  Info,
  KeyRound,
  MonitorSmartphone,
  Package,
  Tv,
} from 'lucide-react';
import { type ReactNode, createContext, useContext } from 'react';

import PageLayout from '@/components/PageLayout';
import { Avatar, Empty, Split } from '@/components/ui';

export interface Me {
  name: string;
  role: 'owner' | 'admin' | 'user';
  /** 有分帳號的站才有裝置、密碼、通知 */
  accounts: boolean;
  tvbox: boolean;
}

const MeContext = createContext<Me>({
  name: '',
  role: 'user',
  accounts: false,
  tvbox: false,
});

export const useMe = () => useContext(MeContext);

/** 伺服器先算好是誰，第一次畫就是對的 */
export function MeProvider({ me, children }: { me: Me; children: ReactNode }) {
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

type Page =
  | 'account'
  | 'profile'
  | 'devices'
  | 'password'
  | 'tv'
  | 'apps'
  | 'about';

const PAGES: [Page, string, LucideIcon][] = [
  ['account', '帳號', CircleUserRound],
  ['profile', '個人中心', IdCard],
  ['devices', '登入裝置', MonitorSmartphone],
  ['password', '改密碼', KeyRound],
  ['tv', '在電視上看', Tv],
  ['apps', '搭配的 App', Package],
  ['about', '版本資訊', Info],
];
const NEEDS_ACCOUNTS: Page[] = ['profile', 'devices', 'password'];

/** 帳號這一區的外框：電腦左邊是分類，手機從帳號頁一層一層進來 */
export function AccountFrame({
  page,
  title = PAGES.find(([key]) => key === page)?.[1],
  back = '/account',
  children,
}: {
  page: Page;
  title?: string;
  back?: string;
  children: ReactNode;
}) {
  const { accounts, role } = useMe();
  const items = PAGES.filter(
    ([key]) =>
      (accounts || !NEEDS_ACCOUNTS.includes(key)) &&
      (key !== 'password' || role !== 'owner')
  ).map(([key, label, icon]) => ({
    value: key,
    label,
    icon,
    href: key === 'account' ? '/account' : `/account/${key}`,
  }));
  return (
    <PageLayout title={title} back={back} active='account' className='ui-sa'>
      <Split items={items} value={page} label='帳號'>
        {!accounts && NEEDS_ACCOUNTS.includes(page) ? (
          <Empty icon={KeyRound} title='這個網站只用一組密碼'>
            沒有分帳號，所以不用管裝置。要換密碼，請站長到伺服器的設定檔改。
          </Empty>
        ) : (
          children
        )}
      </Split>
    </PageLayout>
  );
}

/** 頭像、名字、身分 */
export function Who() {
  const { name, role, accounts } = useMe();
  const text = {
    owner: '站長　可以進後台',
    admin: '管理員　可以進後台',
    user: '一般帳號',
  }[role];
  return (
    <>
      <Avatar name={name} big />
      <span className='ui-li-t'>
        <b>{name}</b>
        <small>{accounts ? text : '這個網站只用一組密碼'}</small>
      </span>
    </>
  );
}
