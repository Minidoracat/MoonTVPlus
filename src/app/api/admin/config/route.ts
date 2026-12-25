/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import type { AdminConfig, AdminConfigResult } from '@/lib/admin.types';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig, isDegradedConfigObject } from '@/lib/config';
import { syncTVBoxLiveSources } from '@/lib/tvbox-live.server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行管理员配置',
      },
      { status: 400 }
    );
  }

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const username = authInfo.username;

  try {
    const config = await getConfig();
    if (isDegradedConfigObject(config)) {
      // 這是臨時預設值。照給的話，站長會在空的清單上改，等資料庫好了就把真的蓋掉
      return NextResponse.json(
        { error: '当前无法读取管理配置，请稍后再试' },
        { status: 503 }
      );
    }
    const result: AdminConfigResult = {
      Role: 'owner',
      Config: config,
    };
    if (username === process.env.USERNAME) {
      result.Role = 'owner';
    } else {
      // 从新版数据库获取用户信息
      const { db } = await import('@/lib/db');
      const userInfoV2 = await db.getUserInfoV2(username);

      if (userInfoV2 && userInfoV2.role === 'admin' && !userInfoV2.banned) {
        result.Role = 'admin';
      } else {
        return NextResponse.json(
          { error: '你是管理员吗你就访问？' },
          { status: 401 }
        );
      }
    }

    try { await syncTVBoxLiveSources(); } catch (error) {
      console.warn('同步 TVBox 直播源失败:', error);
    }
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store', // 管理员配置不缓存
      },
    });
  } catch (error) {
    console.error('获取管理员配置失败:', error);
    return NextResponse.json(
      {
        error: '获取管理员配置失败',
        details: (error as Error).message,
      },
      { status: 500 }
    );
  }
}

/** 舊版後台（換版時還開著的那一頁）會用 POST 送整份舊設定，收了會蓋掉後來存的 */
export async function POST() {
  return NextResponse.json(
    { error: '网站刚换了新版，请刷新这一页再保存' },
    { status: 409 }
  );
}

/**
 * 只送要改的那幾段。用 PATCH 不用 POST：網站換回舊版時，還開著的新後台頁送過去會被拒絕；
 * 舊版的 POST 把收到的當成整份設定，只收到一段就會把其他段全部清掉。
 */
export async function PATCH(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      { error: '不支持本地存储进行管理员配置' },
      { status: 400 }
    );
  }

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const username = authInfo.username;

  try {
    const newConfig: Partial<AdminConfig> = await request.json();

    // 权限检查（必須早於任何會觸發 config 初始化的呼叫：
    // 否則一般已登入使用者只要 POST 就能反覆驅動 DB 讀取與訂閱 URL fetch）
    if (username !== process.env.USERNAME) {
      const { db } = await import('@/lib/db');
      const userInfoV2 = await db.getUserInfoV2(username);

      if (!userInfoV2 || (userInfoV2.role !== 'admin' && userInfoV2.role !== 'owner') || userInfoV2.banned) {
        return NextResponse.json({ error: '权限不足' }, { status: 401 });
      }
    }

    // getConfig() 在 DB 故障時會回「臨時預設值」。拿它墊底存回 DB，
    // 真正的設定就被蓋掉，漫畫來源的白名單也會變成「不限制＝全部開放」，
    // 而下面的 setCachedConfig 還會把降級旗標清掉，連 fail-closed 也解除。
    const current = await getConfig();
    if (isDegradedConfigObject(current)) {
      return NextResponse.json(
        { error: '当前无法读取管理配置，请稍后再保存' },
        { status: 503 }
      );
    }

    // 沒送的段留現值
    const merged = { ...current, ...newConfig };
    // 這兩段分給不只一頁存（網站設定、註冊、去廣告、求片；書庫、Legado 訂閱），
    // 要再往下併一層
    if (newConfig.SiteConfig) {
      merged.SiteConfig = { ...current.SiteConfig, ...newConfig.SiteConfig };
    }
    if (newConfig.OPDSConfig) {
      merged.OPDSConfig = { ...current.OPDSConfig, ...newConfig.OPDSConfig };
    }
    // 漫畫來源的白名單、黑名單由 /api/admin/manga-sources 專責維護，開關都即時寫入。
    // 照抄送來的舊值，剛停用的來源（含成人源）會靜默重新開放，一律保留 DB 現值。
    if (newConfig.SuwayomiConfig) {
      merged.SuwayomiConfig = {
        ...newConfig.SuwayomiConfig,
        SourceIds: current.SuwayomiConfig?.SourceIds ?? [],
        DisabledSourceIds: current.SuwayomiConfig?.DisabledSourceIds ?? [],
      };
    }

    // 保存配置
    const { db } = await import('@/lib/db');
    const { configSelfCheck, setCachedConfig } = await import('@/lib/config');

    // 自检配置
    const checkedConfig = configSelfCheck(merged);

    // 保存到数据库
    await db.saveAdminConfig(checkedConfig);

    // 更新缓存
    await setCachedConfig(checkedConfig);

    return NextResponse.json({ success: true, message: '配置已保存' });
  } catch (error) {
    console.error('保存配置失败:', error);
    return NextResponse.json(
      { error: '保存配置失败: ' + (error as Error).message },
      { status: 500 }
    );
  }
}
