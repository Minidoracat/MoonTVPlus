'use client';

import { House, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  isSpecialSourceEnabledOnDevice,
  setSpecialSourceEnabledOnDevice,
  SPECIAL_SOURCE_PATH,
} from '@/lib/special-source.client';

import { Btn, List, Sw } from '@/components/ui';

import { EntryFrame } from '../login/frame';

/**
 * 特殊來源的開關（/sp）。
 * 只寫這台裝置的 cookie，不影響別人。誰進得來由 page.tsx 決定。
 */
export default function SpecialSourcePanel({
  initialEnabled,
  count,
}: {
  initialEnabled: boolean;
  /** 站長標記了幾個 */
  count: number;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);

  // cookie 才是真的：伺服器給的那份可能是路由快取裡的舊值
  useEffect(() => {
    setEnabled(isSpecialSourceEnabledOnDevice());
  }, [initialEnabled]);

  const toggle = (next: boolean) => {
    setSpecialSourceEnabledOnDevice(next);
    setEnabled(next);
    router.refresh();
  };

  return (
    <EntryFrame
      title='特殊來源'
      sub='只改這台裝置的這個瀏覽器，別人的裝置不會變。'
    >
      <List>
        <Sw
          name='在這台裝置使用'
          sub={
            enabled
              ? count
                ? `站長標記了 ${count} 個來源`
                : '站長還沒標記任何來源，現在搜尋不到東西'
              : '打開後才能搜尋這些來源'
          }
          checked={enabled}
          onChange={toggle}
        />
      </List>
      <div className='ui-yb-a'>
        {enabled && (
          <Btn kind='p' wide icon={Search} href={SPECIAL_SOURCE_PATH}>
            搜尋特殊來源
          </Btn>
        )}
        <Btn wide icon={House} href='/'>
          回首頁
        </Btn>
      </div>
      <ul className='ui-yb-ul'>
        <li>平常的搜尋和首頁不會出現這些來源。</li>
        <li>TVBox、電視版和電視 App 一律看不到，開了也一樣。</li>
      </ul>
    </EntryFrame>
  );
}
