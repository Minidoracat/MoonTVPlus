import { getAuthInfoFromBrowserCookie } from './auth';
import {
  type LocalSettingsPayload,
  LOCAL_SETTINGS_KEYS,
  LOCAL_SETTINGS_SYNC_LAST_PULL_KEY,
} from './local-settings-sync';

/** 從雲端換回設定之後發這個事件，開著的設定頁要重讀 */
export const SETTINGS_APPLIED_EVENT = 'moontv_local_settings_applied';
const LANGUAGE_KEY = 'interfaceTraditionalChinese';
const STORES = ['d1', 'postgres', 'turso', 'redis', 'upstash', 'kvrocks'];

/** 站長設的方式：off 不備份、manual 自己按、auto 自動 */
export const settingsBackupMode = (): 'off' | 'manual' | 'auto' => {
  const { STORAGE_TYPE, LOCAL_SETTINGS_SYNC_MODE: mode } =
    window.RUNTIME_CONFIG ?? {};
  return (mode === 'manual' || mode === 'auto') &&
    STORES.includes(STORAGE_TYPE) &&
    getAuthInfoFromBrowserCookie()?.username
    ? mode
    : 'off';
};

const applyPayload = (payload: LocalSettingsPayload) => {
  const language = localStorage.getItem(LANGUAGE_KEY);
  LOCAL_SETTINGS_KEYS.forEach((key) => {
    // 備份裡沒有的就是當時沒設過，回到預設
    if (key in payload.data) localStorage.setItem(key, payload.data[key]);
    else localStorage.removeItem(key);
  });
  localStorage.setItem(
    LOCAL_SETTINGS_SYNC_LAST_PULL_KEY,
    String(payload.updatedAt)
  );
  window.dispatchEvent(new CustomEvent(SETTINGS_APPLIED_EVENT));
  window.dispatchEvent(new CustomEvent('homeModulesUpdated'));
  window.dispatchEvent(
    new CustomEvent('liveAutoSpeedTestChanged', {
      detail: { enabled: localStorage.getItem('liveAutoSpeedTest') === 'true' },
    })
  );
  if (language !== localStorage.getItem(LANGUAGE_KEY)) {
    window.dispatchEvent(new CustomEvent('interfaceTraditionalChineseChanged'));
  }
};

/** onlyNewer：雲端比這台新才換（自動備份進站時用） */
export const pullSettings = async (
  onlyNewer = false
): Promise<'done' | 'empty' | 'fail'> => {
  try {
    const response = await fetch('/api/local-settings-sync', {
      cache: 'no-store',
    });
    if (!response.ok) return 'fail';
    const { payload, updatedAt } = await response.json();
    if (!payload || typeof payload.data !== 'object') return 'empty';
    const last = Number(localStorage.getItem(LOCAL_SETTINGS_SYNC_LAST_PULL_KEY));
    if (!onlyNewer || updatedAt > last) applyPayload(payload);
    return 'done';
  } catch {
    return 'fail';
  }
};

export const pushSettings = async (): Promise<'done' | 'same' | 'fail'> => {
  const data: Record<string, string> = {};
  LOCAL_SETTINGS_KEYS.forEach((key) => {
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  });
  const payload: LocalSettingsPayload = {
    version: 1,
    data,
    updatedAt: Date.now(),
  };
  try {
    const response = await fetch('/api/local-settings-sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
    });
    if (!response.ok) return 'fail';
    const result = await response.json();
    if (result.changed === false) return 'same';
    localStorage.setItem(
      LOCAL_SETTINGS_SYNC_LAST_PULL_KEY,
      String(result.updatedAt ?? payload.updatedAt)
    );
    return 'done';
  } catch {
    return 'fail';
  }
};
