'use client';

import {
  Bell,
  ChevronRight,
  Info,
  LogOut,
  Package,
  Settings,
  Tv,
} from 'lucide-react';

import { useUnread } from '@/lib/notifications.client';
import type { Notification } from '@/lib/types';
import { CURRENT_VERSION } from '@/lib/version';
import { UpdateStatus } from '@/lib/version_check';
import { useVersionCheck } from '@/hooks/useVersionCheck';

import { AccountFrame, useMe, Who } from '@/components/account/AccountFrame';
import { logout } from '@/components/account/logout';
import { noticeOf, when } from '@/components/account/notice';
import { noticeIcon } from '@/components/account/notice-icon';
import { RowsSkel } from '@/components/account/RowsSkel';
import { SafeModeRow } from '@/components/account/SafeModeRow';
import { useLoad } from '@/components/account/useLoad';
import {
  LanguageRow,
  PaletteRow,
  TextSizeRow,
  ThemeRow,
} from '@/components/settings/LookRows';
import { type NavItem, useNav } from '@/components/shell/nav';
import {
  Act,
  Badge,
  Btn,
  confirmBox,
  Li,
  List,
  Note,
  Sec,
} from '@/components/ui';

/** 電腦右欄：最近五則通知 */
function Recent({ isAdmin }: { isAdmin: boolean }) {
  const { data, failed, load } = useLoad<{ notifications: Notification[] }>(
    '/api/notifications'
  );
  if (failed) {
    return (
      <Note
        kind='bad'
        title='通知沒有載入'
        acts={
          <Btn sm onClick={load}>
            再試一次
          </Btn>
        }
      >
        網路可能斷了一下。通知都還在。
      </Note>
    );
  }
  if (!data) return <RowsSkel count={5} />;
  if (!data.notifications.length) {
    return (
      <List>
        <Li
          plain
          icon={Bell}
          name='現在沒有通知'
          sub='有新集數、漫畫更新或求片有結果，都會寫在這裡。'
        />
      </List>
    );
  }
  return (
    <List>
      {data.notifications.slice(0, 5).map((item) => (
        <Li
          key={item.id}
          href='/notifications'
          icon={noticeIcon(item.type)}
          name={noticeOf(item, isAdmin).line}
          sub={<span className='ui-num'>{when(item.timestamp)}</span>}
          right={item.read ? undefined : <Badge kind='on'>新的</Badge>}
        />
      ))}
    </List>
  );
}

/** 只有站長和管理員才去問有沒有新版；家人裝不了，看到也沒用 */
function Version() {
  const { updateStatus } = useVersionCheck();
  return (
    <>
      現在 <span className='ui-num'>{CURRENT_VERSION}</span>
      {updateStatus === UpdateStatus.HAS_UPDATE && '，有新版可以裝'}
    </>
  );
}

const adminRow = ({ href, icon, label, sub }: NavItem) => (
  <Li href={href} icon={icon} name={label} sub={sub} />
);

export default function AccountPage() {
  const { accounts } = useMe();
  const { admin } = useNav();
  const unread = useUnread();

  const leave = async () => {
    const yes = await confirmBox({
      title: '登出這台裝置？',
      text: '下次要再輸入帳號密碼。收藏和紀錄都還在。',
      yes: '登出',
    });
    if (yes) await logout();
  };

  return (
    <AccountFrame page='account' back='/'>
      <div className='ui-sa-two'>
        <div className='ui-stack'>
          {accounts ? (
            <Act href='/account/profile' className='ui-sa-who'>
              <Who />
              <span className='ui-see'>
                個人中心
                <ChevronRight className='ui-ic' aria-hidden />
              </span>
            </Act>
          ) : (
            <div className='ui-sa-who'>
              <Who />
            </div>
          )}
          <List>
            <LanguageRow />
            <ThemeRow />
            <TextSizeRow />
            <PaletteRow />
            <SafeModeRow sub='有人在旁邊時打開，部分影片和漫畫會先藏起來' />
          </List>
          {admin && (
            <div className='ui-only-d'>
              <List>{adminRow(admin)}</List>
            </div>
          )}
        </div>
        {accounts && (
          <div className='ui-only-d'>
            <Sec title='通知' more='/notifications'>
              <Recent isAdmin={!!admin} />
            </Sec>
          </div>
        )}
      </div>
      <div className='ui-only-m ui-sa-gap'>
        {accounts && (
          <List>
            <Li
              href='/notifications'
              icon={Bell}
              name='通知'
              right={
                <>
                  {unread > 0 && (
                    <Badge kind='on'>
                      <span className='ui-num'>
                        {unread > 99 ? '99+' : unread}
                      </span>{' '}
                      則新的
                    </Badge>
                  )}
                  <ChevronRight className='ui-ic ui-chev' aria-hidden />
                </>
              }
            />
          </List>
        )}
        <List>
          <Li
            href='/settings'
            icon={Settings}
            name='設定'
            sub='播放、彈幕、下載、調整首頁'
          />
          {admin && adminRow(admin)}
          <Li
            href='/account/tv'
            icon={Tv}
            name='在電視上看'
            sub='電視盒、電視 App、手機當遙控器'
          />
          <Li
            href='/account/apps'
            icon={Package}
            name='搭配的 App'
            sub='電腦、手機、電視可以裝的程式'
          />
          <Li
            href='/account/about'
            icon={Info}
            name='版本資訊'
            sub={
              admin ? (
                <Version />
              ) : (
                <span className='ui-num'>{CURRENT_VERSION}</span>
              )
            }
          />
        </List>
      </div>
      <div className='ui-sa-out'>
        <Btn kind='dt' icon={LogOut} onClick={leave}>
          登出
        </Btn>
      </div>
    </AccountFrame>
  );
}
