import { db, getStorage } from './db';
import type { LocalSettingsSyncRecord } from './types';

/** 每個人自己設的：信箱、要不要寄通知、備份在網站上的裝置設定。清空資料時會一起刪掉 */
export interface Personal {
  email?: string | null;
  emailNotifications?: boolean;
  localSettings?: LocalSettingsSyncRecord | null;
}

export const readPersonal = async (username: string): Promise<Personal> => {
  const storage = getStorage();
  const [exists, email, notify, localSettings] = await Promise.all([
    db.checkUserExistV2(username),
    storage.getUserEmail?.(username),
    storage.getEmailNotificationPreference?.(username),
    db.getUserLocalSettings(username),
  ]);
  // 沒有這個人時也會讀到「不要寄」，那只是查不到
  const emailNotifications = exists ? notify : undefined;
  return { email, emailNotifications, localSettings };
};

export const writePersonal = async (username: string, personal: Personal) => {
  const { email, emailNotifications, localSettings } = personal;
  const storage = getStorage();
  if (email) await storage.setUserEmail?.(username, email);
  // 「不要寄」也要寫回去：SQL 那幾種資料庫沒寫就是要寄
  if (emailNotifications !== undefined) {
    await storage.setEmailNotificationPreference?.(
      username,
      emailNotifications
    );
  }
  if (localSettings?.payload) {
    await db.setUserLocalSettings(
      username,
      localSettings.payload,
      localSettings
    );
  }
};
