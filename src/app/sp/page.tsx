import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';

import { getConfig } from '@/lib/config';
import { SPECIAL_SOURCE_COOKIE } from '@/lib/special-source.client';
import { seesSpecialSource } from '@/lib/special-source.server';

import SpecialSourcePanel from './SpecialSourcePanel';

export const dynamic = 'force-dynamic';

/** 特殊來源的說明和開關。看得到成人內容的人才進得來，只對自己這台裝置有效 */
export default async function SpecialPage() {
  if (!(await seesSpecialSource())) notFound();
  const config = await getConfig();
  return (
    <SpecialSourcePanel
      initialEnabled={cookies().get(SPECIAL_SOURCE_COOKIE)?.value === '1'}
      count={(config.SpecialSourceApis || []).length}
    />
  );
}
