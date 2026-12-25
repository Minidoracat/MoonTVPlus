'use client';

import clsx from 'clsx';
import type { ReactNode } from 'react';

import '@/styles/ui/music.css';

import type { MusicSource } from '@/lib/music/types';

import PageLayout, { Zone } from '@/components/PageLayout';
import { Tabs } from '@/components/ui';

/** 音樂各頁的外框：頁首、三個分頁、右邊的「來源」 */
export default function MusicPage({
  tab,
  source,
  picker,
  title = '音樂',
  back,
  sub,
  children,
}: {
  /** 給了才有分頁 */
  tab?: 'rankings' | 'songlists' | 'my';
  /** 換分頁、去搜尋時帶著走，不用重選 */
  source?: MusicSource;
  picker?: ReactNode;
  title?: string;
  back?: string;
  /** 點進去的下一層 */
  sub?: boolean;
  children: ReactNode;
}) {
  const query = source ? `?source=${source}` : '';
  return (
    <PageLayout
      className={clsx('ui-mu', sub && 'ui-mu-sub')}
      title={title}
      back={back}
      find={`/music/search${query}`}
      placeholder='找歌、歌手、專輯'
      zone={
        tab ? (
          <Zone
            title='音樂'
            tabs={
              <Tabs
                label='音樂'
                value={tab}
                items={[
                  {
                    value: 'rankings',
                    label: '排行榜',
                    href: `/music/rankings${query}`,
                  },
                  {
                    value: 'songlists',
                    label: '歌單',
                    href: `/music/songlists${query}`,
                  },
                  { value: 'my', label: '我的', href: '/music/my-playlists' },
                ]}
              />
            }
            right={picker}
          />
        ) : null
      }
    >
      {children}
    </PageLayout>
  );
}
