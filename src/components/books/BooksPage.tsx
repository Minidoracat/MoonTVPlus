'use client';

import { Lock, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ComponentProps, useEffect, useState } from 'react';

import '@/styles/ui/books.css';

import PageLayout, { Zone } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Empty, Tabs } from '@/components/ui';

import { getJson } from './use-books';

const TABS = [
  { value: 'find', label: '找書', href: '/books' },
  { value: 'shelf', label: '書架', href: '/books/shelf' },
  { value: 'history', label: '紀錄', href: '/books/history' },
] as const;

/** 電子書每一頁的外框。tab 給了就是有分頁的那三頁 */
export default function BooksPage({
  tab,
  children,
  ...rest
}: Omit<ComponentProps<typeof PageLayout>, 'title'> & {
  title?: string;
  tab?: (typeof TABS)[number]['value'];
}) {
  const router = useRouter();
  const { features } = useSite();
  const closed = !features.books;
  const [locked, setLocked] = useState(false);

  // 整站沒開電子書，和這個帳號沒有開放，從網站設定看都是關的：問一次才分得出來
  useEffect(() => {
    if (!closed) return;
    getJson('/api/books/sources')
      .then(() => router.replace('/'))
      .catch((error: Error) => {
        if (error.message.endsWith('403')) setLocked(true);
        else router.replace('/');
      });
  }, [closed, router]);

  if (closed) {
    return (
      <PageLayout title='電子書'>
        {locked && (
          <Empty
            icon={Lock}
            title='這個帳號還不能看電子書'
            acts={
              <>
                <Btn icon={RefreshCw} onClick={() => window.location.reload()}>
                  重新整理
                </Btn>
                <Btn href='/'>回首頁</Btn>
              </>
            }
          >
            請管理網站的人幫這個帳號打開電子書，開好後重新整理就能用。
          </Empty>
        )}
      </PageLayout>
    );
  }

  return (
    <PageLayout
      title='電子書'
      find='/books/search'
      placeholder='找書名或作者'
      zone={
        tab && (
          <Zone
            title='電子書'
            tabs={<Tabs label='電子書' value={tab} items={[...TABS]} />}
          />
        )
      }
      {...rest}
    >
      {children}
    </PageLayout>
  );
}
