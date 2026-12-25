'use client';

import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';

import { applyAppearance, useAppearance } from '@/lib/appearance';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  pullSettings,
  settingsBackupMode,
} from '@/lib/local-settings-cloud.client';
import { refreshUnread } from '@/lib/notifications.client';

import { getPalette } from '@/styles/palettes';

/** 換頁也要一直在的小事，整個網站只有一份 */
export function RootJobs() {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const { palette } = useAppearance();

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
    if (settingsBackupMode() === 'auto') void pullSettings(true);
    window.addEventListener('notificationsUpdated', refreshUnread);
    return () =>
      window.removeEventListener('notificationsUpdated', refreshUnread);
  }, []);

  return null;
}
