'use client';

import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';

import { applyAppearance, useAppearance } from '@/lib/appearance';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  settingsBackupMode,
  syncSettings,
} from '@/lib/local-settings-cloud.client';
import { refreshUnread } from '@/lib/notifications.client';

import { getPalette } from '@/styles/palettes';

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
 * 換頁也要一直在的小事，整個網站只有一份。
 * build 是這次部署的代號，離線頁照它分版本。
 */
export function RootJobs({ build }: { build: string }) {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const { palette } = useAppearance();

  useEffect(() => saveOfflinePage(build), [build]);

  // 手機狀態列跟頂欄同色；Next 換頁會重寫 <head>，所以每次換頁都補
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    const tokens = getPalette(palette);
    meta.content = (resolvedTheme === 'dark' ? tokens.dark : tokens.light).bgTop;
  }, [palette, pathname, resolvedTheme]);

  // 進出電視版時重套一次：電視版不放大字
  const isTv = pathname.startsWith('/tv');
  useEffect(applyAppearance, [isTv]);

  useEffect(() => {
    if (!getAuthInfoFromBrowserCookie()) return undefined;
    void refreshUnread();
    if (settingsBackupMode() === 'auto') void syncSettings();
    window.addEventListener('notificationsUpdated', refreshUnread);
    return () =>
      window.removeEventListener('notificationsUpdated', refreshUnread);
  }, []);

  return null;
}
