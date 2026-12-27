/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { db } from '@/lib/db';
import { splitKey } from '@/lib/film';
import { hideAdultVideos } from '@/lib/permissions';
import { readCastTicket } from '@/lib/server/playback-token';
import { canCastToTV, canUseTVOf } from '@/lib/server/tv-cast-policy';
import { PlayRecord } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    // 从 cookie 获取用户信息
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 检查用户状态和执行迁移
    if (authInfo.username !== process.env.USERNAME) {
      // 非站长，检查用户存在或被封禁
      const userInfoV2 = await db.getUserInfoV2(authInfo.username);
      if (!userInfoV2) {
        return NextResponse.json({ error: '用户不存在' }, { status: 401 });
      }
      if (userInfoV2.banned) {
        return NextResponse.json({ error: '用户已被封禁' }, { status: 401 });
      }

      // 检查播放记录迁移标识，没有迁移标识时执行迁移
      if (!userInfoV2.playrecord_migrated) {
        console.log(
          `用户 ${authInfo.username} 播放记录未迁移，开始执行迁移...`
        );
        await db.migratePlayRecords(authInfo.username);
      }
    } else {
      // 站长也需要执行迁移（站长可能不在数据库中，直接尝试迁移）
      const userInfoV2 = await db.getUserInfoV2(authInfo.username);
      if (!userInfoV2 || !userInfoV2.playrecord_migrated) {
        console.log(
          `站长 ${authInfo.username} 播放记录未迁移，开始执行迁移...`
        );
        await db.migratePlayRecords(authInfo.username);
      }
    }

    const records = await hideAdultVideos(
      authInfo.username,
      await db.getAllPlayRecords(authInfo.username)
    );
    return NextResponse.json(records, { status: 200 });
  } catch (err) {
    console.error('获取播放记录失败', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    // 从 cookie 获取用户信息
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { key, record }: { key: string; record: PlayRecord } = body;

    // 家人投到主人的電視，寫給投的人。票不對就不寫，不能退回去寫主人的
    const cast = body.ticket
      ? readCastTicket(body.ticket, authInfo.username, key)
      : undefined;
    if (cast === null) {
      return NextResponse.json({ error: 'Invalid ticket' }, { status: 403 });
    }
    const username = cast?.by ?? authInfo.username;

    if (username !== process.env.USERNAME) {
      // 非站长，检查用户存在或被封禁
      const userInfoV2 = await db.getUserInfoV2(username);
      if (!userInfoV2) {
        return NextResponse.json({ error: '用户不存在' }, { status: 401 });
      }
      if (userInfoV2.banned) {
        return NextResponse.json({ error: '用户已被封禁' }, { status: 401 });
      }
      if (cast && cast.since !== userInfoV2.created_at) {
        return NextResponse.json({ error: 'Invalid ticket' }, { status: 403 });
      }
    }

    if (!key || !record) {
      return NextResponse.json(
        { error: 'Missing key or record' },
        { status: 400 }
      );
    }

    // 验证播放记录数据
    if (!record.title || !record.source_name || record.index < 1) {
      return NextResponse.json(
        { error: 'Invalid record data' },
        { status: 400 }
      );
    }

    // 从key中解析source和id
    const { source, id } = splitKey(key);
    if (!source || !id) {
      return NextResponse.json(
        { error: 'Invalid key format' },
        { status: 400 }
      );
    }

    const previous = source.startsWith('tvbox:') && !record.line
      ? await db.getPlayRecord(username, source, id)
      : null;
    const finalRecord = {
      ...record,
      line: record.line || previous?.line,
      save_time: record.save_time ?? Date.now(),
    } as PlayRecord;

    await db.savePlayRecord(username, source, id, finalRecord);

    // 异步清理旧的播放记录（不阻塞响应）
    (db as any).storage
      .cleanupOldPlayRecords(username)
      .catch((err: Error) => {
        console.error('异步清理播放记录失败:', err);
      });

    // 收回授權後這一集照樣寫完，但電視不能再自己接下一集
    const shared =
      cast &&
      (await canCastToTV(username)) &&
      (await canUseTVOf(authInfo.username, username));
    return NextResponse.json({ success: true, shared }, { status: 200 });
  } catch (err) {
    console.error('保存播放记录失败', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    // 从 cookie 获取用户信息
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (authInfo.username !== process.env.USERNAME) {
      // 非站长，检查用户存在或被封禁
      const userInfoV2 = await db.getUserInfoV2(authInfo.username);
      if (!userInfoV2) {
        return NextResponse.json({ error: '用户不存在' }, { status: 401 });
      }
      if (userInfoV2.banned) {
        return NextResponse.json({ error: '用户已被封禁' }, { status: 401 });
      }
    }

    const username = authInfo.username;
    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');
    let keys: string[] | undefined;

    try {
      const text = await request.text();
      if (text) {
        const body = JSON.parse(text);
        if (Array.isArray(body?.keys)) {
          keys = Array.from(
            new Set(
              body.keys.filter((item: unknown) => typeof item === 'string')
            )
          );
        }
      }
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    if (key) {
      // 如果提供了 key，删除单条播放记录
      const { source, id } = splitKey(key);
      if (!source || !id) {
        return NextResponse.json(
          { error: 'Invalid key format' },
          { status: 400 }
        );
      }

      await db.deletePlayRecord(username, source, id);
    } else if (keys && keys.length > 0) {
      for (const item of keys) {
        const { source, id } = splitKey(item);
        if (!source || !id) {
          return NextResponse.json(
            { error: 'Invalid key format' },
            { status: 400 }
          );
        }
      }

      await db.deletePlayRecords(username, keys);
    } else {
      // 未提供 key，则清空全部播放记录
      // 目前 DbManager 没有对应方法，这里直接遍历删除
      const all = await hideAdultVideos(
        username,
        await db.getAllPlayRecords(username)
      );
      await Promise.all(
        Object.keys(all).map(async (k) => {
          const { source, id } = splitKey(k);
          if (source && id) await db.deletePlayRecord(username, source, id);
        })
      );
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error('删除播放记录失败', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
