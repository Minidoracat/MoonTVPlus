/** @jest-environment node */
import { D1Storage } from './d1.db';
import { PostgresStorage } from './postgres.db';

// 它一載入就開計時器，測試會跑不完
jest.mock('./user-cache', () => ({}));
jest.spyOn(console, 'error').mockImplementation(() => undefined);

// 說成「沒有」的話：設定會被預設值蓋掉；匯出的備份少了人，匯入時那個帳號就被刪掉
it.each([
  ['D1', D1Storage],
  ['Postgres', PostgresStorage],
])('%s 讀不到資料庫時丟錯，不說成「沒有」', async (_name, Storage) => {
  const prepare = () => {
    throw new Error('連不上');
  };
  const storage = new Storage({ prepare } as never);
  await expect(storage.getAdminConfig()).rejects.toThrow('連不上');
  await expect(storage.getUserPasswordHash('a')).rejects.toThrow('連不上');
  await expect(storage.getUserLocalSettings('a')).rejects.toThrow('連不上');
});
