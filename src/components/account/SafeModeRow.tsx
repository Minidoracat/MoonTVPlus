'use client';

import { useEffect, useState } from 'react';

import { currentMangaAdultView } from '@/lib/db.client';
import type { MangaAdultView } from '@/lib/manga.types';
import {
  MANGA_BROWSE_STATE_KEY,
  MANGA_SEARCH_STATE_KEY,
} from '@/lib/manga-browse-state';

import { confirmBox, Sw, toast } from '@/components/ui';

/** 漫畫安全模式。站長沒開放成人漫畫的人看不到這一列 */
export function SafeModeRow() {
  // 掛載前不知道，先不畫
  const [view, setView] = useState<MangaAdultView>('none');
  const [busy, setBusy] = useState(false);
  useEffect(() => setView(currentMangaAdultView()), []);
  if (view === 'none') return null;

  const change = async (enabled: boolean) => {
    if (
      !enabled &&
      !(await confirmBox({
        title: '關掉漫畫安全模式？',
        text: '藏起來的漫畫會重新出現在推薦、搜尋、書架和閱讀紀錄裡。',
        yes: '關掉安全模式',
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/manga/safe-mode', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // 暫存的清單可能還有該藏起來的漫畫，一起清掉再重新載入
      sessionStorage.removeItem(MANGA_BROWSE_STATE_KEY);
      sessionStorage.removeItem(MANGA_SEARCH_STATE_KEY);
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
      name='漫畫安全模式'
      sub='有人在旁邊時打開，部分漫畫會先藏起來'
      checked={view === 'hidden'}
      disabled={busy}
      onChange={change}
    />
  );
}
