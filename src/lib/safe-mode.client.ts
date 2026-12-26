import { getAuthInfoFromBrowserCookie } from './auth';
import type { MangaAdultView } from './manga.types';
import {
  MANGA_BROWSE_STATE_KEY,
  MANGA_SEARCH_STATE_KEY,
} from './manga-browse-state';

/** 根版面寫好的：這個帳號看不看得到成人內容，漫畫和影片同一個。伺服器端或沒寫時一律 none */
export function currentAdultView(): MangaAdultView {
  if (typeof window === 'undefined') return 'none';
  const view = window.RUNTIME_CONFIG?.ADULT_VIEW;
  return view === 'shown' || view === 'hidden' ? view : 'none';
}

/** 直接打開成人影片的網址、伺服器不給看時要說的話 */
export const adultBlockedNotice = () =>
  currentAdultView() === 'hidden'
    ? {
        title: '這部片在安全模式下不顯示',
        text: '到「帳號」頁關掉安全模式就看得到。',
      }
    : { title: '這部片沒有開放', text: '想看的話請站長開放。' };

/** 放在瀏覽器裡的影片清單，名稱要加這一段：換帳號、開關安全模式之後，看得到的不一樣 */
export const viewerKey = () =>
  `${getAuthInfoFromBrowserCookie()?.username ?? ''}_${currentAdultView()}`;

/** 影片搜尋結果的暫存。搜尋頁找好的，播放頁和電視版直接拿來用 */
export const searchCacheKey = (query: string, suffix = '') =>
  `search_cache_${viewerKey()}_${query.trim()}${suffix}`;

/** 存到帳號上，所有裝置一起生效。存好之後要重新載入整頁，畫面上的清單才會換 */
export async function saveSafeMode(enabled: boolean) {
  const response = await fetch('/api/user/safe-mode', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // 暫存的清單可能還有該藏起來的漫畫
  sessionStorage.removeItem(MANGA_BROWSE_STATE_KEY);
  sessionStorage.removeItem(MANGA_SEARCH_STATE_KEY);
}
