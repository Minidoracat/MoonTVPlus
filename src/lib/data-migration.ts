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
  const [email, emailNotifications, localSettings] = await Promise.all([
    storage.getUserEmail?.(username),
    storage.getEmailNotificationPreference?.(username),
    db.getUserLocalSettings(username),
  ]);
  return { email, emailNotifications, localSettings };
};

export const writePersonal = async (username: string, personal: Personal) => {
  const { email, emailNotifications, localSettings } = personal;
  const storage = getStorage();
  if (email) await storage.setUserEmail?.(username, email);
  // 「不要寄」也要寫回去：SQL 那幾種資料庫沒寫就是要寄。
  // 沒有信箱的不寫：資料庫裡本來沒有這個人時，讀到的也是「不要寄」
  if (emailNotifications || (email && emailNotifications === false)) {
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
