'use client';

import { useEffect, useState } from 'react';

declare global {
  interface Window {
    MoonTVLocalRemote?: { getRemoteUrl?: () => string };
    __MOONTV_LOCAL_REMOTE_URL?: string;
  }
}

/**
 * 手機掃哪個網址當遙控器。電視 App 會給同一個 Wi-Fi 用的網址（lan）；
 * 用瀏覽器開的電視沒有，就用帳號裡的「手機當遙控器」，手機要登入同一個帳號。
 */
export const usePhoneRemote = () => {
  const [remote, setRemote] = useState({ url: '', lan: false });
  useEffect(() => {
    const read = () => {
      const lan =
        window.MoonTVLocalRemote?.getRemoteUrl?.() ||
        window.__MOONTV_LOCAL_REMOTE_URL ||
        localStorage.getItem('moontv_local_remote_url');
      const url = lan || `${window.location.origin}/account/tv/remote`;
      setRemote((now) => (now.url === url ? now : { url, lan: Boolean(lan) }));
    };
    read();
    // App 可能比網頁晚準備好，也可能中途換網址
    const timer = window.setInterval(read, 1500);
    window.addEventListener('moontv:local-remote-info', read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('moontv:local-remote-info', read);
    };
  }, []);
  return remote;
};
