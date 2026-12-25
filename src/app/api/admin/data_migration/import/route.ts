/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';
import { promisify } from 'util';
import { gunzip } from 'zlib';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { configSelfCheck, setCachedConfig } from '@/lib/config';
import { SimpleCrypto } from '@/lib/crypto';
import { readPersonal, writePersonal } from '@/lib/data-migration';
import { db } from '@/lib/db';
import { updateProgress, clearProgress } from '@/lib/data-migration-progress';
import { splitKey } from '@/lib/film';

export const runtime = 'nodejs';

const gunzipAsync = promisify(gunzip);

export async function POST(req: NextRequest) {
  // 清空之後才失敗，跟前端說資料可能已經沒了（500）；之前失敗的資料都還在（503）
  let cleared = false;
  try {
    // 检查存储类型
    const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
    if (storageType === 'localstorage') {
      return NextResponse.json(
        { error: '不支持本地存储进行数据迁移' },
        { status: 400 }
      );
    }

    // 验证身份和权限
    const authInfo = getAuthInfoFromCookie(req);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    // 检查用户权限（只有站长可以导入数据）
    if (authInfo.username !== process.env.USERNAME) {
      return NextResponse.json({ error: '权限不足，只有站长可以导入数据' }, { status: 401 });
    }

    const username = authInfo.username; // 存储到局部变量以便 TypeScript 类型推断

    // 解析表单数据
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const password = formData.get('password') as string;

    if (!file) {
      return NextResponse.json({ error: '请选择备份文件' }, { status: 400 });
    }

    if (!password) {
      return NextResponse.json({ error: '请提供解密密码' }, { status: 400 });
    }

    // 读取文件内容
    const encryptedData = await file.text();

    // 解密数据
    let decryptedData: string;
    try {
      decryptedData = SimpleCrypto.decrypt(encryptedData, password);
    } catch (error) {
      return NextResponse.json({ error: '解密失败，请检查密码是否正确' }, { status: 400 });
    }

    // 解压缩数据
    const compressedBuffer = Buffer.from(decryptedData, 'base64');
    const decompressedBuffer = await gunzipAsync(compressedBuffer);
    const decompressedData = decompressedBuffer.toString();

    // 解析JSON数据
    let importData: any;
    try {
      importData = JSON.parse(decompressedData);
    } catch (error) {
      return NextResponse.json({ error: '备份文件格式错误' }, { status: 400 });
    }

    // 验证数据格式
    if (!importData.data || !importData.data.adminConfig || !importData.data.userData) {
      return NextResponse.json({ error: '备份文件格式无效' }, { status: 400 });
    }

    const importUsernames = Object.keys(importData.data.userData || {});
    const backupHasMangaData = importUsernames.some((name) => Object.prototype.hasOwnProperty.call(importData.data.userData?.[name] || {}, 'mangaData'));
    const backupHasBookData = importUsernames.some((name) => Object.prototype.hasOwnProperty.call(importData.data.userData?.[name] || {}, 'bookData'));
    const preserveMangaData = !backupHasMangaData;
    const preserveBookData = !backupHasBookData;

    const preservedMangaData = preserveMangaData
      ? Object.fromEntries(await Promise.all(importUsernames.map(async (name) => ([
          name,
          {
            mangaShelf: await db.getAllMangaShelf(name),
            mangaReadRecords: await db.getAllMangaReadRecords(name),
          },
        ]))))
      : {};

    const preservedBookData = preserveBookData
      ? Object.fromEntries(await Promise.all(importUsernames.map(async (name) => ([
          name,
          {
            bookShelf: await db.getAllBookShelf(name),
            bookReadRecords: await db.getAllBookReadRecords(name),
          },
        ]))))
      : {};

    // 舊的備份檔沒有信箱和個人設定，同名的人留著現在的
    const preservedPersonal = Object.fromEntries(
      await Promise.all(importUsernames.map(async (name) => [name, await readPersonal(name)]))
    );

    // 漫画来源授权（SourceIds 白名单 / DisabledSourceIds 黑名单）由
    // /api/admin/manga-sources 专责维护。今天之前导出的备份没有
    // DisabledSourceIds 栏位，若整份覆盖，现役黑名单会被清成 undefined，
    // 读取端折成 []＝「没有任何停用」→ 先前一颗颗停用的来源（含成人源）
    // 全部静默重新开放，而 setCachedConfig 让它立即生效、且没有任何提示。
    //
    // 必须在 clearAllData() 之前读：之后读到的是已被清空的值，
    // 那样 ??= 永远落到 []，等于没有保留。
    // 讀取失敗不可降級成空陣列：那會在破壞性匯入前把現役白／黑名單清掉。
    // 這是授權設定，必須 fail closed —— 讀不到就中止整個匯入。
    let preservedSourceAuth: {
      SourceIds?: string[];
      DisabledSourceIds?: string[];
    };
    try {
      const currentConfig = await db.getAdminConfig();
      preservedSourceAuth = {
        SourceIds: currentConfig?.SuwayomiConfig?.SourceIds,
        DisabledSourceIds: currentConfig?.SuwayomiConfig?.DisabledSourceIds,
      };
    } catch (error) {
      console.error('读取现有来源授权设置失败，已中止导入:', error);
      clearProgress(username, 'import');
      return NextResponse.json(
        {
          error:
            '无法读取现有的漫画来源授权设置，已中止导入以避免静默解除来源限制。请稍后重试。',
        },
        { status: 503 }
      );
    }

    // 开始导入数据 - 先清空现有数据
    updateProgress(username, 'import', 'clearing', 0, 1, '正在清空现有数据...');
    cleared = true;
    await db.clearAllData();

    // 额外清除所有V2用户（clearAllData可能只清除旧版用户）
    const existingUsers = await db.getUserListV2(0, 1000000, process.env.USERNAME);
    for (const user of existingUsers.users) {
      await db.deleteUserV2(user.username);
    }
    console.log(`已清除 ${existingUsers.users.length} 个现有V2用户`);

    // 导入管理员配置
    //
    // 用 ??= ：只在备份「缺少」该栏位时保留导入前的值；
    // 备份若真的带了黑名单，仍以备份为准（那是使用者的明确意图）。
    const incomingConfig = importData.data.adminConfig;
    if (incomingConfig?.SuwayomiConfig) {
      incomingConfig.SuwayomiConfig.SourceIds ??=
        preservedSourceAuth.SourceIds ?? [];
      incomingConfig.SuwayomiConfig.DisabledSourceIds ??=
        preservedSourceAuth.DisabledSourceIds ?? [];
    }

    importData.data.adminConfig = configSelfCheck(importData.data.adminConfig);
    await db.saveAdminConfig(importData.data.adminConfig);
    await setCachedConfig(importData.data.adminConfig);

    // 清除短剧视频源缓存（因为导入的配置可能包含不同的视频源）
    try {
      await db.deleteGlobalValue('duanju');
      console.log('已清除短剧视频源缓存');
    } catch (error) {
      console.error('清除短剧视频源缓存失败:', error);
      // 不影响主流程，继续执行
    }

    // 导入用户数据和user:info
    const userData = importData.data.userData;
    const storage = (db as any).storage;
    // 使用前面已声明的 storageType 变量
    const usersV2Map = new Map<string, any>((importData.data.usersV2 || []).map((u: any) => [u.username, u]));

    const userCount = Object.keys(userData).length;
    console.log(`准备导入 ${userCount} 个用户的数据`);
    updateProgress(username, 'import', 'importing', 0, userCount, '开始导入用户数据...');

    // 分块处理用户，每批处理数量可通过环境变量配置
    const CHUNK_SIZE = parseInt(process.env.DATA_MIGRATION_CHUNK_SIZE || '10', 10);
    const usernames = Object.keys(userData);
    let importedCount = 0;
    // 名單上有、檔案裡卻沒有資料的人（舊版匯出時讀不到就跳過），加上等一下存失敗的
    const failedUsers = Array.from(usersV2Map.keys()).filter((name) => !userData[name]);

    for (let i = 0; i < usernames.length; i += CHUNK_SIZE) {
      const chunk = usernames.slice(i, i + CHUNK_SIZE);
      console.log(`处理第 ${Math.floor(i / CHUNK_SIZE) + 1} 批用户 (${chunk.length} 个)`);
      updateProgress(
        username,
        'import',
        'importing',
        importedCount,
        userCount,
        `正在导入用户数据 (${importedCount}/${userCount})...`
      );

      // 并行导入当前批次的用户
      const importPromises = chunk.map(async (username) => {
        try {
          const user = userData[username];
          // 数据批处理大小（用于播放记录、收藏夹等）
          const DATA_BATCH_SIZE = parseInt(process.env.DATA_MIGRATION_CHUNK_SIZE || '10', 10);

          // 为所有有passwordV2的用户创建user:info
          if (user.passwordV2) {
            const userV2 = usersV2Map.get(username) as any;

            // 确定角色：站长为owner，其他用户从usersV2获取或默认为user
            let role: 'owner' | 'admin' | 'user' = 'user';
            if (username === process.env.USERNAME) {
              role = 'owner';
            } else if (userV2) {
              role = userV2.role === 'owner' ? 'user' : userV2.role;
            }

            const createdAt = userV2?.created_at || Date.now();

            // 根据存储类型使用不同的导入方法
            if (storageType === 'd1' || storageType === 'turso') {
              // D1/Turso 存储：使用 createUserWithHashedPassword 方法
              if (typeof storage.createUserWithHashedPassword === 'function') {
                await storage.createUserWithHashedPassword(
                  username,
                  user.passwordV2,
                  role,
                  createdAt,
                  userV2?.tags,
                  userV2?.oidcSub,
                  userV2?.enabledApis,
                  userV2?.banned
                );
                console.log(`用户 ${username} 导入成功 (${storageType})`);
              } else {
                console.error(`${storageType} storage 缺少 createUserWithHashedPassword 方法`);
                return false;
              }
            } else if (storageType === 'postgres') {
              // Postgres 存储：使用 createUserWithHashedPassword 方法
              if (typeof storage.createUserWithHashedPassword === 'function') {
                await storage.createUserWithHashedPassword(
                  username,
                  user.passwordV2,
                  role,
                  createdAt,
                  userV2?.tags,
                  userV2?.oidcSub,
                  userV2?.enabledApis,
                  userV2?.banned
                );
                console.log(`用户 ${username} 导入成功 (Postgres)`);
              } else {
                console.error(`Postgres storage 缺少 createUserWithHashedPassword 方法`);
                return false;
              }
            } else {
              // Redis 存储：直接设置用户信息
              const userInfoKey = `user:${username}:info`;
              const userInfo: Record<string, string> = {
                role,
                banned: String(userV2?.banned || false),
                password: user.passwordV2,
                created_at: createdAt.toString(),
              };

              if (userV2?.tags && userV2.tags.length > 0) {
                userInfo.tags = JSON.stringify(userV2.tags);
              }

              if (userV2?.oidcSub) {
                userInfo.oidcSub = userV2.oidcSub;
              }

              if (userV2?.enabledApis && userV2.enabledApis.length > 0) {
                userInfo.enabledApis = JSON.stringify(userV2.enabledApis);
              }

              await storage.withRetry(() => storage.client.hSet(userInfoKey, userInfo));
              await storage.withRetry(() => storage.client.zAdd('user:list', {
                score: createdAt,
                value: username,
              }));

              if (userV2?.oidcSub) {
                const oidcSubKey = `oidc:sub:${userV2.oidcSub}`;
                await storage.withRetry(() => storage.client.set(oidcSubKey, username));
              }

              console.log(`用户 ${username} 导入成功 (Redis)`);
            }

            // 漫畫成人源授權與安全模式：建立使用者的各後端方法都不帶這兩欄，建完再補
            if (userV2?.mangaAdult || userV2?.mangaSafeMode) {
              await db.updateUserInfoV2(username, {
                mangaAdult: !!userV2.mangaAdult,
                mangaSafeMode: !!userV2.mangaSafeMode,
              });
            }

            await writePersonal(username, user.personal ?? preservedPersonal[username]);
          } else {
            console.log(`跳过用户 ${username}：没有passwordV2`);
            return false;
          }

          // 并行导入用户的各类数据
          await Promise.all([
            // 导入播放记录（批量）
            (async () => {
              if (user.playRecords) {
                const entries = Object.entries(user.playRecords);
                // 使用配置的批处理大小
                for (let j = 0; j < entries.length; j += DATA_BATCH_SIZE) {
                  const batch = entries.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map(([key, record]) =>
                      (db as any).storage.setPlayRecord(username, key, record)
                    )
                  );
                }
              }
            })(),

            // 导入收藏夹（批量）
            (async () => {
              if (user.favorites) {
                const entries = Object.entries(user.favorites);
                for (let j = 0; j < entries.length; j += DATA_BATCH_SIZE) {
                  const batch = entries.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map(([key, favorite]) =>
                      (db as any).storage.setFavorite(username, key, favorite)
                    )
                  );
                }
              }
            })(),

            // 导入搜索历史（批量）
            (async () => {
              if (user.searchHistory && Array.isArray(user.searchHistory)) {
                const reversed = user.searchHistory.reverse();
                for (let j = 0; j < reversed.length; j += DATA_BATCH_SIZE) {
                  const batch = reversed.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map((keyword: string) => db.addSearchHistory(username, keyword))
                  );
                }
              }
            })(),

            // 导入跳过片头片尾配置（批量）
            (async () => {
              if (user.skipConfigs) {
                const entries = Object.entries(user.skipConfigs);
                for (let j = 0; j < entries.length; j += DATA_BATCH_SIZE) {
                  const batch = entries.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map(([key, skipConfig]) => {
                      const { source, id } = splitKey(key);
                      if (source && id) {
                        return db.setSkipConfig(username, source, id, skipConfig as any);
                      }
                      return Promise.resolve();
                    })
                  );
                }
              }
            })(),

            // 导入音乐 V2 播放记录（批量）
            (async () => {
              const historyRecords = Array.isArray(user.musicV2History)
                ? user.musicV2History
                : [];

              if (historyRecords.length > 0) {
                for (let j = 0; j < historyRecords.length; j += DATA_BATCH_SIZE) {
                  const batch = historyRecords.slice(j, j + DATA_BATCH_SIZE);
                  await db.batchUpsertMusicV2History(
                    username,
                    batch.map((record: any) => ({
                      ...record,
                      source: record.source,
                      songId: record.songId,
                      name: record.name,
                      artist: record.artist,
                      playProgressSec: record.playProgressSec || 0,
                      lastPlayedAt: record.lastPlayedAt || Date.now(),
                      playCount: record.playCount || 1,
                      createdAt: record.createdAt || Date.now(),
                      updatedAt: record.updatedAt || Date.now(),
                    }))
                  );
                }
              }
            })(),

            // 导入音乐 V2 歌单
            (async () => {
              const playlists = Array.isArray(user.musicV2Playlists)
                ? user.musicV2Playlists
                : [];

              if (playlists.length > 0) {
                for (const playlist of playlists) {
                  await db.createMusicV2Playlist(username, {
                    id: playlist.id,
                    name: playlist.name,
                    description: playlist.description,
                    cover: playlist.cover,
                  });

                  // 批量导入歌单中的歌曲
                  if (playlist.songs && Array.isArray(playlist.songs)) {
                    for (let j = 0; j < playlist.songs.length; j += DATA_BATCH_SIZE) {
                      const batch = playlist.songs.slice(j, j + DATA_BATCH_SIZE);
                      await Promise.all(
                        batch.map((song: any, index: number) =>
                          db.addMusicV2PlaylistItem(playlist.id, {
                            playlistId: playlist.id,
                            songId: song.songId || song.id,
                            source: song.source || song.platform,
                            songmid: song.songmid,
                            name: song.name,
                            artist: song.artist,
                            album: song.album,
                            cover: song.cover || song.pic,
                            durationSec: song.durationSec || song.duration || 0,
                            durationText: song.durationText,
                            hash: song.hash,
                            copyrightId: song.copyrightId,
                            albumId: song.albumId,
                            lrcUrl: song.lrcUrl,
                            mrcUrl: song.mrcUrl,
                            trcUrl: song.trcUrl,
                            sortOrder: song.sortOrder ?? (j + index),
                            addedAt: song.addedAt || Date.now(),
                            updatedAt: song.updatedAt || Date.now(),
                          })
                        )
                      );
                    }
                  }
                }
              }
            })(),

            // 导入漫画书架 / 阅读记录
            (async () => {
              const mangaShelfEntries = Object.entries((user.mangaData?.shelf || preservedMangaData[username]?.mangaShelf || {}));
              for (let j = 0; j < mangaShelfEntries.length; j += DATA_BATCH_SIZE) {
                const batch = mangaShelfEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, item]: [string, any]) => db.saveMangaShelf(username, item.sourceId, item.mangaId, item))
                );
              }

              const mangaReadEntries = Object.entries((user.mangaData?.readRecords || preservedMangaData[username]?.mangaReadRecords || {}));
              for (let j = 0; j < mangaReadEntries.length; j += DATA_BATCH_SIZE) {
                const batch = mangaReadEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, record]: [string, any]) => db.saveMangaReadRecord(username, record.sourceId, record.mangaId, record))
                );
              }
            })(),

            // 导入电子书书架 / 阅读记录
            (async () => {
              const bookShelfEntries = Object.entries((user.bookData?.shelf || preservedBookData[username]?.bookShelf || {}));
              for (let j = 0; j < bookShelfEntries.length; j += DATA_BATCH_SIZE) {
                const batch = bookShelfEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, item]: [string, any]) => db.saveBookShelf(username, item.sourceId, item.bookId, item))
                );
              }

              const bookReadEntries = Object.entries((user.bookData?.readRecords || preservedBookData[username]?.bookReadRecords || {}));
              for (let j = 0; j < bookReadEntries.length; j += DATA_BATCH_SIZE) {
                const batch = bookReadEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, record]: [string, any]) => db.saveBookReadRecord(username, record.sourceId, record.bookId, record))
                );
              }
            })()
          ]);

          return true;
        } catch (error) {
          console.error(`导入用户 ${username} 失败:`, error);
          return false;
        }
      });

      // 等待当前批次完成
      const results = await Promise.all(importPromises);
      importedCount += results.filter(r => r).length;
      failedUsers.push(...chunk.filter((_, index) => !results[index]));

      console.log(`已完成 ${importedCount}/${userCount} 个用户`);
      updateProgress(
        username,
        'import',
        'importing',
        importedCount,
        userCount,
        `已导入 ${importedCount}/${userCount} 个用户`
      );
    }

    console.log(`成功导入 ${importedCount} 个用户的user:info`);
    updateProgress(username, 'import', 'completed', importedCount, userCount, '导入完成！');
    setTimeout(() => clearProgress(username, 'import'), 3000);

    return NextResponse.json({
      message: '数据导入成功',
      importedUsers: importedCount,
      failedUsers,
      importedUsersV2: importData.data.usersV2?.length || 0,
      importedMangaData: backupHasMangaData,
      importedBookData: backupHasBookData,
      timestamp: importData.timestamp,
      serverVersion: typeof importData.serverVersion === 'string' ? importData.serverVersion : '未知版本'
    });

  } catch (error) {
    console.error('数据导入失败:', error);
    // 清除进度信息
    const authInfo = getAuthInfoFromCookie(req);
    if (authInfo?.username) {
      clearProgress(authInfo.username, 'import');
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '导入失败' },
      { status: cleared ? 500 : 503 }
    );
  }
}
