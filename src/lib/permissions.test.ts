/**
 * @jest-environment node
 */

/**
 * 成人內容的檢視狀態，漫畫和影片同一個。預設要看不到：沒有欄位的舊使用者、被封禁、DB 故障一律 none，
 * 只有站長與被管理員逐一開放的人是 shown，開了安全模式的是 hidden。
 */
jest.mock('@/lib/db', () => ({
  db: { getUserInfoV2: jest.fn() },
}));
jest.mock('@/lib/config', () => ({
  getConfig: jest.fn(async () => ({ SpecialSourceApis: ['special'] })),
}));
// permissions.ts 頂層 import next/server；jest 的 node 環境沒有 Request，這裡只需要 NextResponse
jest.mock('next/server', () => ({
  NextResponse: { json: (body: object, init: object) => ({ body, ...init }) },
}));

import { db } from '@/lib/db';
import {
  canSeeAdultVideo,
  getMangaAdultView,
  hideAdultVideos,
  rejectAdultVideo,
} from '@/lib/permissions';
import { isAdultType, isListed } from '@/lib/yellow';

const getUserInfoV2 = db.getUserInfoV2 as jest.Mock;
const originalEnv = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.USERNAME = 'owner';
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  process.env = { ...originalEnv };
  jest.restoreAllMocks();
});

describe('成人影片', () => {
  const allowed = { role: 'user', banned: false, mangaAdult: true };
  const saved: Record<string, { title: string; is_adult?: boolean }> = {
    'a+1': { title: '繁花' },
    'b+2': { title: '乙', is_adult: true },
    'special+3': { title: '特殊來源的，分類名認不出來' },
  };

  it('詳情帶著播放網址：沒開放和開著安全模式的都不給，站長直接給', async () => {
    getUserInfoV2.mockResolvedValue({ role: 'admin', banned: false });
    expect(await rejectAdultVideo('bob', true)).toMatchObject({
      status: 403,
      body: { code: 'adult' },
      headers: { 'Cache-Control': 'private, no-store' },
    });
    expect(await rejectAdultVideo('owner', true)).toBeNull();
    getUserInfoV2.mockResolvedValue({ ...allowed, mangaSafeMode: true });
    expect(await rejectAdultVideo('alice', true)).not.toBeNull();
  });

  it('不是成人分類的不查帳號；電影解說只是不列，不算成人', async () => {
    expect(await rejectAdultVideo('bob', false)).toBeNull();
    expect(getUserInfoV2).not.toHaveBeenCalled();
    expect(isAdultType('韩国伦理')).toBe(true);
    expect(isAdultType('电影解说')).toBe(false);
    expect(isListed('电影解说', true)).toBe(false);
  });

  it('紀錄和收藏開著安全模式時藏起來，關掉就原樣回來', async () => {
    getUserInfoV2.mockResolvedValue({ ...allowed, mangaSafeMode: true });
    expect(Object.keys(await hideAdultVideos('alice', saved))).toEqual(['a+1']);
    getUserInfoV2.mockResolvedValue(allowed);
    expect(await hideAdultVideos('alice', saved)).toEqual(saved);
  });

  it('沒有帳號資料的 localstorage 模式看環境變數', async () => {
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'localstorage';
    expect(await canSeeAdultVideo('owner')).toBe(false);
    process.env.NEXT_PUBLIC_DISABLE_YELLOW_FILTER = 'true';
    expect(await canSeeAdultVideo('owner')).toBe(true);
  });
});

describe('getMangaAdultView', () => {
  it('站長沒有開放欄位也看得到', async () => {
    getUserInfoV2.mockResolvedValue({ role: 'owner', banned: false });
    expect(await getMangaAdultView('owner')).toBe('shown');
  });

  it('站長開了安全模式 → hidden', async () => {
    getUserInfoV2.mockResolvedValue({
      role: 'owner',
      banned: false,
      mangaSafeMode: true,
    });
    expect(await getMangaAdultView('owner')).toBe('hidden');
  });

  it('沒有 mangaAdult 欄位的使用者 → none（含管理員）', async () => {
    getUserInfoV2.mockResolvedValue({ role: 'admin', banned: false });
    expect(await getMangaAdultView('bob')).toBe('none');
  });

  it('沒開放卻帶著安全模式欄位 → 仍是 none', async () => {
    getUserInfoV2.mockResolvedValue({
      role: 'user',
      banned: false,
      mangaSafeMode: true,
    });
    expect(await getMangaAdultView('alice')).toBe('none');
  });

  it('已開放 → shown', async () => {
    getUserInfoV2.mockResolvedValue({
      role: 'user',
      banned: false,
      mangaAdult: true,
    });
    expect(await getMangaAdultView('alice')).toBe('shown');
  });

  it('已開放且開了安全模式 → hidden', async () => {
    getUserInfoV2.mockResolvedValue({
      role: 'user',
      banned: false,
      mangaAdult: true,
      mangaSafeMode: true,
    });
    expect(await getMangaAdultView('alice')).toBe('hidden');
  });

  it('被封禁 → none', async () => {
    getUserInfoV2.mockResolvedValue({
      role: 'user',
      banned: true,
      mangaAdult: true,
    });
    expect(await getMangaAdultView('alice')).toBe('none');
  });

  it('使用者不存在或沒有使用者名稱 → none', async () => {
    getUserInfoV2.mockResolvedValue(null);
    expect(await getMangaAdultView('ghost')).toBe('none');
    expect(await getMangaAdultView(undefined)).toBe('none');
  });

  it('DB 故障 → none（寧可藏起來也不露出）', async () => {
    getUserInfoV2.mockRejectedValue(new Error('db down'));
    expect(await getMangaAdultView('alice')).toBe('none');
  });
});
