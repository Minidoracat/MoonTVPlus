'use client';

import { FileQuestion, House, Search } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { playHref, recordProgress, recordTarget } from '@/lib/play-link';
import { isTVPathname } from '@/lib/tv-mode';
import { usePlayRecords } from '@/hooks/useMine';

import PageLayout from '@/components/PageLayout';
import { Btn, Empty, Rail, Resume, Sec } from '@/components/ui';

import { BackBtn } from './login/frame';

/** 接著看：網址錯了，也許就是想回來看這幾部 */
function Watching() {
  const records = usePlayRecords();
  if (!records?.length) return null;
  return (
    <Sec title='接著看' more='/mine'>
      <Rail>
        {records.slice(0, 5).map(({ key, ...record }) => {
          const { episode, left, progress } = recordProgress(record);
          return (
            <Resume
              key={key}
              href={playHref(recordTarget(key, record))}
              name={record.title}
              src={record.cover}
              meta={left}
              flag={episode}
              progress={progress}
            />
          );
        })}
      </Rail>
    </Sec>
  );
}

export default function NotFound() {
  const tv = isTVPathname(usePathname());
  const [member, setMember] = useState(false);
  useEffect(() => setMember(Boolean(getAuthInfoFromBrowserCookie())), []);
  return (
    // 這一頁不屬於底部的任何一格，不讓任何一格亮起來
    <PageLayout active='account' nav={tv ? 'none' : undefined}>
      <div className='ui-yb-nf ui-two'>
        <Empty
          icon={FileQuestion}
          title='找不到這一頁'
          acts={
            <>
              <Btn kind='p' icon={House} href={tv ? '/tv' : '/'}>
                回首頁
              </Btn>
              <Btn icon={Search} href={tv ? '/tv/search' : '/search'}>
                去搜尋
              </Btn>
              <BackBtn fallback={tv ? '/tv' : '/'} />
            </>
          }
        >
          網址可能打錯了，或是這部片已經拿掉。想找片，用片名搜尋最快。
        </Empty>
        {member && !tv && <Watching />}
      </div>
    </PageLayout>
  );
}
