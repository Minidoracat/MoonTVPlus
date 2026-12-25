'use client';

import { LogOut, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { AccountFrame, useMe } from '@/components/account/AccountFrame';
import { useDevices } from '@/components/account/devices';
import { when } from '@/components/account/notice';
import { RowsSkel } from '@/components/account/RowsSkel';
import {
  Badge,
  Btn,
  confirmBox,
  Empty,
  Li,
  List,
  toast,
} from '@/components/ui';

export default function DevicesPage() {
  const { role } = useMe();
  const { devices, remove, failed, load } = useDevices();
  /** 正在登出哪一台；all 是全部 */
  const [busy, setBusy] = useState('');

  const signOut = async (tokenId: string, name: string) => {
    const yes = await confirmBox({
      title: `登出「${name}」？`,
      text: '那台要重新登入才能再看。',
      yes: `登出 ${name}`,
      danger: true,
    });
    if (!yes) return;
    setBusy(tokenId);
    const response = await fetch('/api/auth/devices', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokenId }),
    }).catch(() => null);
    setBusy('');
    if (response?.ok) {
      remove(tokenId);
      toast(`${name} 已經登出`);
    } else {
      toast(`${name} 沒有登出，連不上伺服器，請再試一次`, { bad: true });
    }
  };

  const signOutAll = async () => {
    const yes = await confirmBox({
      title: '登出所有裝置？',
      text: '這台也會登出，之後每台都要重新登入。',
      yes: '登出所有裝置',
      danger: true,
    });
    if (!yes) return;
    setBusy('all');
    const response = await fetch('/api/auth/devices', { method: 'POST' }).catch(
      () => null
    );
    if (response?.ok) {
      window.location.href = '/';
      return;
    }
    setBusy('');
    toast('還沒登出，連不上伺服器，請再試一次', { bad: true });
  };

  let body = <RowsSkel count={4} />;
  if (failed) {
    body = (
      <Empty
        icon={MonitorSmartphone}
        title='看不到登入中的裝置'
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={load}>
            重新整理
          </Btn>
        }
      >
        可能是網路斷了，或伺服器正在重新啟動。
      </Empty>
    );
  } else if (devices) {
    body = (
      <>
        <p className='ui-sa-tip'>
          {role === 'owner'
            ? '看到不認得的裝置，先把它登出，再到伺服器的設定檔換密碼。'
            : '看到不認得的裝置，先把它登出，再去改密碼。'}
        </p>
        <List>
          {devices.map(
            ({ tokenId, name, icon, isCurrent, lastUsed, createdAt }) => (
              <Li
                key={tokenId}
                plain
                icon={icon}
                name={name}
                sub={
                  <span className='ui-num'>
                    {isCurrent ? '現在正在用' : `最後使用 ${when(lastUsed)}`}
                    <br />
                    登入時間 {when(createdAt)}
                  </span>
                }
                right={
                  isCurrent ? (
                    <Badge kind='ok'>這台</Badge>
                  ) : (
                    <Btn
                      sm
                      kind='dt'
                      busy={busy === tokenId}
                      disabled={!!busy}
                      aria-label={`登出 ${name}`}
                      onClick={() => signOut(tokenId, name)}
                    >
                      登出
                    </Btn>
                  )
                }
              />
            )
          )}
        </List>
        <div className='ui-sa-out'>
          <Btn
            kind='dt'
            icon={LogOut}
            busy={busy === 'all'}
            disabled={!!busy}
            onClick={signOutAll}
          >
            登出所有裝置
          </Btn>
          <small>這台也會登出，之後每台都要重新登入。</small>
        </div>
      </>
    );
  }

  return (
    <AccountFrame page='devices' back='/account/profile'>
      {body}
    </AccountFrame>
  );
}
