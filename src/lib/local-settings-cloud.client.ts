import { isTraditionalChineseEnabled } from '@/components/TraditionalChineseProvider';

import { getAuthInfoFromBrowserCookie } from './auth';
import {
  type LocalSettingsPayload,
  LOCAL_SETTINGS_KEYS,
  LOCAL_SETTINGS_SYNC_LAST_PULL_KEY,
} from './local-settings-sync';

type Values = Record<string, string>;

/** 從雲端換回設定之後發這個事件，開著的設定頁要重讀 */
export const SETTINGS_APPLIED_EVENT = 'moontv_local_settings_applied';
/** 上次跟帳號對齊時的設定；現在跟它不一樣的，就是這台改了還沒送出的 */
const SYNCED_KEY = 'moontv_local_settings_synced';
/** 繁體介面會自動打開它，備份裡沒有也不能關掉，不然搜不到簡體片名 */
const SEARCH_KEY = 'searchTraditionalToSimplified';
const API = '/api/local-settings-sync';
const STORES = ['d1', 'postgres', 'turso', 'redis', 'upstash', 'kvrocks'];

const username = () => getAuthInfoFromBrowserCookie()?.username;

/** 站長設的方式：off 不備份、manual 自己按、auto 自動 */
export const settingsBackupMode = (): 'off' | 'manual' | 'auto' => {
  const { STORAGE_TYPE, LOCAL_SETTINGS_SYNC_MODE: mode } =
    window.RUNTIME_CONFIG ?? {};
  return (mode === 'manual' || mode === 'auto') &&
    STORES.includes(STORAGE_TYPE) &&
    username()
    ? mode
    : 'off';
};

const snapshot = () => {
  const data: Values = {};
  LOCAL_SETTINGS_KEYS.forEach((key) => {
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  });
  return data;
};

const saveSynced = (data: Values) =>
  localStorage.setItem(SYNCED_KEY, JSON.stringify({ user: username(), data }));

/** 這台換過帳號就當作沒對齊過 */
const readSynced = (): Values | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(SYNCED_KEY) ?? 'null');
    return saved && saved.user === username() ? saved.data : null;
  } catch {
    return null;
  }
};

/** 記住跟帳號對齊了。時間只用伺服器回的，每台裝置的時鐘不一定準 */
const remember = (data: Values, updatedAt: number) => {
  localStorage.setItem(LOCAL_SETTINGS_SYNC_LAST_PULL_KEY, String(updatedAt));
  saveSynced(data);
};

const hasUnsent = () => {
  const synced = readSynced();
  const now = snapshot();
  return (
    synced !== null &&
    LOCAL_SETTINGS_KEYS.some((key) => now[key] !== synced[key])
  );
};

const applySettings = (data: Values) => {
  LOCAL_SETTINGS_KEYS.forEach((key) => {
    // 備份裡沒有的就是當時沒設過，回到預設
    if (key in data) localStorage.setItem(key, data[key]);
    else if (key !== SEARCH_KEY) localStorage.removeItem(key);
  });
  window.dispatchEvent(new CustomEvent(SETTINGS_APPLIED_EVENT));
  window.dispatchEvent(new CustomEvent('homeModulesUpdated'));
  window.dispatchEvent(
    new CustomEvent('liveAutoSpeedTestChanged', {
      detail: { enabled: localStorage.getItem('liveAutoSpeedTest') === 'true' },
    })
  );
};

/** 帳號裡的那一份；沒有備份過是 null，拿不到會丟錯 */
const fetchCloud = async () => {
  const response = await fetch(API, { cache: 'no-store' });
  if (!response.ok) throw new Error(String(response.status));
  const { payload, updatedAt } = await response.json();
  return payload?.data
    ? { data: payload.data as Values, updatedAt: updatedAt as number }
    : null;
};

/** 用帳號裡的蓋掉這台（手動） */
export const pullSettings = async (): Promise<'done' | 'empty' | 'fail'> => {
  try {
    const cloud = await fetchCloud();
    if (!cloud) return 'empty';
    applySettings(cloud.data);
    remember(cloud.data, cloud.updatedAt);
    return 'done';
  } catch {
    return 'fail';
  }
};

/** 用這台的蓋掉帳號裡的 */
export const pushSettings = async (): Promise<'done' | 'same' | 'fail'> => {
  const data = snapshot();
  const payload: LocalSettingsPayload = {
    version: 1,
    data,
    updatedAt: Date.now(),
  };
  try {
    const response = await fetch(API, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
      // 送到一半關掉分頁也會送完
      keepalive: true,
    });
    if (!response.ok) return 'fail';
    const { changed, updatedAt } = await response.json();
    remember(data, updatedAt);
    return changed === false ? 'same' : 'done';
  } catch {
    return 'fail';
  }
};

/** 這次開頁對過帳號了。沒對過就不在離開時送，免得拿舊的蓋掉別台剛改的 */
let checked = false;

const sendOnLeave = () => {
  if (checked && settingsBackupMode() === 'auto' && hasUnsent()) {
    void pushSettings();
  }
};
const sendOnHide = () => {
  if (document.visibilityState === 'hidden') sendOnLeave();
};

/** 自動同步：先拿帳號裡的，這台還沒送出的改動留著，再把它送出去 */
export const syncSettings = async (): Promise<'done' | 'fail'> => {
  window.addEventListener('pagehide', sendOnLeave);
  // 手機切走後常常直接被關掉，等不到 pagehide；兩個都來時內容一樣，伺服器會略過
  document.addEventListener('visibilitychange', sendOnHide);

  if (!readSynced()) {
    // 繁體介面待會也會自己補上，先補才不會當成使用者改的
    if (isTraditionalChineseEnabled()) localStorage[SEARCH_KEY] ??= 'true';
    saveSynced(snapshot());
  }
  const started = localStorage.getItem(SYNCED_KEY);
  try {
    const cloud = await fetchCloud();
    // 等的時候已經對齊過一次，手上這份是舊的
    if (localStorage.getItem(SYNCED_KEY) !== started) return 'done';
    if (cloud) {
      const last = localStorage.getItem(LOCAL_SETTINGS_SYNC_LAST_PULL_KEY);
      if (String(cloud.updatedAt) !== last) {
        const synced = readSynced() ?? {};
        const now = snapshot();
        const merged = { ...cloud.data };
        LOCAL_SETTINGS_KEYS.forEach((key) => {
          if (now[key] === synced[key]) return;
          if (key in now) merged[key] = now[key];
          else delete merged[key];
        });
        applySettings(merged);
      }
      remember(cloud.data, cloud.updatedAt);
    }
    checked = true;
  } catch {
    return 'fail';
  }
  return hasUnsent() && (await pushSettings()) === 'fail' ? 'fail' : 'done';
};
