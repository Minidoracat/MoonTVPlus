'use client';

import clsx from 'clsx';
import {
  type LucideIcon,
  Activity,
  CircleAlert,
  CircleArrowUp,
  Gauge,
  KeyRound,
  Mail,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';
import { getAdminVideoSources } from '@/lib/admin-video-sources';
import type { SourceCheck } from '@/lib/source-check';
import { CURRENT_VERSION } from '@/lib/version';
import { UpdateStatus } from '@/lib/version_check';
import { useVersionCheck } from '@/hooks/useVersionCheck';

import { when } from '@/components/account/notice';
import { askBox, Btn, Fold, Li, List, Note, Sec, toast } from '@/components/ui';

import { AdminHead, AdminList } from './frame';

/** 讀一份資料。undefined 是還在讀，null 是讀不到 */
const useGet = <T,>(url: string) => {
  const [data, setData] = useState<T | null>();
  const load = useCallback(async () => {
    setData(undefined);
    try {
      const response = await fetch(url);
      setData(response.ok ? await response.json() : null);
    } catch {
      setData(null);
    }
  }, [url]);
  useEffect(() => {
    void load();
  }, [load]);
  return [data, load] as const;
};

interface Todo {
  icon: LucideIcon;
  name: ReactNode;
  sub: ReactNode;
  href: string;
  bad?: boolean;
}

const Num = ({ children }: { children: ReactNode }) => (
  <span className='ui-num'>{children}</span>
);

export function AdminHome({
  config,
  owner,
  onReload,
}: {
  config: AdminConfig;
  owner: boolean;
  /** 設定換過了：重新讀一次後台設定 */
  onReload: () => Promise<void>;
}) {
  const router = useRouter();
  const { updateStatus } = useVersionCheck();
  const [check, loadCheck] = useGet<SourceCheck>('/api/admin/source-check');
  const [asked, loadAsked] = useGet<{ requests: { createdAt: number }[] }>(
    '/api/movie-requests?status=pending&detail=false'
  );
  const [users] = useGet<{ total: number }>('/api/admin/users?page=1&limit=1');
  const [busy, setBusy] = useState(false);

  const sources = getAdminVideoSources(config);
  const working = sources.filter((source) => !source.disabled).length;
  const channels = (config.LiveConfig ?? [])
    .filter((live) => !live.disabled)
    .reduce((sum, live) => sum + (live.channelNumber ?? 0), 0);
  const { smtp, resend } = config.EmailConfig ?? {};

  const todo: Todo[] = [];
  if (check?.bad.length) {
    const names = check.bad.map((source) => source.name);
    todo.push({
      icon: CircleAlert,
      bad: true,
      name: (
        <>
          <Num>{names.length}</Num> 個影片來源連不上
        </>
      ),
      sub: [
        `${names.slice(0, 3).join('、')}${names.length > 3 ? '…' : ''}`,
        check.checkedAt && `${when(check.checkedAt)} 檢查`,
      ]
        .filter(Boolean)
        .join('　'),
      href: '/admin?s=video&p=bad',
    });
  }
  if (asked?.requests.length) {
    const first = new Date(
      Math.min(...asked.requests.map((request) => request.createdAt))
    );
    todo.push({
      icon: MessageSquarePlus,
      name: (
        <>
          <Num>{asked.requests.length}</Num> 部求片在等
        </>
      ),
      sub: (
        <>
          最早的一部是 <Num>{first.getMonth() + 1}</Num> 月{' '}
          <Num>{first.getDate()}</Num> 日求的
        </>
      ),
      href: '/admin?s=request',
    });
  }
  if (!smtp?.host && !resend?.apiKey) {
    todo.push({
      icon: Mail,
      name: '還沒設定寄信',
      sub: '家人收不到更新通知',
      href: '/admin?s=mail',
    });
  }
  if (!config.SiteConfig.TMDBApiKey) {
    todo.push({
      icon: KeyRound,
      name: '還沒填 TMDB 金鑰',
      sub: '首頁沒有「即將上映」',
      href: `/admin?s=site&p=home&at=${encodeURIComponent('TMDB 金鑰')}`,
    });
  }
  if (working > 50) {
    todo.push({
      icon: Gauge,
      name: (
        <>
          開著的影片來源有 <Num>{working}</Num> 個
        </>
      ),
      sub: '超過 50 個會拖慢搜尋，關掉少用的',
      href: '/admin?s=video',
    });
  }
  if (updateStatus === UpdateStatus.HAS_UPDATE) {
    todo.push({
      icon: CircleArrowUp,
      name: '有新版本',
      sub: (
        <>
          現在是 <Num>{CURRENT_VERSION}</Num>，看新版改了什麼
        </>
      ),
      href: '/account/about',
    });
  }

  const loading = check === undefined || asked === undefined;
  const failed: [string, () => Promise<void>][] = [];
  if (check === null) failed.push(['影片來源的檢查結果', loadCheck]);
  if (asked === null) failed.push(['求片清單', loadAsked]);

  const reload = async () => {
    setBusy(true);
    try {
      const response = await fetch('/api/admin/reload', { method: 'POST' });
      if (!response.ok) throw new Error();
      await onReload();
      toast('設定已經重新載入');
    } catch {
      toast('沒有載入成功，等一下再試一次', { bad: true });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    const answer = await askBox({
      title: '整個網站恢復預設？',
      text: (
        <>
          只留下設定檔。自己加的來源、直播、分類、群組，還有 OpenList、Emby、AI
          這些設定都會清掉，不能復原。
          <span className='ui-aa-para'>
            帳號、密碼、觀看紀錄和收藏不會動。停用的帳號還是停用。原本在群組裡的一般帳號，會先沒有功能可以用，要重新分組。
          </span>
        </>
      ),
      yes: '清掉並恢復',
      other: '先去備份',
      danger: true,
    });
    if (answer === 'other') router.push('/admin?s=data');
    if (answer !== true) return;
    setBusy(true);
    try {
      const response = await fetch('/api/admin/reset', { method: 'POST' });
      if (!response.ok) throw new Error();
      await onReload();
      toast('已經恢復預設，重新整理後整個網站才會換過來', {
        act: '重新整理',
        onAct: () => window.location.reload(),
      });
    } catch {
      toast('沒有恢復成功，等一下再試一次', { bad: true });
    } finally {
      setBusy(false);
    }
  };

  const status: [section: string, name: string, on: boolean][] = [
    ['reg', '開放註冊', config.SiteConfig.EnableRegistration === true],
    ['tvbox', 'TVBox 橋接', config.TVBoxBridgeConfig?.Enabled === true],
    ['openlist', 'OpenList', config.OpenListConfig?.Enabled === true],
    [
      'emby',
      'Emby 媒體庫',
      config.EmbyConfig?.Sources?.some((source) => source.enabled) ??
        config.EmbyConfig?.Enabled === true,
    ],
    ['mail', '郵件通知', config.EmailConfig?.enabled === true],
  ];

  return (
    <>
      <AdminHead />
      <div className='ui-aa-cols'>
        <Sec title='需要處理'>
          {!todo.length && !failed.length && !loading ? (
            <Note kind='ok' title='目前沒有要處理的事'>
              {check?.checkedAt
                ? `來源都連得上，也沒有人在等求片。上次檢查是${when(
                    check.checkedAt
                  )}。`
                : '沒有人在等求片。影片來源還沒檢查過。'}
            </Note>
          ) : (
            <List>
              {todo.map(({ bad, ...item }) => (
                <Li
                  key={item.href}
                  className={bad ? 'ui-aa-bad' : undefined}
                  {...item}
                />
              ))}
              {failed.map(([name, again]) => (
                <Li
                  key={name}
                  plain
                  icon={CircleAlert}
                  className='ui-aa-bad'
                  name={`讀不到${name}`}
                  right={
                    <Btn sm onClick={() => void again()}>
                      再試一次
                    </Btn>
                  }
                />
              ))}
              {loading && (
                <div
                  className='ui-li ui-sk'
                  role='status'
                  aria-label='正在看有沒有其他要處理的事'
                >
                  <span className='ui-li-t ui-tx'>
                    <i />
                    <i />
                  </span>
                </div>
              )}
            </List>
          )}
        </Sec>
        <Sec title='常用動作'>
          <List>
            <Li
              icon={Activity}
              name='檢查來源'
              sub={
                check?.checkedAt
                  ? `看哪幾個連不上。上次檢查是${when(check.checkedAt)}`
                  : '看哪幾個連不上'
              }
              href='/admin?s=video&do=check'
            />
            <Li icon={UserPlus} name='新增使用者' href='/admin?s=user&do=new' />
            {owner && (
              <Li
                plain
                icon={RefreshCw}
                name='重新載入設定'
                sub='改了設定，網站卻沒變時用。不會動到後台改過的設定。只有站長看得到'
                right={
                  <Btn sm busy={busy} onClick={() => void reload()}>
                    載入
                  </Btn>
                }
              />
            )}
          </List>
        </Sec>
      </div>
      <Sec title='現在的狀態' className='ui-only-d'>
        <div className='ui-aa-st'>
          <Link href='/admin?s=video' prefetch={false}>
            <b className='ui-num'>
              {working}／{sources.length}
            </b>{' '}
            個<small>啟用的影片來源</small>
          </Link>
          <Link href='/admin?s=live' prefetch={false}>
            <b className='ui-num'>{channels}</b> 個<small>直播頻道</small>
          </Link>
          <Link href='/admin?s=user' prefetch={false}>
            <b className='ui-num'>{users ? users.total : '–'}</b> 人
            <small>{users === null ? '讀不到使用者' : '使用者'}</small>
          </Link>
        </div>
        <div className='ui-aa-on'>
          {status.map(([section, name, on]) => (
            <Link
              key={section}
              href={`/admin?s=${section}`}
              prefetch={false}
              className={clsx(on && 'ui-on')}
            >
              {name}
              <b>{on ? '開' : '關'}</b>
            </Link>
          ))}
        </div>
      </Sec>
      <Sec title='全部項目' className='ui-only-m'>
        <AdminList owner={owner} />
      </Sec>
      {owner && (
        <section className='ui-sec'>
          <Fold title='整個網站恢復預設' sub='只有站長看得到'>
            <p className='ui-dim'>
              只留下設定檔，其他後台設定都回到剛安裝時的樣子。帳號和觀看紀錄不會動。
            </p>
            <div>
              <Btn
                kind='dt'
                icon={RotateCcw}
                busy={busy}
                onClick={() => void reset()}
              >
                恢復預設…
              </Btn>
            </div>
          </Fold>
        </section>
      )}
    </>
  );
}
