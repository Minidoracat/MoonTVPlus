'use client';

import { useState } from 'react';

import { saveSafeMode } from '@/lib/safe-mode.client';

import { useSite } from '@/components/SiteProvider';
import { confirmBox, Sw, toast } from '@/components/ui';

/** 安全模式，影片和漫畫一起。站長沒開放成人內容的人看不到這一列。首頁和帳號頁都有 */
export function SafeModeRow({ sub }: { sub?: string }) {
  const { safeMode } = useSite();
  const [busy, setBusy] = useState(false);
  if (safeMode === undefined) return null;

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
      sub={sub}
      checked={safeMode}
      disabled={busy}
      onChange={change}
    />
  );
}
