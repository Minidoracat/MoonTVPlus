'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import '@/styles/ui/manga.css';

import { MangaSafeModeRetry } from '@/components/manga/MangaSafeMode';
import PageLayout, { Zone } from '@/components/PageLayout';
import { Tabs } from '@/components/ui';

const TABS = [
  { value: '/manga', label: '推薦' },
  { value: '/manga/shelf', label: '書架' },
  { value: '/manga/history', label: '紀錄' },
].map((tab) => ({ ...tab, href: tab.value }));

/** 推薦、書架、紀錄、搜尋共用的外框；路由的 loading 也用這個，換頁時標題和分頁不會閃掉 */
export default function MangaFrame({
  title = '找漫畫',
  back = '/manga',
  right,
  children,
}: {
  /** 搜尋頁的標題和返回：看某個作者時會換 */
  title?: string;
  back?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === '/manga/search') {
    return (
      <PageLayout className='ui-mg' title={title} back={back} find={null}>
        {children}
      </PageLayout>
    );
  }
  return (
    <PageLayout
      className='ui-mg'
      title='漫畫'
      find='/manga/search'
      placeholder='找漫畫'
      zone={
        <Zone
          title='漫畫'
          tabs={<Tabs label='漫畫' items={TABS} value={pathname} />}
          right={right}
        />
      }
    >
      {children}
      <MangaSafeModeRetry />
    </PageLayout>
  );
}
