'use client';

import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { onMusicWanted } from '@/lib/music/actions';

import { useSite } from '../SiteProvider';
import { toast } from '../ui';

const MusicPlayer = dynamic(
  () =>
    import('./player/MusicPlayer').catch(() => {
      // 網站剛更新過，舊檔案沒了。根層不能丟錯，整個網站會一起不見
      toast('播放器沒有載入，重新整理再試一次', { bad: true });
      return { default: () => null };
    }),
  { ssr: false }
);

/**
 * 音樂播放器掛在整個網站的最外層，換頁不會停。
 * 進音樂頁、或上次有歌沒關掉才載入；沒用音樂的人不會多下載。
 */
export function MusicHost() {
  const { music } = useSite().features;
  const pathname = usePathname();
  const router = useRouter();
  const [wanted, setWanted] = useState(false);

  useEffect(() => onMusicWanted(() => setWanted(true)), []);
  useEffect(() => {
    const inMusic = /^\/music(\/|$)/.test(pathname);
    if (!music) {
      if (inMusic) router.replace('/');
      return;
    }
    // 電視版沒有小播放列
    const waiting =
      !pathname.startsWith('/tv') &&
      localStorage.getItem('musicDock') &&
      getAuthInfoFromBrowserCookie();
    if (inMusic || waiting) setWanted(true);
  }, [music, pathname, router]);

  return music && wanted ? <MusicPlayer /> : null;
}
