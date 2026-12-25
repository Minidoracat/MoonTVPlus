'use client';

import { Check, ListChecks } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import '@/styles/ui/film.css';

import { canUseServer } from '@/lib/downloads';

import PageLayout, { Zone } from '@/components/PageLayout';
import { Btn, Tabs } from '@/components/ui';

import DeviceTab, { useDownloaded } from './DeviceTab';
import { useShelf, Waiting } from './parts';
import ServerTab from './ServerTab';

export default function DownloadsPage() {
  const wantServer = useSearchParams().get('tab') === 'server';
  // 讀到之前是 undefined
  const [canServer, setCanServer] = useState<boolean>();
  const [editing, setEditing] = useState(false);
  const downloaded = useDownloaded();
  const shelf = useShelf();

  useEffect(() => setCanServer(canUseServer()), []);

  const server = wantServer && canServer;
  const count = downloaded.files?.length ?? 0;
  // 都刪光就沒有東西可以整理了
  useEffect(() => {
    if (!count || wantServer) setEditing(false);
  }, [count, wantServer]);

  let body = <DeviceTab {...{ shelf, editing, downloaded }} />;
  if (wantServer && canServer === undefined) body = <Waiting />;
  else if (server) body = <ServerTab shelf={shelf} />;

  return (
    <PageLayout
      className='ui-fb'
      title='下載'
      active='downloads'
      zone={
        <Zone
          title='下載'
          tabs={
            canServer && (
              <Tabs
                className='ui-ztabs'
                label='下載在哪裡'
                value={server ? 'server' : 'device'}
                items={[
                  { value: 'device', label: '這台裝置', href: '/downloads' },
                  {
                    value: 'server',
                    label: '站上主機',
                    href: '/downloads?tab=server',
                  },
                ]}
              />
            )
          }
          right={
            !server &&
            count > 0 && (
              <Btn
                icon={editing ? Check : ListChecks}
                onClick={() => setEditing(!editing)}
              >
                {editing ? '完成' : '整理'}
              </Btn>
            )
          }
        />
      }
    >
      {body}
    </PageLayout>
  );
}
