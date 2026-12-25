import { useState } from 'react';

export type ReaderTheme = 'site' | 'light' | 'sepia' | 'dark';
export type ReaderMode = 'paginated' | 'scrolled';

export interface ReaderSettings {
  fontSize: number;
  lineHeight: number;
  theme: ReaderTheme;
  mode: ReaderMode;
}

const SETTINGS_STORAGE_KEY = 'books_epub_reader_settings';
const DEFAULT_SETTINGS: ReaderSettings = {
  fontSize: 100,
  lineHeight: 1.7,
  theme: 'site',
  mode: 'paginated',
};

export function parseReaderSettings(raw: string | null): ReaderSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const { themePicked, ...saved } = JSON.parse(
      raw
    ) as Partial<ReaderSettings> & { themePicked?: boolean };
    const settings = { ...DEFAULT_SETTINGS, ...saved };
    // 舊版一打開書就把預設的 light 存起來，沒有記號就不算自己選的
    if (settings.theme === 'light' && !themePicked) settings.theme = 'site';
    return settings;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** 「跟網站」存成沒有記號的 light，退回舊版時也讀得懂 */
export const formatReaderSettings = (settings: ReaderSettings) =>
  JSON.stringify(
    settings.theme === 'site'
      ? { ...settings, theme: 'light' }
      : { ...settings, themePicked: true }
  );

/** 閱讀設定，記在這台裝置，換一本書也一樣 */
export function useReaderSettings() {
  const [settings, setSettings] = useState(() =>
    parseReaderSettings(localStorage.getItem(SETTINGS_STORAGE_KEY))
  );
  const change = (patch: Partial<ReaderSettings>) => {
    const next = { ...settings, ...patch };
    localStorage.setItem(SETTINGS_STORAGE_KEY, formatReaderSettings(next));
    setSettings(next);
  };
  return [settings, change] as const;
}
