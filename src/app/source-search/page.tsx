import { notFound } from 'next/navigation';

import { isSpecialSourceOpen } from '@/lib/special-source.server';

import SourceSearchClient from './SourceSearchClient';

export const dynamic = 'force-dynamic';

export default async function SourceSearchPage({
  searchParams,
}: {
  searchParams: { special?: string | string[] };
}) {
  // 和 /under 一樣：這台裝置沒打開特殊來源，特殊版就等於不存在
  if (
    [searchParams.special].flat().includes('1') &&
    !(await isSpecialSourceOpen())
  ) {
    notFound();
  }
  return <SourceSearchClient />;
}
