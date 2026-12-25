import { useEffect, useState } from 'react';

import { DEFAULT_PALETTE_ID, getPalette } from '@/styles/palettes';

import {
  lookOf,
  PALETTE_KEY,
  SIDEBAR_KEY,
  SIDEBAR_MIN_WIDTH,
  TEXT_SIZE_KEY,
} from './appearance-boot';

const CHANGE_EVENT = 'uiAppearanceChanged';

export type TextSize = 'm' | 'l' | 'xl';
export const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'm', label: '標準' },
  { value: 'l', label: '大' },
  { value: 'xl', label: '特大' },
];

export const readAppearance = () => {
  if (typeof window === 'undefined') {
    return { palette: DEFAULT_PALETTE_ID, size: 'm' as TextSize };
  }
  const size = localStorage.getItem(TEXT_SIZE_KEY);
  return {
    palette: getPalette(
      localStorage.getItem(PALETTE_KEY) || window.RUNTIME_CONFIG?.UI_PALETTE
    ).id,
    size: (size === 'l' || size === 'xl' ? size : 'm') as TextSize,
  };
};

/** 把存的選擇套到 <html>，並通知用到的元件 */
export const applyAppearance = () => {
  const { palette, size } = readAppearance();
  const { dataset } = document.documentElement;
  dataset.t = palette;
  Object.assign(dataset, lookOf(palette));
  if (size === 'm' || /^\/tv(\/|$)/.test(window.location.pathname)) {
    delete dataset.size;
  } else dataset.size = size;
  const sidebar = localStorage.getItem(SIDEBAR_KEY);
  const collapsed = sidebar
    ? sidebar === 'true'
    : size === 'xl' && window.innerWidth < SIDEBAR_MIN_WIDTH;
  if (collapsed) dataset.sidebarCollapsed = 'true';
  else delete dataset.sidebarCollapsed;
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const setPalette = (id: string) => {
  localStorage.setItem(PALETTE_KEY, getPalette(id).id);
  applyAppearance();
};

export const setTextSize = (size: TextSize) => {
  localStorage.setItem(TEXT_SIZE_KEY, size);
  applyAppearance();
};

export const setSidebarCollapsed = (collapsed: boolean) => {
  localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  applyAppearance();
};

/** 目前的配色和字的大小；別處改了會一起更新 */
export const useAppearance = () => {
  const [state, setState] = useState(() => ({
    palette: DEFAULT_PALETTE_ID,
    size: 'm' as TextSize,
  }));
  useEffect(() => {
    const sync = () => setState(readAppearance());
    sync();
    window.addEventListener(CHANGE_EVENT, sync);
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, []);
  return state;
};
