import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { isAdultSourceName } from '@/lib/manga.types';
import { getMangaAdultView } from '@/lib/permissions';
import { suwayomiClient } from '@/lib/suwayomi.client';
import type { Notification } from '@/lib/types';

export const runtime = 'nodejs';

// GET: 获取所有通知
export async function GET(request: NextRequest) {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const storage = getStorage();
    let notifications = await storage.getNotifications(authInfo.username);
    let unreadCount = await storage.getUnreadNotificationCount(authInfo.username);

    // 更新通知帶著名稱與封面：沒開放或開著安全模式的人看不到成人影片和成人漫畫源的那幾則。
    // 成人源 id 取不到時略過全部漫畫更新，而不是讓整個通知列表失敗。
    // 這支會被輪詢，沒有這兩種通知就不查權限與來源。
    const hasManga = notifications.some((item) => item.type === 'manga_update');
    const special = new Set((await getConfig()).SpecialSourceApis);
    const isAdultVideo = ({ metadata }: Notification) =>
      metadata?.is_adult || special.has(metadata?.source);
    if (
      (hasManga || notifications.some(isAdultVideo)) &&
      (await getMangaAdultView(authInfo.username)) !== 'shown'
    ) {
      const adultIds = hasManga
        ? await suwayomiClient.getAdultSourceIds().catch((error) => {
            console.error('获取成人漫画源失败:', error);
            return null;
          })
        : null;
      const hidden = new Set(
        notifications.filter(
          (item) =>
            isAdultVideo(item) ||
            (item.type === 'manga_update' &&
              (!adultIds ||
                adultIds.has(String(item.metadata?.sourceId)) ||
                isAdultSourceName(item.metadata?.sourceName)))
        )
      );
      notifications = notifications.filter((item) => !hidden.has(item));
      unreadCount = Math.max(
        0,
        unreadCount - Array.from(hidden).filter((item) => !item.read).length
      );
    }

    return NextResponse.json({
      notifications,
      unreadCount,
    });
  } catch (error) {
    console.error('获取通知失败:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

// POST: 标记通知为已读或删除通知
export async function POST(request: NextRequest) {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { action, notificationId } = body;

    const storage = getStorage();
    // 給一個 id，或一次給很多個。要一個做完再做下一個：
    // Redis 是整份讀出來改完再存，同時做會互相蓋掉
    const ids: string[] = [notificationId].flat();

    if (action === 'mark_read' && notificationId) {
      for (const id of ids) {
        await storage.markNotificationAsRead(authInfo.username, id);
      }
      return NextResponse.json({ message: '已标记为已读' });
    }

    if (action === 'delete' && notificationId) {
      for (const id of ids) {
        await storage.deleteNotification(authInfo.username, id);
      }
      return NextResponse.json({ message: '已删除' });
    }

    if (action === 'clear_all') {
      await storage.clearAllNotifications(authInfo.username);
      return NextResponse.json({ message: '已清空所有通知' });
    }

    return NextResponse.json({ error: '无效的操作' }, { status: 400 });
  } catch (error) {
    console.error('操作通知失败:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
