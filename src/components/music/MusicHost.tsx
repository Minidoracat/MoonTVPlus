'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ComponentType, useCallback, useEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { dropWaiting, onMusicWanted } from '@/lib/music/actions';

import { useSite } from '../SiteProvider';
import { toast } from '../ui';

/** 上次有歌沒關掉，小播放列要自己出現 */
const wasPlaying = () => {
  try {
    return localStorage.getItem('musicDock') === '1';
  } catch {
    // 瀏覽器不給存東西就當作沒有
    return false;
  }
};

/**
 * 音樂播放器掛在整個網站的最外層，換頁不會停。
 * 進音樂頁、或上次有歌沒關掉才載入；沒用音樂的人不會多下載。
 */
export function MusicHost() {
  const { music } = useSite().features;
  const pathname = usePathname();
  const router = useRouter();
  const [Player, setPlayer] = useState<ComponentType | null>(null);

  // 自己載，不用 next/dynamic：它失敗過就不再試，之後整個網站按播放都沒反應
  const load = useCallback(() => {
    import('./player/MusicPlayer').then(
      (file) => setPlayer(() => file.default),
      () => {
        // 網路斷了，或網站剛更新過、舊檔案沒了
        dropWaiting();
        toast('播放器沒有載入，重新整理再試一次', { bad: true });
      }
    );
  }, []);

  useEffect(() => onMusicWanted(load), [load]);
  useEffect(() => {
    const inMusic = /^\/music(\/|$)/.test(pathname);
    if (!music) {
      if (inMusic) router.replace('/');
      return;
    }
    // 電視版沒有小播放列
    const waiting =
      !pathname.startsWith('/tv') &&
      wasPlaying() &&
      getAuthInfoFromBrowserCookie();
    if (inMusic || waiting) load();
  }, [load, music, pathname, router]);

  return music && Player ? <Player /> : null;
}
