'use client';

import { House, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { isTVPathname } from '@/lib/tv-mode';

import { Btn } from '@/components/ui';

import { Saved } from './Saved';
import { safePath } from '../login/entry';
import { BackBtn, EntryFrame } from '../login/frame';

/**
 * 連不上網站時，public/push-sw.js 會帶著 ?from=原本要去的網址轉來這裡。
 * 這一頁先存在瀏覽器裡，換頁一律整頁重開，才會重新試著連網站。
 */
function Offline() {
  const from = useSearchParams().get('from');
  const go = (target: string) => window.location.assign(target);
  return (
    <EntryFrame
      title='連不上網站'
      sub='可能是這台裝置沒有網路，或家裡的主機沒開。'
    >
      <ol className='ui-yb-ol'>
        <li>看 Wi-Fi 或行動網路有沒有打開。</li>
        <li>別的網站打得開，只有這裡不行，請站長看一下主機。</li>
      </ol>
      <div className='ui-yb-a ui-two'>
        <Btn kind='p' icon={RefreshCw} onClick={() => go(safePath(from))}>
          再試一次
        </Btn>
        <Btn
          icon={House}
          onClick={() => go(isTVPathname(from ?? '') ? '/tv' : '/')}
        >
          回首頁
        </Btn>
        <BackBtn />
      </div>
      <Saved />
    </EntryFrame>
  );
}

export default function OfflinePage() {
  return (
    <Suspense>
      <Offline />
    </Suspense>
  );
}
