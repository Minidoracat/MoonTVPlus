import type { ReactNode } from 'react';

import '@/styles/ui/film.css';
import '@/styles/ui/manga.css';

import MangaLoadingStatus from '@/components/manga/MangaLoadingStatus';
import PageLayout from '@/components/PageLayout';
import { Btn } from '@/components/ui';

/** 介紹頁的外框。標題不寫書名：安全模式擋下時不能露出來 */
export default function MangaDetailFrame({
  back = '/manga',
  children,
}: {
  back?: string;
  children: ReactNode;
}) {
  return (
    <PageLayout
      className='ui-mg'
      title='漫畫介紹'
      back={back}
      zone={null}
      find='/manga/search'
      placeholder='找漫畫'
    >
      {children}
    </PageLayout>
  );
}

/** 位置和真的介紹頁一樣，資料到了不會整塊跳動 */
export const MangaDetailSkeleton = () => (
  <div className='ui-fa-dt' aria-busy>
    <div className='ui-fa-po ui-sk'>
      <span className='ui-im ui-p' />
    </div>
    <div className='ui-fa-hd ui-fa-ln' aria-hidden>
      <span className='ui-sk' />
      <span className='ui-sk' />
      <span className='ui-sk' />
    </div>
    <div className='ui-fa-rs'>
      <MangaLoadingStatus
        label='正在讀取漫畫介紹'
        acts={<Btn href='/manga'>回推薦看別部</Btn>}
      />
    </div>
  </div>
);
