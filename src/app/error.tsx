'use client';

import { House, RefreshCw } from 'lucide-react';

import { Btn } from '@/components/ui';

import { BackBtn, EntryFrame } from './login/frame';

/** 頁面畫到一半壞了。換版後常是舊程式抓不到，所以整頁重開，不只重畫這一塊 */
export default function ErrorPage() {
  return (
    <EntryFrame
      title='這一頁出了問題'
      sub='不是你按錯。看到哪裡都有存好，再試一次通常就會好。'
    >
      <div className='ui-yb-a ui-two'>
        <Btn kind='p' icon={RefreshCw} onClick={() => window.location.reload()}>
          再試一次
        </Btn>
        <Btn icon={House} onClick={() => window.location.assign('/')}>
          回首頁
        </Btn>
        <BackBtn />
      </div>
      <p className='ui-dim'>一直這樣，請跟站長說你剛剛按了什麼。</p>
    </EntryFrame>
  );
}
