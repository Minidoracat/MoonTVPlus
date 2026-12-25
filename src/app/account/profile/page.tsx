'use client';

import { KeyRound, MonitorSmartphone } from 'lucide-react';

import { AccountFrame, useMe, Who } from '@/components/account/AccountFrame';
import { useDevices } from '@/components/account/devices';
import { when } from '@/components/account/notice';
import { RowsSkel } from '@/components/account/RowsSkel';
import { Badge, Btn, Li, List, Note, Sec } from '@/components/ui';

export default function ProfilePage() {
  const me = useMe();
  const { devices, failed, load } = useDevices();

  let count = <>正在讀取</>;
  if (failed) count = <>看不到有幾台，按進去再試一次</>;
  else if (devices) {
    count = (
      <>
        <span className='ui-num'>{devices.length}</span> 台登入中
      </>
    );
  }

  let recent = <RowsSkel count={3} />;
  if (failed) {
    recent = (
      <Note
        kind='bad'
        title='看不到登入中的裝置'
        acts={
          <Btn sm onClick={load}>
            重新整理
          </Btn>
        }
      >
        可能是網路斷了，或伺服器正在重新啟動。
      </Note>
    );
  } else if (devices) {
    recent = (
      <List>
        {devices.slice(0, 3).map((device) => (
          <Li
            key={device.tokenId}
            plain
            icon={device.icon}
            name={device.name}
            sub={
              <span className='ui-num'>
                {device.isCurrent ? '現在正在用' : when(device.lastUsed)}
              </span>
            }
            right={device.isCurrent && <Badge kind='ok'>這台</Badge>}
          />
        ))}
      </List>
    );
  }

  return (
    <AccountFrame page='profile'>
      <div className='ui-sa-two'>
        <div className='ui-stack'>
          <div className='ui-sa-who'>
            <Who />
          </div>
          <List>
            <Li
              href='/account/devices'
              icon={MonitorSmartphone}
              name='登入裝置'
              sub={count}
            />
            {me.role === 'owner' ? (
              <Li
                plain
                icon={KeyRound}
                name='密碼'
                sub='站長的密碼寫在伺服器的設定檔，要到那裡改'
              />
            ) : (
              <Li
                href='/account/password'
                icon={KeyRound}
                name='改密碼'
                sub='改好後每台裝置都要重新登入'
              />
            )}
          </List>
        </div>
        <div className='ui-only-d'>
          <Sec
            title='最近用過的裝置'
            more='/account/devices'
            moreText='管理裝置'
          >
            {recent}
          </Sec>
        </div>
      </div>
    </AccountFrame>
  );
}
