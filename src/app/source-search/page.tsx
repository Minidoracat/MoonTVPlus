import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';

import { SPECIAL_SOURCE_COOKIE } from '@/lib/special-source.client';

import SourceSearchClient from './SourceSearchClient';

export const dynamic = 'force-dynamic';

export default function SourceSearchPage({
  searchParams,
}: {
  searchParams: { special?: string | string[] };
}) {
  // 和 /under 一樣：這台裝置沒打開特殊來源，特殊版就等於不存在
  if (
    [searchParams.special].flat().includes('1') &&
    cookies().get(SPECIAL_SOURCE_COOKIE)?.value !== '1'
  ) {
    notFound();
  }
  return <SourceSearchClient />;
}
