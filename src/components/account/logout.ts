import { clearAuthCookie } from '@/lib/auth';

/** 登出這台。連不上伺服器也把這台的登入拿掉，不然看起來登出了其實沒有 */
export const logout = async () => {
  try {
    await fetch('/api/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    clearAuthCookie();
  }
  window.location.href = '/';
};
