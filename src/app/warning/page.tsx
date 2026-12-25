'use client';

import { RefreshCw } from 'lucide-react';

import { Btn } from '@/components/ui';

import { EntryFrame } from '../login/frame';

export default function WarningPage() {
  return (
    <EntryFrame
      title='先設好密碼，網站才會打開'
      sub='現在沒有密碼，任何人拿到網址都能進來，所以先停在這裡。'
    >
      <div>
        <h2>站長請這樣做</h2>
        <ol className='ui-yb-ol'>
          <li>打開主機上這個網站的環境變數設定。</li>
          <li>
            加一行 <code translate='no'>PASSWORD=你的密碼</code>
          </li>
          <li>重新啟動網站，再回來按下面的按鈕。</li>
        </ol>
      </div>
      <Btn
        kind='p'
        icon={RefreshCw}
        wide
        // 這一頁不用密碼也打得開，重新整理會留在原地，所以回首頁讓網站重新檢查
        onClick={() => window.location.assign('/')}
      >
        設好了，重新整理
      </Btn>
      <div>
        <h3>沒有密碼會怎樣</h3>
        <ul className='ui-yb-ul'>
          <li>陌生人看得到內容，還可能到處傳</li>
          <li>主機被別人占用，家裡看片會卡</li>
          <li>可能收到版權方的法律通知</li>
          <li>主機商可能把服務停掉</li>
        </ul>
      </div>
    </EntryFrame>
  );
}
