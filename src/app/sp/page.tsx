import { cookies } from 'next/headers';

import { getConfig } from '@/lib/config';
import { SPECIAL_SOURCE_COOKIE } from '@/lib/special-source.client';

import SpecialSourcePanel from './SpecialSourcePanel';

export const dynamic = 'force-dynamic';

/** 特殊來源的說明和開關。誰都能自己打開，只對自己這台裝置有效 */
export default async function SpecialPage() {
  const config = await getConfig();
  return (
    <SpecialSourcePanel
      initialEnabled={cookies().get(SPECIAL_SOURCE_COOKIE)?.value === '1'}
      count={(config.SpecialSourceApis || []).length}
    />
  );
}
