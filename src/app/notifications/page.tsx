'use client';

import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CloudOff,
  Ellipsis,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import '@/styles/ui/sys.css';

import { refreshUnread } from '@/lib/notifications.client';
import type { MovieRequest, Notification } from '@/lib/types';
import { useFavorites } from '@/hooks/useMine';

import { noticeOf, when } from '@/components/account/notice';
import { noticeIcon } from '@/components/account/notice-icon';
import { RowsSkel } from '@/components/account/RowsSkel';
import { useLoad } from '@/components/account/useLoad';
import PageLayout from '@/components/PageLayout';
import { useNav } from '@/components/shell/nav';
import { useSite } from '@/components/SiteProvider';
import {
  Badge,
  Btn,
  confirmBox,
  Empty,
  Li,
  List,
  Pic,
  Sheet,
  toast,
} from '@/components/ui';

const API = '/api/notifications';

let counting: Promise<void> = Promise.resolve();
const send = async (action: string, notificationId?: string[]) => {
  const response = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, notificationId }),
    // 關掉分頁時才送的刪除也要送完
    keepalive: true,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // 上一次數完再數，舊的數字才不會晚到、蓋掉新的
  counting = counting.then(refreshUnread);
};

let last: Promise<void> = Promise.resolve();
/** 一個一個送：伺服器是整份讀出來改完再存，同時送會互相蓋掉 */
const post: typeof send = (action, notificationId) => {
  const run = last.then(() => send(action, notificationId));
  last = run.catch(() => undefined);
  return run;
};

function Row({
  item,
  cover,
  isAdmin,
  onRead,
  onRemove,
  onMore,
}: {
  item: Notification;
  cover?: string;
  isAdmin: boolean;
  onRead: () => void;
  onRemove: () => void;
  onMore: () => void;
}) {
  const { name, what, href } = noticeOf(item, isAdmin);
  const Icon = noticeIcon(item.type);
  return (
    <div className='ui-yb-n'>
      <Li
        href={href}
        plain={!href}
        thumb={
          cover ? (
            <Pic src={cover} />
          ) : (
            <span className='ui-im ui-p'>
              <Icon className='ui-ic ui-im-i' aria-hidden />
            </span>
          )
        }
        name={
          <>
            {name}
            {!item.read && (
              <>
                {' '}
                <Badge kind='on'>新</Badge>
              </>
            )}
          </>
        }
        sub={
          <>
            {what}
            <br />
            <span className='ui-num'>
              {when(item.timestamp).replace('今天 ', '')}
            </span>
          </>
        }
        right={false}
        onClick={href && !item.read ? onRead : undefined}
      />
      <div className='ui-yb-n1'>
        <Btn
          kind='q'
          sm
          icon={Ellipsis}
          aria-label={`更多：${name}`}
          onClick={onMore}
        >
          更多
        </Btn>
      </div>
      <div className='ui-yb-n2'>
        {!item.read && (
          <Btn kind='q' sm aria-label={`標成已讀：${name}`} onClick={onRead}>
            標成已讀
          </Btn>
        )}
        <Btn kind='q' sm aria-label={`刪除：${name}`} onClick={onRemove}>
          刪除
        </Btn>
      </div>
    </div>
  );
}

function Aside({ isAdmin }: { isAdmin: boolean }) {
  const { features } = useSite();
  const kinds = [
    '收藏的影片出新集數',
    features.manga && '書架上的漫畫更新',
    features.request && '你求的片可以看了',
    features.library && '追番下載好了',
    isAdmin && features.request && '有人求片',
  ].filter(Boolean);
  return (
    <aside className='ui-yb-as'>
      <List>
        <Li
          href='/settings/mail'
          icon={BellRing}
          name='在手機或信箱也收到'
          sub='選要寄信、跳通知，還是傳到 Telegram'
        />
      </List>
      <h3>會通知你的事</h3>
      <ul className='ui-yb-ul'>
        {kinds.map((kind) => (
          <li key={String(kind)}>{kind}</li>
        ))}
      </ul>
    </aside>
  );
}

export default function NotificationsPage() {
  const isAdmin = !!useNav().admin;
  const { data, setData, failed, load } = useLoad<{
    notifications: Notification[];
  }>(API);
  const items = data?.notifications;
  /** 手機按「更多」的那一則 */
  const [more, setMore] = useState<Notification>();
  const [busy, setBusy] = useState(false);
  /** 從畫面拿掉、還可以復原的；「復原」的提示不見了才真的刪 */
  const removed = useRef(new Set<Notification>());

  const favorites = useFavorites();
  const { data: wished } = useLoad<{ requests: MovieRequest[] }>(
    items?.some(({ metadata }) => metadata?.requestId)
      ? '/api/movie-requests?detail=false'
      : null
  );
  const covers = useMemo(
    () =>
      new Map([
        ...(favorites ?? []).map(({ key, cover }) => [key, cover] as const),
        ...(wished?.requests ?? []).map(
          ({ id, poster }) => [id, poster ?? ''] as const
        ),
      ]),
    [favorites, wished]
  );
  const coverOf = ({ metadata }: Notification) =>
    metadata?.cover ||
    covers.get(metadata?.requestId ?? `${metadata?.source}+${metadata?.id}`);

  const change = (next: (old: Notification[]) => Notification[]) =>
    setData((old) => old && { notifications: next(old.notifications) });

  const putBack = (items: Notification[]) =>
    change((old) =>
      [...old, ...items].sort((a, b) => b.timestamp - a.timestamp)
    );
  const reallyRemove = (items: Notification[], request: typeof send) =>
    request(
      'delete',
      items.map(({ id }) => id)
    ).catch(() => {
      putBack(items);
      toast('通知沒有刪掉，連不上伺服器，先放回清單', { bad: true });
    });

  useEffect(() => {
    // 關掉分頁或去別的網站。不排隊：等前一個送完，這一頁可能已經不在了
    const flush = () => {
      const items = Array.from(removed.current);
      if (!items.length) return;
      removed.current.clear();
      void reallyRemove(items, send);
      // 按上一頁回來時畫面還是原樣，把已經沒用的「復原」換掉
      toast('刪掉了');
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  });

  const remove = (item: Notification) => {
    removed.current.add(item);
    change((old) => old.filter(({ id }) => id !== item.id));
    toast('刪掉了', {
      act: '復原',
      onAct: () => {
        if (removed.current.delete(item)) putBack([item]);
      },
      onClose: () => {
        if (removed.current.delete(item)) void reallyRemove([item], post);
      },
    });
  };

  const markRead = async (ids: string[]) => {
    try {
      await post('mark_read', ids);
      change((old) =>
        old.map((item) =>
          ids.includes(item.id) ? { ...item, read: true } : item
        )
      );
      return true;
    } catch {
      toast('沒有標成已讀，連不上伺服器，請再試一次', { bad: true });
      return false;
    }
  };

  const unread = (items ?? []).filter(({ read }) => !read);
  const markAll = async () => {
    setBusy(true);
    if (await markRead(unread.map(({ id }) => id))) toast('全部標成已讀了');
    setBusy(false);
  };

  const clear = async () => {
    const yes = await confirmBox({
      title: '要清空所有通知嗎？',
      text: `${items?.length} 則通知會全部刪掉，找不回來。收藏和觀看紀錄不會動到。`,
      yes: `清空 ${items?.length} 則通知`,
      danger: true,
    });
    if (!yes) return;
    setBusy(true);
    try {
      await post('clear_all');
      removed.current.clear();
      change(() => []);
      toast('通知清空了');
    } catch {
      toast('沒有清空，連不上伺服器，請再試一次', { bad: true });
    }
    setBusy(false);
  };

  const today = new Date().toDateString();
  const isToday = ({ timestamp }: Notification) =>
    new Date(timestamp).toDateString() === today;
  const group = (title: string, rows: Notification[]) =>
    rows.length > 0 && (
      <List title={title}>
        {rows.map((item) => (
          <Row
            key={item.id}
            item={item}
            cover={coverOf(item)}
            isAdmin={isAdmin}
            onRead={() => void markRead([item.id])}
            onRemove={() => remove(item)}
            onMore={() => setMore(item)}
          />
        ))}
      </List>
    );

  let body = <RowsSkel count={5} poster />;
  if (failed) {
    body = (
      <Empty
        icon={CloudOff}
        title='通知沒有載入'
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={load}>
            再試一次
          </Btn>
        }
      >
        網路可能斷了一下。通知都還在，再試一次就會出來。
      </Empty>
    );
  } else if (items && !items.length) {
    body = (
      <Empty
        icon={Bell}
        title='現在沒有通知'
        acts={
          <Btn kind='p' href='/'>
            回首頁
          </Btn>
        }
      >
        有新集數、漫畫更新或求片有結果，都會寫在這裡。
      </Empty>
    );
  } else if (items) {
    body = (
      <>
        <div className='ui-yb-ih'>
          <p role='status'>
            {unread.length ? (
              <>
                <b className='ui-num'>{unread.length}</b> 則還沒看
              </>
            ) : (
              '都看過了'
            )}
          </p>
          {unread.length > 0 && (
            <Btn sm icon={CheckCheck} disabled={busy} onClick={markAll}>
              全部標成已讀
            </Btn>
          )}
          <Btn sm disabled={busy} onClick={clear}>
            清空
          </Btn>
        </div>
        {group('今天', items.filter(isToday))}
        {group(
          '更早',
          items.filter((item) => !isToday(item))
        )}
      </>
    );
  }

  return (
    <PageLayout title='通知' back='/account' active='account'>
      <div className='ui-yb-in'>
        <div>{body}</div>
        <Aside isAdmin={isAdmin} />
      </div>
      <Sheet
        open={!!more}
        onClose={() => setMore(undefined)}
        title={more && noticeOf(more, isAdmin).name}
        sub={more && noticeOf(more, isAdmin).what}
      >
        {more && (
          <List>
            {!more.read && (
              <Li
                icon={Check}
                name='標成已讀'
                right={false}
                onClick={() => {
                  setMore(undefined);
                  void markRead([more.id]);
                }}
              />
            )}
            <Li
              icon={Trash2}
              name='刪除這則通知'
              right={false}
              onClick={() => {
                setMore(undefined);
                remove(more);
              }}
            />
          </List>
        )}
      </Sheet>
    </PageLayout>
  );
}
