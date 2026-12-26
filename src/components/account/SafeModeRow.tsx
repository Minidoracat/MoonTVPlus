'use client';

import { useEffect, useState } from 'react';

import type { MangaAdultView } from '@/lib/manga.types';
import { currentAdultView, saveSafeMode } from '@/lib/safe-mode.client';

import { confirmBox, Sw, toast } from '@/components/ui';

/** 安全模式，影片和漫畫一起。站長沒開放成人內容的人看不到這一列 */
export function SafeModeRow() {
  // 掛載前不知道，先不畫
  const [view, setView] = useState<MangaAdultView>('none');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // 只存在這台裝置的模式沒有帳號可以記，不給開關
    if (window.RUNTIME_CONFIG?.STORAGE_TYPE !== 'localstorage') {
      setView(currentAdultView());
    }
  }, []);
  if (view === 'none') return null;

  const change = async (enabled: boolean) => {
    if (
      !enabled &&
      !(await confirmBox({
        title: '關掉安全模式？',
        text: '藏起來的影片和漫畫會重新出現在搜尋、時刻表、推薦、收藏、書架和紀錄裡。',
        yes: '關掉安全模式',
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      await saveSafeMode(enabled);
      window.location.reload();
    } catch {
      setBusy(false);
      toast(
        `安全模式${enabled ? '打不開' : '關不掉'}，連不上伺服器，請再試一次`,
        { bad: true }
      );
    }
  };

  return (
    <Sw
      name='安全模式'
      sub='有人在旁邊時打開，部分影片和漫畫會先藏起來'
      checked={view === 'hidden'}
      disabled={busy}
      onChange={change}
    />
  );
}
