'use client';

import { createContext, ReactNode, useContext } from 'react';

/** 站台開了哪些功能、這個人能不能用。伺服器算好，第一次畫就是對的 */
export interface SiteFeatures {
  live: boolean;
  webLive: boolean;
  library: boolean;
  recommend: boolean;
  custom: boolean;
  manga: boolean;
  books: boolean;
  music: boolean;
  ai: boolean;
  request: boolean;
  tv: boolean;
  admin: boolean;
}

interface Site {
  siteName: string;
  announcement?: string;
  announcementDisplayMode?: 'once' | 'every';
  tmdbApiKey?: string;
  features: Partial<SiteFeatures>;
}

const SiteContext = createContext<Site>({
  siteName: 'MoonTVPlus',
  announcement:
    '本网站仅提供影视信息搜索服务，所有内容均来自第三方网站。本站不存储任何视频资源，不对任何内容的准确性、合法性、完整性负责。',
  announcementDisplayMode: 'once',
  tmdbApiKey: '',
  features: {},
});

export const useSite = () => useContext(SiteContext);

export function SiteProvider({
  children,
  ...site
}: Site & { children: ReactNode }) {
  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>;
}
