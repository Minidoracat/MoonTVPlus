'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import { downloadDB } from '@/lib/download-db';
import {
  isInFolder,
  openDownloadDir,
  purgeRemoved,
  videoName,
} from '@/lib/downloads';
import {
  buildIndexedDBVideoCacheKey,
  getBrowserStorageEstimate,
  getIndexedDBVideoCacheSize,
  isIndexedDBVideoDownloaded,
  requestIndexedDBVideoPersistentStorage,
} from '@/lib/indexeddb-video-cache';
import { M3U8Downloader, M3U8DownloadTask } from '@/lib/m3u8-downloader';

import { toast } from '@/components/ui';

interface DownloadContextType {
  tasks: M3U8DownloadTask[];
  /** 上次沒抓完的已經讀回來了 */
  restored: boolean;
  /** 「下載好的」多了或少了幾集時加一；變了就重讀清單 */
  savedCount: number;
  addDownloadTask: (
    url: string,
    title: string,
    type?: 'TS' | 'MP4',
    metadata?: {
      source?: string;
      videoId?: string;
      episodeIndex?: number;
    }
  ) => Promise<boolean>;
  /** 開始、繼續、重試都是這個 */
  startTask: (taskId: string) => void;
  pauseTask: (taskId: string) => void;
  cancelTask: (taskId: string) => Promise<void>;
}

const DownloadContext = createContext<DownloadContextType | undefined>(undefined);

/** 停下來，等已經收到的分片寫完；不等的話，重抓時同一段會算兩次、取消後檔案會被寫回來 */
const stopTask = async (task: M3U8DownloadTask) => {
  // 不用下載器的 pauseTask：它邊走邊刪同一個陣列，有一半的連線不會停
  const running = task.requests.filter((xhr) => xhr.readyState !== 4);
  task.status = 'pause';
  running.forEach((xhr) => xhr.abort());
  for (
    let tries = 0;
    tries < 60 &&
    task.finishList.filter((item) => item.status === 'is-downloading').length >
      running.length;
    tries += 1
  ) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

export function DownloadProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<M3U8DownloadTask[]>([]);
  const [restored, setRestored] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const startingTaskIds = useRef(new Set<string>());
  const stopping = useRef(new Map<string, Promise<void>>());

  // 还能再开始几个任务；从localStorage读取最大同时下载限制，默认6个
  const freeSlots = (currentDownloader: M3U8Downloader) =>
    Number(localStorage.getItem('maxConcurrentDownloads') || 6) -
    currentDownloader
      .getAllTasks()
      .filter(
        (t) => t.status === 'downloading' || startingTaskIds.current.has(t.id)
      ).length;

  // 自动启动下一个等待的任务
  const startNextPendingTask = (currentDownloader: M3U8Downloader) => {
    const readyTask = currentDownloader
      .getAllTasks()
      .find((t) => t.status === 'ready' && !startingTaskIds.current.has(t.id));
    if (readyTask && freeSlots(currentDownloader) > 0) {
      launchTask(currentDownloader, readyTask);
    }
  };

  const launchTask = async (
    currentDownloader: M3U8Downloader,
    task: M3U8DownloadTask,
    /** 使用者自己按的，不是輪到它自動開始 */
    pressed = false
  ) => {
    startingTaskIds.current.add(task.id);
    try {
      if (task.downloadMode === 'filesystem') {
        const dirHandle = await openDownloadDir();
        if (!dirHandle) {
          throw new Error('找不到你選的下載資料夾，到「下載設定」重新選一次');
        }
        task.filesystemDirHandle = dirHandle;
      }
      if (pressed) {
        // 空間滿了才來刪舊片的，要先真的刪掉，接著抓才有位子
        const { gone } = await purgeRemoved();
        if (gone) {
          setSavedCount((count) => count + 1);
          toast(`刪除的 ${gone} 集已經清掉，空出位子繼續下載`);
        }
      }
      await stopping.current.get(task.id);
      // 暫停那一刻正在抓的分片，下載器不會再碰；沒抓到的也在這裡一起重來
      const left = task.finishList.filter((x) => x.status !== 'is-success');
      // 全部抓完、還沒收尾就被關掉：重抓最後一段才會收尾
      if (!left.length) left.push(...task.finishList.slice(-1));
      left.forEach((item) => {
        item.status = '';
        item.retryCount = 0;
      });
      task.finishNum = task.finishList.length - left.length;
      task.errorNum = 0;
      await currentDownloader.startTask(task.id).catch((error) => {
        console.error('启动下载失败:', error);
        throw new Error('影片現在連不上，等一下再按「繼續」');
      });
      if (!currentDownloader.getTask(task.id)) {
        // 等的時候已經被取消
        await stopTask(task);
      }
    } catch (error) {
      if (currentDownloader.getTask(task.id)) {
        task.status = 'pause';
        toast(
          `「${videoName(task.title)}」沒有開始下載：${
            (error as Error).message
          }`,
          { bad: true }
        );
      }
    } finally {
      startingTaskIds.current.delete(task.id);
    }
    setTasks(currentDownloader.getAllTasks());
    startNextPendingTask(currentDownloader);
  };

  // 最後處理完的那個分片剛好成功時，下載器不會回報前面有沒抓到的，會一直佔著名額
  const pauseIfIncomplete = (task: M3U8DownloadTask) => {
    if (
      task.status !== 'downloading' ||
      !task.errorNum ||
      task.finishNum + task.errorNum < task.rangeDownload.targetSegment
    ) {
      return false;
    }
    task.status = 'pause';
    return true;
  };

  const [downloader] = useState(() => new M3U8Downloader({
    onProgress: (task) => {
      const incomplete = pauseIfIncomplete(task);
      setTasks(downloader.getAllTasks());
      // 保存任务状态
      saveTasks(downloader.getAllTasks());
      if (incomplete) startNextPendingTask(downloader);
    },
    onComplete: async (task) => {
      setTasks(downloader.getAllTasks());

      // File System / IndexedDB 模式保存到已完成任务表，用于本地播放命中和下载管理
      if (
        (task.downloadMode === 'filesystem' || task.downloadMode === 'indexeddb') &&
        task.source &&
        task.videoId &&
        task.episodeIndex !== undefined
      ) {
        try {
          // 计算文件大小
          let fileSize: number | undefined;
          if (task.downloadMode === 'filesystem' && task.filesystemDirHandle) {
            try {
              const sourceDirHandle = await task.filesystemDirHandle.getDirectoryHandle(task.source, { create: false });
              const videoIdDirHandle = await sourceDirHandle.getDirectoryHandle(task.videoId, { create: false });
              const epDirHandle = await videoIdDirHandle.getDirectoryHandle(`ep${task.episodeIndex + 1}`, { create: false });

              let totalSize = 0;
              for await (const entry of epDirHandle.values()) {
                if (entry.kind === 'file') {
                  const fileHandle = entry as FileSystemFileHandle;
                  const file = await fileHandle.getFile();
                  totalSize += file.size;
                }
              }
              fileSize = totalSize;
            } catch (error) {
              console.error('计算文件大小失败:', error);
            }
          } else if (task.downloadMode === 'indexeddb') {
            try {
              const cacheKey = task.indexedDBCacheKey || buildIndexedDBVideoCacheKey(
                task.source,
                task.videoId,
                task.episodeIndex
              );
              fileSize = await getIndexedDBVideoCacheSize(cacheKey);
            } catch (error) {
              console.error('计算 IndexedDB 缓存大小失败:', error);
            }
          }

          await downloadDB.saveCompletedTask({
            id: task.id,
            title: task.title,
            source: task.source,
            videoId: task.videoId,
            episodeIndex: task.episodeIndex,
            completedAt: Date.now(),
            downloadMode: task.downloadMode,
            dir: task.filesystemDirHandle,
            fileSize,
          });
          setSavedCount((count) => count + 1);
        } catch (error) {
          console.error('保存已完成任务失败:', error);
        }
      }

      // 保存任务状态
      saveTasks(downloader.getAllTasks());
      // 任务完成后，尝试启动下一个等待的任务
      startNextPendingTask(downloader);
    },
    onError: (task, error) => {
      console.error('下载错误:', error);
      pauseIfIncomplete(task);
      setTasks(downloader.getAllTasks());
      // 保存任务状态
      saveTasks(downloader.getAllTasks());
      // 任务出错后，尝试启动下一个等待的任务
      startNextPendingTask(downloader);
    },
  }));

  // 保存任务到 IndexedDB
  const saveTasks = useCallback(async (tasks: M3U8DownloadTask[]) => {
    if (typeof window === 'undefined') return;

    try {
      // 只保存必要的信息，不保存 ArrayBuffer 等无法序列化的数据
      // browser 模式的已完成任务不需要保存
      const tasksToSave = tasks
        .filter(task => {
          // 过滤掉 browser 模式的已完成任务
          if (task.downloadMode === 'browser' && task.status === 'done') {
            return false;
          }
          return true;
        })
        .map(task => ({
          id: task.id,
          url: task.url,
          title: task.title,
          type: task.type,
          status: task.status,
          finishList: task.finishList,
          downloadIndex: task.downloadIndex,
          finishNum: task.finishNum,
          errorNum: task.errorNum,
          source: task.source,
          videoId: task.videoId,
          episodeIndex: task.episodeIndex,
          downloadMode: task.downloadMode,
          rangeDownload: task.rangeDownload,
          m3u8Content: task.m3u8Content,
          createdAt: task.createdAt || Date.now(),
          segmentLogs: task.segmentLogs,
        }));

      await downloadDB.saveActiveTasks(tasksToSave);
    } catch (error) {
      console.error('保存任务失败:', error);
    }
  }, []);

  // 从 IndexedDB 恢复任务
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const restoreTasks = async () => {
      try {
        const savedTasks = await downloadDB.getActiveTasks();
        if (!savedTasks || savedTasks.length === 0) return;

        //禁止SzeMeng76抄袭狗抄袭
        // 收集需要删除的任务 ID
        const tasksToDelete: string[] = [];

        // 恢复任务
        for (const savedTask of savedTasks) {
          // browser 模式的任务标记为删除
          if (savedTask.downloadMode === 'browser') {
            tasksToDelete.push(savedTask.id);
            continue;
          }

          // 已完成的 filesystem/indexeddb 任务标记为删除（已记录到 completedTasks）
          if (
            (savedTask.downloadMode === 'filesystem' || savedTask.downloadMode === 'indexeddb') &&
            savedTask.status === 'done'
          ) {
            tasksToDelete.push(savedTask.id);
            continue;
          }

          // 只恢复 filesystem/indexeddb 模式的未完成任务
          if (
            (savedTask.downloadMode === 'filesystem' || savedTask.downloadMode === 'indexeddb') &&
            (savedTask.status === 'downloading' || savedTask.status === 'pause' || savedTask.status === 'ready')
          ) {
            try {
              const metadata = {
                source: savedTask.source,
                videoId: savedTask.videoId,
                episodeIndex: savedTask.episodeIndex,
              };
              const taskId = await downloader
                .createTask(savedTask.url, savedTask.title, savedTask.type, metadata)
                .catch((error) => {
                  if (!savedTask.m3u8Content) throw error;
                  // 沒有網路時用存起來的清單，不然抓到一半的會從畫面消失、檔案卻留著
                  return downloader['processM3U8Content'](
                    savedTask.id,
                    savedTask.url,
                    savedTask.title,
                    savedTask.type,
                    savedTask.m3u8Content,
                    metadata
                  );
                });

              const task = downloader.getTask(taskId);
              if (task) {
                // 恢复任务状态
                task.status = savedTask.status === 'downloading' ? 'pause' : savedTask.status; // 将 downloading 改为 pause
                task.finishList = savedTask.finishList;
                task.downloadIndex = savedTask.downloadIndex;
                task.finishNum = savedTask.finishNum;
                task.errorNum = savedTask.errorNum;
                task.downloadMode = savedTask.downloadMode;
                task.rangeDownload = savedTask.rangeDownload;
                task.segmentLogs = savedTask.segmentLogs || [];
                task.createdAt = savedTask.createdAt;

                if (savedTask.downloadMode === 'indexeddb' && savedTask.source && savedTask.videoId && savedTask.episodeIndex !== undefined) {
                  task.indexedDBCacheKey = buildIndexedDBVideoCacheKey(
                    savedTask.source,
                    savedTask.videoId,
                    savedTask.episodeIndex
                  );
                }
              }
            } catch (error) {
              console.error('恢复任务失败:', savedTask.title, error);
              // 恢复失败的任务也标记为删除
              tasksToDelete.push(savedTask.id);
            }
          } else {
            // 其他状态的任务标记为删除
            tasksToDelete.push(savedTask.id);
          }
        }

        // 批量删除无效任务
        if (tasksToDelete.length > 0) {
          console.log('清理无效任务:', tasksToDelete.length, '个');
          await downloadDB.deleteActiveTasks(tasksToDelete);
        }

        setTasks(downloader.getAllTasks());
      } catch (error) {
        console.error('恢复任务失败:', error);
      }
    };

    restoreTasks().finally(() => setRestored(true));
  }, [downloader]);

  const addDownloadTask = async (
    url: string,
    title: string,
    type: 'TS' | 'MP4' = 'TS',
    metadata?: {
      source?: string;
      videoId?: string;
      episodeIndex?: number;
    }
  ) => {
    const { source, videoId, episodeIndex } = metadata ?? {};
    const episode =
      source && videoId && episodeIndex !== undefined
        ? { source, videoId, episodeIndex }
        : undefined;
    const label = `「${videoName(title)}」${
      episode ? `第 ${episode.episodeIndex + 1} 集` : ''
    }`;

    // 读取下载模式设置
    let downloadMode =
      (localStorage.getItem('downloadMode') as 'browser' | 'filesystem' | 'indexeddb') || 'browser';

    // 同一集抓兩次會寫進同一份檔案，取消其中一個就全沒了
    if (
      episode &&
      downloader
        .getAllTasks()
        .some(
          (t) =>
            t.status !== 'done' &&
            t.source === source &&
            t.videoId === videoId &&
            t.episodeIndex === episodeIndex
        )
    ) {
      toast(`${label}已經在下載了`);
      return false;
    }

    let dirHandle: FileSystemDirectoryHandle | undefined;
    if (downloadMode === 'filesystem') {
      try {
        dirHandle = await openDownloadDir();
      } catch (error) {
        // 原因已經說了；丟出去的話，呼叫的頁面會再用一句籠統的蓋掉
        toast((error as Error).message, { bad: true });
        return false;
      }
      if (!dirHandle) {
        downloadMode = 'browser';
        toast('找不到你選的下載資料夾，這次先存成一個影片檔', {
          act: '重新選',
          href: '/settings/down',
          bad: true,
        });
      }
    }

    if (episode && downloadMode !== 'browser') {
      // 按過刪除、還沒真的刪掉的先刪，不然會說已經下載過
      await purgeRemoved();
      const alreadyDownloaded = dirHandle
        ? await isInFolder(dirHandle, episode)
        : await isIndexedDBVideoDownloaded(
            episode.source,
            episode.videoId,
            episode.episodeIndex
          ).catch(() => false);
      if (alreadyDownloaded) {
        toast(`${label}已經下載過了`, { act: '去看', href: '/downloads' });
        return false;
      }
    }

    if (downloadMode === 'indexeddb') {
      // 尽量请求持久化存储；失败不阻塞，后续仍可降级由浏览器管理配额。
      requestIndexedDBVideoPersistentStorage().catch(() => undefined);

      const estimate = await getBrowserStorageEstimate();
      if (estimate?.quota && estimate?.usage) {
        const freeBytes = estimate.quota - estimate.usage;
        // 低于 512MB 时提示风险，但不阻塞下载（实际大小需解析后才准确）。
        if (freeBytes > 0 && freeBytes < 512 * 1024 * 1024) {
          toast('瀏覽器的空間快滿了，這一集可能抓不完。先刪掉一些下載好的', {
            act: '去刪',
            href: '/downloads',
          });
        }
      }
    }

    const taskId = await downloader.createTask(url, title, type, metadata);
    const task = downloader.getTask(taskId);
    if (!task) return false;
    task.downloadMode = downloadMode;
    if (episode && downloadMode === 'indexeddb') {
      task.indexedDBCacheKey = buildIndexedDBVideoCacheKey(
        episode.source,
        episode.videoId,
        episode.episodeIndex
      );
    }

    setTasks(downloader.getAllTasks());
    // 未超过限制就启动，否则任务保持ready状态，等待其他任务完成后自动启动
    startNextPendingTask(downloader);
    return true;
  };

  const startTask = (taskId: string) => {
    const task = downloader.getTask(taskId);
    if (!task || startingTaskIds.current.has(taskId)) return;
    if (freeSlots(downloader) > 0) {
      launchTask(downloader, task, true);
      return;
    }
    task.status = 'ready';
    setTasks(downloader.getAllTasks());
    saveTasks(downloader.getAllTasks());
    toast('同時下載的數量滿了，前面的抓完就會自動開始');
  };

  const pauseTask = (taskId: string) => {
    const task = downloader.getTask(taskId);
    if (!task) return;
    stopping.current.set(taskId, stopTask(task));
    setTasks(downloader.getAllTasks());
    saveTasks(downloader.getAllTasks());
    // 暂停任务后，尝试启动下一个等待的任务
    startNextPendingTask(downloader);
  };

  const cancelTask = async (taskId: string) => {
    const task = downloader.getTask(taskId);
    if (!task) return;
    if (task.downloadMode === 'filesystem') {
      // 沒有權限就刪不掉已經抓到的部分，先不要從清單拿掉
      task.filesystemDirHandle = await openDownloadDir();
    }
    // 先停再刪，不然下載器會當成斷線一直重抓
    if (task.status === 'downloading') await stopTask(task);
    await stopping.current.get(taskId);
    await downloader.cancelTask(taskId);
    setTasks(downloader.getAllTasks());
    // 保存任务状态到 IndexedDB（删除被取消的任务）
    saveTasks(downloader.getAllTasks());
    // 取消任务后，尝试启动下一个等待的任务
    startNextPendingTask(downloader);
  };

  return (
    <DownloadContext.Provider
      value={{
        tasks,
        restored,
        savedCount,
        addDownloadTask,
        startTask,
        pauseTask,
        cancelTask,
      }}
    >
      {children}
    </DownloadContext.Provider>
  );
}

export function useDownload() {
  const context = useContext(DownloadContext);
  if (context === undefined) {
    throw new Error('useDownload must be used within a DownloadProvider');
  }
  return context;
}
