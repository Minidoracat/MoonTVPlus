import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import '@/styles/ui/sys.css';

import { isSpecialSourceOpen } from '@/lib/special-source.server';

import { SearchPageClient } from '@/components/SearchPageClient';

export const dynamic = 'force-dynamic';

/**
 * /under 特殊源专属入口。
 * 复用搜索页，仅把 searchBase 换成 /under；源的双向隔离由
 * getAvailableApiSites(user, specialOnly) 在服务端完成。
 */
export default async function UnderPage() {
  // 本机开关（在 /sp 切换）没开、或帳號看不到成人內容時，这个入口等于不存在
  if (!(await isSpecialSourceOpen())) notFound();

  return (
    <Suspense>
      <SearchPageClient searchBase='/under' />
    </Suspense>
  );
}
