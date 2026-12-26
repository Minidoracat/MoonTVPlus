import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import {
  type FeaturePermissionKey,
  ALL_FEATURE_PERMISSION_KEYS,
  sanitizeFeaturePermissions,
} from '@/lib/feature-permissions';
import type { MangaAdultView } from '@/lib/manga.types';
import { isAdultType } from '@/lib/yellow';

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

/**
 * 這位使用者看不看得到成人內容，以及有沒有開安全模式。漫畫和影片共用這一個開關。
 * 站長一律開放；其他人（含管理員）要管理員在使用者列表逐一開放，沒開就是 none。
 */
export async function getMangaAdultView(
  username?: string | null
): Promise<MangaAdultView> {
  if (!username) return 'none';
  // localstorage 模式只有站長一人，伺服器端也沒有地方存安全模式
  if ((process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage') {
    return 'shown';
  }
  try {
    const info = await db.getUserInfoV2(username);
    const isOwner = username === process.env.USERNAME;
    if (!isOwner && (!info || info.banned || info.mangaAdult !== true)) {
      return 'none';
    }
    return info?.mangaSafeMode ? 'hidden' : 'shown';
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

/** 播放紀錄和收藏只在讀取時略過成人影片，不刪資料：看得到之後原樣回來 */
export async function hideAdultVideos<T extends { is_adult?: boolean }>(
  username: string,
  saved: Record<string, T>
): Promise<Record<string, T>> {
  const rows = Object.entries(saved);
  if (
    !rows.some(([, row]) => row.is_adult) ||
    (await canSeeAdultVideo(username))
  ) {
    return saved;
  }
  return Object.fromEntries(rows.filter(([, row]) => !row.is_adult));
}

/** 詳情帶著播放網址，看不到的人拿著連結也不能打開。可以看就回 null */
export async function rejectAdultVideo(
  username: string,
  typeName?: string
): Promise<NextResponse | null> {
  if (!isAdultType(typeName) || (await canSeeAdultVideo(username))) return null;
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
