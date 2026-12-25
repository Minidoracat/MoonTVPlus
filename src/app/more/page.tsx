'use client';

import { Search } from 'lucide-react';

import '@/styles/ui/sys.css';

import PageLayout from '@/components/PageLayout';
import { type NavItem, BOTTOM, useNav } from '@/components/shell/nav';
import { Act, Li, List } from '@/components/ui';

const rows = (items: NavItem[]) =>
  items.map(({ key, href, icon, label, sub }) => (
    <Li key={key} href={href} icon={icon} name={label} sub={sub} />
  ));

/** 手機底部放不下的去處都在這裡；電腦的在左側選單 */
export default function MorePage() {
  const nav = useNav();
  const other = [...nav.other, nav.settings, ...(nav.admin ? [nav.admin] : [])];
  return (
    <PageLayout title='更多' className='ui-sa'>
      <div className='ui-tiles ui-sa-tiles'>
        {[...nav.read, ...nav.watch.filter((item) => !BOTTOM.includes(item))].map(
          ({ key, href, icon: Icon, label }) => (
            <Act key={key} href={href} className='ui-tile'>
              <Icon className='ui-ic' aria-hidden />
              {label}
            </Act>
          )
        )}
      </div>
      <Act href='/search' className='ui-sa-find ui-only-m'>
        <Search className='ui-ic' aria-hidden />
        <span>找影片、漫畫、書、音樂</span>
      </Act>
      <List title='我的'>{rows(nav.mine)}</List>
      <div className='ui-sa-cols'>
        <div>
          <List title='找片和一起看'>{rows(nav.find)}</List>
        </div>
        <div>
          {nav.browse.length > 0 && (
            <List title='還可以逛'>{rows(nav.browse)}</List>
          )}
          <List title='其他'>{rows(other)}</List>
        </div>
      </div>
    </PageLayout>
  );
}
