'use client';

import { Download } from 'lucide-react';
import { usePathname } from 'next/navigation';

import '@/styles/ui/download-bubble.css';

import { Btn } from '@/components/ui';

import { useDownload } from '@/contexts/DownloadContext';

/** 這些頁不出現：下載頁自己就看得到，短劇是整個畫面，電視版沒有下載 */
const HIDDEN = /^\/(downloads|duanju\/play|tv|login)(\/|$)/;

/** 右下角的下載進度，按了去下載頁。沒有在下載的就不出現 */
export function DownloadBubble() {
  const pathname = usePathname();
  const { tasks } = useDownload();
  const left = tasks.filter((task) => task.status !== 'done');
  if (!left.length || HIDDEN.test(pathname)) return null;

  const paused = left.every((task) => task.status === 'pause');
  return (
    <div className='ui'>
      <Btn kind='p' icon={Download} href='/downloads' className='ui-dl-bub'>
        <span>
          {paused ? '下載暫停' : '下載中'}{' '}
          <span className='ui-num'>{left.length}</span> 集
        </span>
      </Btn>
    </div>
  );
}
