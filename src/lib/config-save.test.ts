/** @jest-environment node */
import type { AdminConfig } from './admin.types';
import {
  clearConfigCache,
  getAvailableApiSites,
  getConfig,
  setCachedConfig,
} from './config';
import { db } from './db';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const name = (config: AdminConfig) => config.SiteConfig.SiteName;

let saved: AdminConfig;
const getAdminConfig = jest.fn();
const setAdminConfig = jest.fn();

beforeEach(async () => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  saved = {
    SiteConfig: { SiteName: '原本的' },
    UserConfig: { Users: [] },
    SourceConfig: [],
    CustomCategories: [],
    LiveConfig: [],
  } as unknown as AdminConfig;
  getAdminConfig.mockReset().mockImplementation(async () => copy(saved));
  setAdminConfig.mockReset().mockImplementation(async (config) => {
    saved = copy(config);
  });
  Object.assign(db, { storage: { getAdminConfig, setAdminConfig } });
  await clearConfigCache();
});

it('背景工作拿著開始時的設定，做完再存，不會蓋掉中間剛存好的', async () => {
  const held = await getConfig();
  const next = { ...copy(held), SiteConfig: { ...held.SiteConfig } };
  next.SiteConfig.SiteName = '剛存的';
  await db.saveAdminConfig(next);
  await setCachedConfig(next);

  held.LiveConfig = [{ key: '抓到的頻道' }] as AdminConfig['LiveConfig'];
  await db.saveAdminConfig(held);
  expect(name(saved)).toBe('剛存的');
  expect(saved.LiveConfig).toHaveLength(1);
});

it('讀不到資料庫時給的預設值，改過、複製過也存不進去', async () => {
  getAdminConfig.mockRejectedValue(new Error('連不上'));
  const config = await getConfig();
  await expect(
    db.saveAdminConfig({ ...config, LiveConfig: [] })
  ).rejects.toThrow();
  expect(setAdminConfig).not.toHaveBeenCalled();
});

it('特殊來源只給看得到成人內容的帳號，一般來源照舊', async () => {
  const source = (key: string) => ({ key, name: key, api: `https://${key}` });
  saved = {
    ...saved,
    SourceConfig: [source('normal'), source('special')],
    SpecialSourceApis: ['special'],
  } as unknown as AdminConfig;
  const users: Record<string, object> = {
    opened: { mangaAdult: true },
    safe: { mangaAdult: true, mangaSafeMode: true },
    closed: {},
  };
  const getUserInfoV2 = async (user: string) => users[user] ?? null;
  Object.assign(db, {
    storage: { getAdminConfig, setAdminConfig, getUserInfoV2 },
  });
  process.env.USERNAME = 'owner';
  const keys = async (user?: string, special?: boolean) =>
    (await getAvailableApiSites(user, special)).map(({ key }) => key);

  expect(await keys('owner', true)).toEqual(['special']);
  expect(await keys('opened', true)).toEqual(['special']);
  expect(await keys('safe', true)).toEqual([]);
  expect(await keys('closed', true)).toEqual([]);
  expect(await keys('closed')).toEqual(['normal']);
  // 排程不帶帳號，全部都要查得到
  expect(await keys(undefined, true)).toEqual(['special']);
});

it('說了沒存成功的改動，之後存別的設定時不會一起存進去', async () => {
  const config = await getConfig();
  config.SiteConfig.SiteName = '沒存到的';
  setAdminConfig.mockRejectedValueOnce(new Error('連不上'));
  await expect(db.saveAdminConfig(config)).rejects.toThrow();

  await db.saveAdminConfig(await getConfig());
  expect(name(saved)).toBe('原本的');
});
