'use client';

import {
  Folder,
  FolderOpen,
  HardDrive,
  MessageSquarePlus,
  Server,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';

import '@/styles/ui/film.css';

import PageLayout, { Zone } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Empty, Li, List, Skel, Tabs } from '@/components/ui';

import { Disk, Emby } from './videos';
import { XiaoyaFolder, XiaoyaSearch } from './xiaoya';

const XIAOYA = '/private-library?source=xiaoya';

const PLACES = [
  { value: 'openlist', label: '我的硬碟', flag: 'OPENLIST_ENABLED' },
  { value: 'emby', label: 'Emby', flag: 'EMBY_ENABLED' },
  { value: 'xiaoya', label: '小雅', flag: 'XIAOYA_ENABLED' },
];

export default function PrivateLibraryPage() {
  const { features } = useSite();
  const params = useSearchParams();
  // 接了哪幾種只有瀏覽器裡的設定知道，第一次畫面先放骨架
  const [places, setPlaces] = useState<typeof PLACES>();
  useEffect(
    () => setPlaces(PLACES.filter(({ flag }) => window.RUNTIME_CONFIG?.[flag])),
    []
  );

  // 多台 Emby 時寫成 emby:代號
  const [asked, ...rest] = (params.get('source') ?? '').split(':');
  const place = (places?.find(({ value }) => value === asked) ?? places?.[0])
    ?.value;
  const keyword = params.get('q');

  if (place === 'xiaoya' && keyword !== null) {
    return (
      <PageLayout
        className='ui-fb'
        title='在小雅裡找'
        back={XIAOYA}
        find={null}
      >
        <XiaoyaSearch keyword={keyword} />
      </PageLayout>
    );
  }

  const notSet = !features.library || places?.length === 0;
  let body: ReactNode = <Skel count={18} />;
  if (notSet) body = <NotSet />;
  else if (place === 'openlist') body = <Disk />;
  else if (place === 'emby') body = <Emby picked={rest.join(':')} />;
  else if (place === 'xiaoya') {
    body = <XiaoyaFolder path={params.get('path') || '/'} />;
  }

  return (
    <PageLayout
      className='ui-fb'
      title='私人影庫'
      {...(place === 'xiaoya' && {
        find: `${XIAOYA}&q=`,
        placeholder: '在小雅裡找片',
      })}
      zone={
        <Zone
          title='私人影庫'
          tabs={
            !notSet &&
            places &&
            places.length > 1 && (
              <Tabs
                className='ui-ztabs'
                label='影片放在哪裡'
                value={place ?? null}
                items={places.map(({ value, label }) => ({
                  value,
                  label,
                  href: `/private-library?source=${value}`,
                }))}
              />
            )
          }
          right={
            !notSet && (
              <Btn icon={MessageSquarePlus} href='/movie-request'>
                求片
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

function NotSet() {
  const { features } = useSite();
  return (
    <div className='ui-fb-n'>
      <Empty
        icon={FolderOpen}
        title='還沒接上你的影片'
        acts={!features.admin && <Btn href='/'>回首頁找片</Btn>}
      >
        自己硬碟、Emby 或小雅裡的影片，接上後會用海報排在這裡，全家都能看。
        {features.admin ? '選一個來設定就好。' : '要由站長來設定。'}
      </Empty>
      {features.admin && (
        <List>
          <Li
            icon={HardDrive}
            name='接我的硬碟'
            sub='影片放在電腦、NAS 或網盤，透過 OpenList 讀取'
            href='/admin?s=openlist'
          />
          <Li
            icon={Server}
            name='接 Emby'
            sub='已經有 Emby，填網址和帳號就能用'
            href='/admin?s=emby'
          />
          <Li
            icon={Folder}
            name='接小雅'
            sub='已經架好小雅，填網址就能用'
            href='/admin?s=xiaoya'
          />
        </List>
      )}
    </div>
  );
}
