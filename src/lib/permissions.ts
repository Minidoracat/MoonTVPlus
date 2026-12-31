import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import {
  type FeaturePermissionKey,
  ALL_FEATURE_PERMISSION_KEYS,
  sanitizeFeaturePermissions,
} from '@/lib/feature-permissions';
import { splitKey } from '@/lib/film';
import type { MangaAdultView } from '@/lib/manga.types';
import { adultViewOf } from '@/lib/yellow';

export type FeatureAccessMap = Record<FeaturePermissionKey, boolean>;

export function createEmptyFeatureAccessMap(): FeatureAccessMap {
  return ALL_FEATURE_PERMISSION_KEYS.reduce((acc, key) => {
    acc[key] = false;
    return acc;
  }, {} as FeatureAccessMap);
}

function createFullFeatureAccessMap(): FeatureAccessMap {
  return ALL_FEATURE_PERMISSION_KEYS.reduce((acc, key) => {
    acc[key] = true;
    return acc;
  }, {} as FeatureAccessMap);
}

function isPrivilegedRole(role?: string) {
  return role === 'owner' || role === 'admin';
}

async function getUserFeatureAccessMap(username: string): Promise<FeatureAccessMap> {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return createFullFeatureAccessMap();
  }

  const userInfo = await db.getUserInfoV2(username);
  if (!userInfo || userInfo.banned) {
    return createEmptyFeatureAccessMap();
  }

  if (username === process.env.USERNAME || isPrivilegedRole(userInfo.role)) {
    return createFullFeatureAccessMap();
  }

  const config = await getConfig();
  const tags = Array.isArray(userInfo.tags) ? userInfo.tags : [];

  // 兼容旧用户：未分配用户组时，默认拥有全部功能权限
  if (tags.length === 0) {
    return createFullFeatureAccessMap();
  }

  const allowedPermissions = new Set<FeaturePermissionKey>();

  tags.forEach((tagName) => {
    const group = config.UserConfig.Tags?.find((item) => item.name === tagName);
    sanitizeFeaturePermissions(group?.permissions).forEach((permission) =>
      allowedPermissions.add(permission)
    );
  });

  return ALL_FEATURE_PERMISSION_KEYS.reduce((acc, key) => {
    acc[key] = allowedPermissions.has(key);
    return acc;
  }, {} as FeatureAccessMap);
}

export async function getUserFeatureAccess(username?: string | null): Promise<FeatureAccessMap> {
  if (!username) return createEmptyFeatureAccessMap();
  try {
    return await getUserFeatureAccessMap(username);
  } catch (error) {
    console.error('[Permissions] Failed to load feature access:', error);
    return username === process.env.USERNAME
      ? createFullFeatureAccessMap()
      : createEmptyFeatureAccessMap();
  }
}

/** 這位使用者看不看得到成人內容，規則見 adultViewOf */
export async function getMangaAdultView(
  username?: string | null
): Promise<MangaAdultView> {
  if (!username) return 'none';
  // localstorage 模式只有站長一人，伺服器端也沒有地方存安全模式
  if ((process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage') {
    return 'shown';
  }
  try {
    return adultViewOf(username, await db.getUserInfoV2(username));
  } catch (error) {
    // 讀不到就當沒開放：DB 故障時寧可藏起來，也不能露出
    console.error('[Permissions] Failed to load manga adult view:', error);
    return 'none';
  }
}

/** 看不看得到成人影片。localstorage 模式沒有帳號資料，看環境變數 */
export async function canSeeAdultVideo(
  username?: string | null
): Promise<boolean> {
  if ((process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage') {
    return process.env.NEXT_PUBLIC_DISABLE_YELLOW_FILTER === 'true';
  }
  return (await getMangaAdultView(username)) === 'shown';
}

/**
 * 播放紀錄和收藏只在讀取時略過成人影片，不刪資料：看得到之後原樣回來。
 * 特殊來源整站都是成人片，分類名多半認不出來，直接看來源
 */
export async function hideAdultVideos<T extends { is_adult?: boolean }>(
  username: string,
  saved: Record<string, T>
): Promise<Record<string, T>> {
  const special = new Set((await getConfig()).SpecialSourceApis);
  const isAdult = ([key, row]: [string, T]) =>
    row.is_adult || special.has(splitKey(key).source);
  const rows = Object.entries(saved);
  if (!rows.some(isAdult) || (await canSeeAdultVideo(username))) return saved;
  return Object.fromEntries(rows.filter((row) => !isAdult(row)));
}

/** 詳情帶著播放網址，看不到的人拿著連結也不能打開。可以看就回 null */
export async function rejectAdultVideo(
  username: string,
  adult: boolean
): Promise<NextResponse | null> {
  if (!adult || (await canSeeAdultVideo(username))) return null;
  return NextResponse.json(
    { error: '没有权限观看该影片', code: 'adult' },
    { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function hasFeaturePermission(
  username: string,
  permission: FeaturePermissionKey
): Promise<boolean> {
  const accessMap = await getUserFeatureAccessMap(username);
  return accessMap[permission] === true;
}

/** 後台才會用的接口：不是站長或管理員就回錯誤，是就回帳號 */
export async function requireAdmin(
  request: NextRequest
): Promise<string | NextResponse> {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const username = authInfo.username;
  if (username !== process.env.USERNAME) {
    const userInfo = await db.getUserInfoV2(username);
    // 必須同時接受 owner：/api/admin/config 與 src/app/layout.tsx 的 features.admin
    // 都是 owner || admin，若這裡只收 admin，非 process.env.USERNAME 的站長
    // 會看得到後台但每個動作都回 401。
    if (!userInfo || !isPrivilegedRole(userInfo.role) || userInfo.banned) {
      return NextResponse.json({ error: '权限不足' }, { status: 401 });
    }
  }
  return username;
}

export async function requireFeaturePermission(
  request: NextRequest,
  permission: FeaturePermissionKey,
  errorMessage = '无权限访问该功能'
): Promise<{ username: string } | NextResponse> {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo?.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const allowed = await hasFeaturePermission(authInfo.username, permission);
  if (!allowed) {
    return NextResponse.json({ error: errorMessage }, { status: 403 });
  }

  return { username: authInfo.username };
}
