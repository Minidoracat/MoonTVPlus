'use client';

import { RefreshCw } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import '@/styles/ui/update.css';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import { Btn } from '@/components/ui';

import { OwnerUpdate } from './OwnerUpdate';

const CHECK_GAP = 10 * 60 * 1000;
/** 播放、直播、閱讀和電視的頁面不跳提醒，離開後才說 */
const QUIET = /(play|live|read)$|^\/tv(\/|$)/;

const videoPlaying = () =>
  Array.from(document.querySelectorAll('video')).some((video) => !video.paused);

/** 瀏覽器先存好離線頁，連不上網站時才有說明可看。等頁面忙完才做 */
const saveOfflinePage = (build: string) => {
  if (!('serviceWorker' in navigator)) return undefined;
  const save = async () => {
    try {
      // 選項要和下載、推播那兩處一樣，才會是同一個 service worker
      await navigator.serviceWorker.register('/push-sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      const { active } = await navigator.serviceWorker.ready;
      active?.postMessage({ type: 'SAVE_OFFLINE_PAGE', build });
    } catch {
      // 瀏覽器不給存就沒有離線頁，其他照常
    }
  };
  const whenIdle = () => {
    // Safari 沒有 requestIdleCallback
    if (window.requestIdleCallback) window.requestIdleCallback(save);
    else window.setTimeout(save, 3000);
  };
  if (document.readyState === 'complete') {
    whenIdle();
    return undefined;
  }
  window.addEventListener('load', whenIdle, { once: true });
  return () => window.removeEventListener('load', whenIdle);
};

/**
 * 網站換新版時提醒重新整理：每個人都看得到、不擋畫面、可以關。
 * build 是畫這一頁時伺服器的部署代號，和現在的不同就是換版了。
 */
export function UpdateNotice({ build }: { build: string }) {
  const pathname = usePathname();
  const [loaded] = useState(build);
  // 每查一次就換一個物件，上次因為在播影片沒跳的，這次會重新判斷
  const [latest, setLatest] = useState({ build });
  const [skipped, setSkipped] = useState('');
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState(false);

  useEffect(() => saveOfflinePage(loaded), [loaded]);

  useEffect(() => {
    let checked = Date.now();
    const check = () => {
      if (
        document.visibilityState !== 'visible' ||
        Date.now() - checked < CHECK_GAP
      ) {
        return;
      }
      checked = Date.now();
      fetch('/api/server-config')
        .then((response) => response.json())
        .then(({ Build }) => Build && setLatest({ build: Build }))
        .catch(() => undefined);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  useEffect(() => {
    setOpen(
      latest.build !== loaded &&
        latest.build !== skipped &&
        !QUIET.test(pathname) &&
        !videoPlaying()
    );
  }, [latest, loaded, skipped, pathname]);

  useEffect(() => {
    setOwner(
      pathname === '/' && getAuthInfoFromBrowserCookie()?.role === 'owner'
    );
  }, [pathname]);

  return (
    <>
      {open && (
        <div className='ui ui-yb-up' role='status'>
          <p>
            <b>網站換新版了</b>
            <span>重新整理就會更新，看到哪裡都還在。</span>
          </p>
          <div>
            <Btn onClick={() => setSkipped(latest.build)}>晚點再說</Btn>
            <Btn
              kind='p'
              icon={RefreshCw}
              onClick={() => window.location.reload()}
            >
              重新整理
            </Btn>
          </div>
        </div>
      )}
      {owner && <OwnerUpdate />}
    </>
  );
}
