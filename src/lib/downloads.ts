import { getAuthInfoFromBrowserCookie } from './auth';
import { type CompletedTask, downloadDB } from './download-db';
import {
  buildIndexedDBVideoCacheKey,
  deleteIndexedDBVideoCacheByEpisode,
  getIndexedDBVideoManifestByEpisode,
  getIndexedDBVideoSegments,
} from './indexeddb-video-cache';

/** 站上主機的下載只有站長和管理員能用，而且要站長開了這個功能 */
export const canUseServer = () =>
  typeof window !== 'undefined' &&
  !!window.RUNTIME_CONFIG?.ENABLE_OFFLINE_DOWNLOAD &&
  /^(owner|admin)$/.test(getAuthInfoFromBrowserCookie()?.role ?? '');

/** 下載名稱存成「片名_第N集」，這裡拿回片名 */
export const videoName = (title: string) => {
  const name = title.replace(/[_\s-]*第\s*\d+\s*集.*$/u, '');
  // 沒有「第N集」才找 EP03，不然片名裡的「Code 8」會被切掉
  const short =
    name === title ? title.replace(/[_\s-]*EP?\s*\d+.*$/iu, '') : name;
  return short.trim() || title;
};

export const sizeText = (bytes = 0) => {
  if (!bytes) return '';
  const mb = bytes / 1024 ** 2;
  return mb < 1000
    ? `${Math.max(1, Math.round(mb))} MB`
    : `${(mb / 1024).toFixed(1)} GB`;
};

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** 今天、昨天、12 月 3 日、2025 年 12 月 3 日 */
export const dayText = (time: number, now = Date.now()) => {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86400000);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  const date = new Date(time);
  const year = date.getFullYear();
  return `${year === new Date(now).getFullYear() ? '' : `${year} 年 `}${
    date.getMonth() + 1
  } 月 ${date.getDate()} 日`;
};

export const clockText = (time: number, seconds = false) =>
  new Date(time).toLocaleTimeString('zh-TW', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds && { second: '2-digit' }),
  });

/** 每個下載最近的進度：[時間, 抓到幾段] */
export type Samples = Map<string, [number, number][]>;
const SPAN = 60000;

/** 記下這一刻的進度，照最近一分鐘的速度估還要幾秒；還估不出來是 null */
export const secondsLeft = (
  samples: Samples,
  id: string,
  got: number,
  total: number,
  now = Date.now()
) => {
  const list = samples.get(id) ?? [];
  samples.set(id, list);
  if (list.length && got < list[list.length - 1][1]) list.length = 0;
  if (!list.length || now - list[list.length - 1][0] >= 1000) {
    list.push([now, got]);
  }
  while (list.length > 2 && now - list[1][0] >= SPAN) list.shift();
  const [since, before] = list[0];
  if (now - since < 3000 || got <= before) return null;
  return ((total - got) * (now - since)) / (got - before) / 1000;
};

export const leftText = (seconds: number | null) => {
  if (seconds === null) return '';
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 2) return '還要不到 1 分鐘';
  if (minutes < 60) return `還要 ${minutes} 分鐘`;
  const rest = minutes % 60;
  return `還要 ${Math.floor(minutes / 60)} 小時${rest ? ` ${rest} 分鐘` : ''}`;
};

/** 同一部片的放一組、照集數排；組照傳進來的先後 */
export const groupByVideo = <
  T extends { source: string; videoId: string; episodeIndex: number }
>(
  tasks: T[]
) => {
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    const key = `${task.source}+${task.videoId}`;
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }
  return Array.from(groups, ([key, items]) => ({
    key,
    items: items.sort((a, b) => a.episodeIndex - b.episodeIndex),
  }));
};

type Permission = (options: { mode: string }) => Promise<string>;
type PickedDir = FileSystemDirectoryHandle & {
  queryPermission: Permission;
  requestPermission: Permission;
};

/** 這一集存在哪個資料夾。沒記到的當成現在選的那個 */
const dirOf = async (task?: CompletedTask) =>
  (task?.dir ?? (await downloadDB.readDownloadDir())) as PickedDir | undefined;

/**
 * 選好的下載資料夾（有給 task 就是那一集存的那個）；沒選過是 undefined，
 * 沒有權限會丟出可以直接給人看的說明。
 * 重開瀏覽器後權限要重新問，而且只有在使用者剛按下按鈕時才問得出來。
 */
export const openDownloadDir = async (
  mode: 'read' | 'readwrite' = 'readwrite',
  task?: CompletedTask
) => {
  const dir = await dirOf(task);
  if (!dir) return undefined;
  const answer = await dir.requestPermission({ mode }).catch(() => 'denied');
  if (answer !== 'granted') {
    throw new Error(
      '瀏覽器沒有讓這個網站用你選的下載資料夾。再按一次，跳出詢問時選「允許」'
    );
  }
  return dir;
};

/** 先把這幾集要用的資料夾權限問好。問過的不會再跳 */
export const openDirs = async (
  tasks: CompletedTask[],
  mode?: 'read' | 'readwrite'
) => {
  for (const task of tasks) {
    if (task.downloadMode === 'filesystem') await openDownloadDir(mode, task);
  }
};

type Episode = Pick<CompletedTask, 'source' | 'videoId' | 'episodeIndex'>;

/** 檔案放在 來源/片子代號/ep第幾集 */
const videoDir = async (dir: FileSystemDirectoryHandle, episode: Episode) =>
  (await dir.getDirectoryHandle(episode.source)).getDirectoryHandle(
    episode.videoId
  );

/** 已經抓完、放在選好的資料夾裡 */
export const isInFolder = async (
  dir: FileSystemDirectoryHandle,
  { source, videoId, episodeIndex }: Episode
) => {
  try {
    const video = await videoDir(dir, { source, videoId, episodeIndex });
    const episode = await video.getDirectoryHandle(`ep${episodeIndex + 1}`);
    // 播放清單是最後才寫的，有它才算抓完
    await episode.getFileHandle('playlist.m3u8');
    return true;
  } catch {
    return false;
  }
};

const removeFiles = async (task: CompletedTask) => {
  if (task.downloadMode === 'indexeddb') {
    await deleteIndexedDBVideoCacheByEpisode(
      task.source,
      task.videoId,
      task.episodeIndex
    );
  } else if (task.downloadMode === 'filesystem') {
    const dir = await dirOf(task);
    if (!dir) return;
    // 只看有沒有，不問：清檔案時使用者不一定剛按了按鈕，這時問一定被拒絕
    if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      throw new Error('還沒有資料夾的權限');
    }
    try {
      const video = await videoDir(dir, task);
      await video.removeEntry(`ep${task.episodeIndex + 1}`, {
        recursive: true,
      });
    } catch (error) {
      // 自己從資料夾刪掉的也算刪好了
      if ((error as Error).name !== 'NotFoundError') throw error;
    }
  }
};

/** 按了刪除、還可以復原的下載。分頁關掉也記得，下次打開再真的刪 */
const REMOVED_KEY = 'downloadsRemoved';

export const readRemoved = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(REMOVED_KEY) ?? '[]');
  } catch {
    return [];
  }
};

const writeRemoved = (ids: string[]) =>
  ids.length
    ? localStorage.setItem(REMOVED_KEY, JSON.stringify(ids))
    : localStorage.removeItem(REMOVED_KEY);

export const markRemoved = (ids: string[]) =>
  writeRemoved([...readRemoved(), ...ids]);

export const undoRemoved = (ids: string[]) =>
  writeRemoved(readRemoved().filter((id) => !ids.includes(id)));

const UNDO_LOCK = 'downloads-undo';
/** 這個分頁拿著幾把鎖，也就是還有幾批可以復原。自己的這幾批，要空出位子時可以先刪 */
let undoing = 0;

/** 畫面上還留著「復原」。拿著鎖，別的分頁才知道先不要清；分頁關掉瀏覽器會自己放掉 */
export const holdUndo = () => {
  let release!: () => void;
  const over = new Promise<void>((done) => {
    release = done;
  });
  void navigator.locks?.request(UNDO_LOCK, { mode: 'shared' }, async () => {
    undoing += 1;
    await over;
    undoing -= 1;
  });
  return release;
};

/** 別的分頁還留著「復原」：拿著鎖的比這個分頁自己的還多 */
const undoingElsewhere = async () => {
  const locks = await navigator.locks?.query();
  const held = locks?.held?.filter((lock) => lock.name === UNDO_LOCK) ?? [];
  return held.length > undoing;
};

const purge = async (only?: string[]) => {
  const ids = readRemoved().filter((id) => only?.includes(id) ?? true);
  const left: string[] = [];
  let gone = 0;
  if (!ids.length || (!only && (await undoingElsewhere()))) {
    return { gone, left };
  }
  const tasks = await downloadDB.getCompletedTasks();
  for (const id of ids) {
    // 刪前面幾集的時候，這一集可能剛按了復原
    if (!readRemoved().includes(id)) continue;
    const task = tasks.find((item) => item.id === id);
    try {
      if (task) {
        await removeFiles(task);
        await downloadDB.deleteCompletedTasks([id]);
        gone += 1;
      }
      undoRemoved([id]);
    } catch (error) {
      console.error('刪除下載的檔案失敗:', task?.title, error);
      left.push(id);
    }
  }
  return { gone, left };
};

let purging: Promise<unknown> = Promise.resolve();

/**
 * 真的把按過刪除的檔案和紀錄刪掉；only 是只刪這幾集。
 * gone 是刪了幾集，left 是刪不掉的，仍然算按過刪除。
 */
export const purgeRemoved = (only?: string[]) => {
  // 排隊做：離開又馬上回來時，兩次同時刪同一個資料夾，後面那次會出錯
  const run = purging.then(() => purge(only));
  purging = run.catch(() => undefined);
  return run;
};

/** 新的在前。同一集重抓過會有兩筆指到同一份檔案，只留新的，不然刪舊的會把檔案一起刪掉 */
export const readDownloads = async () => {
  const seen = new Set<string>();
  const old: string[] = [];
  const tasks = (await downloadDB.getCompletedTasks()).filter((task) => {
    const { downloadMode, source, videoId, episodeIndex } = task;
    const key = [downloadMode, source, videoId, episodeIndex].join('+');
    if (seen.has(key)) old.push(task.id);
    return !seen.has(key) && seen.add(key);
  });
  if (old.length) await downloadDB.deleteCompletedTasks(old);
  return tasks;
};

const readParts = async (task: CompletedTask): Promise<BlobPart[]> => {
  if (task.downloadMode !== 'filesystem') {
    const { source, videoId, episodeIndex } = task;
    const manifest = await getIndexedDBVideoManifestByEpisode(
      source,
      videoId,
      episodeIndex
    );
    const segments = await getIndexedDBVideoSegments(
      manifest?.cacheKey ??
        buildIndexedDBVideoCacheKey(source, videoId, episodeIndex)
    );
    return segments.map((segment) => segment.data);
  }
  const dir = await dirOf(task);
  if (!dir) return [];
  const video = await videoDir(dir, task);
  const folder = await video.getDirectoryHandle(`ep${task.episodeIndex + 1}`);
  const files: File[] = [];
  for await (const entry of folder.values()) {
    if (entry.kind === 'file' && /^segment_\d+\.ts$/i.test(entry.name)) {
      files.push(await (entry as FileSystemFileHandle).getFile());
    }
  }
  return files.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true })
  );
};

/** 檔名不能有的字換成底線；同名的加 _2 */
export const exportName = (
  task: Pick<
    CompletedTask,
    'title' | 'videoTitle' | 'episodeIndex' | 'episodeTitle'
  >,
  used: Set<string>
) => {
  const parts = [
    task.videoTitle || videoName(task.title),
    `第${task.episodeIndex + 1}集`,
    task.episodeTitle,
  ];
  const base =
    parts
      .filter(Boolean)
      .join('_')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'download';
  let name = `${base}.ts`;
  for (let n = 2; used.has(name); n += 1) name = `${base}_${n}.ts`;
  used.add(name);
  return name;
};

/** 每一集存成一個 .ts 檔，回傳沒存成功的 */
export const exportFiles = async (tasks: CompletedTask[]) => {
  await openDirs(tasks, 'read');
  const used = new Set<string>();
  const failed: CompletedTask[] = [];
  for (const task of tasks) {
    try {
      const parts = await readParts(task);
      if (!parts.length) throw new Error('找不到影片的檔案');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(parts, { type: 'video/MP2T' }));
      link.download = exportName(task, used);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      console.error('存成檔案失敗:', task.title, error);
      failed.push(task);
    }
  }
  return failed;
};
