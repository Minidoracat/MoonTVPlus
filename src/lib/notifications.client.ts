import { useSyncExternalStore } from 'react';

/** 沒看過的通知有幾則；頂欄、帳號頁讀同一份 */
let unread = 0;
const listeners = new Set<() => void>();

const setUnread = (count: number) => {
  unread = count;
  listeners.forEach((listener) => listener());
};

export const refreshUnread = async () => {
  try {
    const response = await fetch('/api/notifications');
    if (response.ok) setUnread((await response.json()).unreadCount || 0);
  } catch {
    // 只是紅點，連不上就維持原樣；通知頁自己會說明載入失敗
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useUnread = () =>
  useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0
  );
