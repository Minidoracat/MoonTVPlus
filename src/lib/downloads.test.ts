import { type CompletedTask, downloadDB } from './download-db';
import {
  type Samples,
  dayText,
  exportName,
  groupByVideo,
  holdUndo,
  leftText,
  markRemoved,
  purgeRemoved,
  secondsLeft,
  sizeText,
  undoRemoved,
  videoName,
} from './downloads';
import { deleteIndexedDBVideoCacheByEpisode } from './indexeddb-video-cache';

jest.mock('./download-db', () => ({
  downloadDB: {
    getCompletedTasks: jest.fn(),
    deleteCompletedTasks: jest.fn(),
    readDownloadDir: jest.fn(),
  },
}));
jest.mock('./indexeddb-video-cache', () => ({
  deleteIndexedDBVideoCacheByEpisode: jest.fn(),
}));

describe('下載', () => {
  it('從下載名稱拿回片名，不切掉片名裡的數字', () => {
    expect(videoName('夜航燈塔_第9集')).toBe('夜航燈塔');
    expect(videoName('Code 8_第1集')).toBe('Code 8');
    expect(videoName('夜航燈塔 EP03')).toBe('夜航燈塔');
    expect(videoName('第1集')).toBe('第1集');
  });

  it('照最近的速度估還要多久', () => {
    const samples: Samples = new Map();
    expect(secondsLeft(samples, 'a', 100, 1000, 0)).toBeNull();
    // 才過 1 秒還估不準
    expect(secondsLeft(samples, 'a', 110, 1000, 1000)).toBeNull();
    expect(secondsLeft(samples, 'a', 200, 1000, 10000)).toBe(80);
    // 重新開始，進度倒退
    expect(secondsLeft(samples, 'a', 0, 1000, 11000)).toBeNull();
  });

  it('只看最近一分鐘，前面卡住的時間不算', () => {
    const samples: Samples = new Map();
    for (let t = 0; t <= 300; t += 10) {
      secondsLeft(samples, 'a', t < 200 ? 10 : 10 + (t - 200), 1000, t * 1000);
    }
    expect(secondsLeft(samples, 'a', 110, 1000, 300000)).toBeCloseTo(890);
  });

  it('時間、大小、日期的寫法', () => {
    expect(leftText(null)).toBe('');
    expect(leftText(20)).toBe('還要不到 1 分鐘');
    expect(leftText(230)).toBe('還要 4 分鐘');
    expect(leftText(3600)).toBe('還要 1 小時');
    expect(leftText(5400)).toBe('還要 1 小時 30 分鐘');
    expect(sizeText(0)).toBe('');
    expect(sizeText(314 * 1024 ** 2)).toBe('314 MB');
    expect(sizeText(1.4 * 1024 ** 3)).toBe('1.4 GB');
    const now = new Date(2026, 11, 9, 0, 30).getTime();
    expect(dayText(new Date(2026, 11, 8, 23, 50).getTime(), now)).toBe('昨天');
    expect(dayText(new Date(2025, 0, 2).getTime(), now)).toBe(
      '2025 年 1 月 2 日'
    );
  });

  it('同一部放一組、照集數排，組照傳進來的先後', () => {
    const task = (source: string, videoId: string, episodeIndex: number) => ({
      source,
      videoId,
      episodeIndex,
    });
    const groups = groupByVideo([
      task('b', '1', 4),
      task('a', '1', 0),
      task('b', '1', 2),
    ]);
    expect(groups.map((group) => group.key)).toEqual(['b+1', 'a+1']);
    expect(groups[0].items.map((item) => item.episodeIndex)).toEqual([2, 4]);
  });

  it('存成檔案的檔名不能有特殊字，也不能重複', () => {
    const used = new Set<string>();
    const task = { title: 'A/B: C_第2集', episodeIndex: 1 };
    expect(exportName(task, used)).toBe('A_B_ C_第2集.ts');
    expect(exportName(task, used)).toBe('A_B_ C_第2集_2.ts');
  });
});

describe('刪除下載', () => {
  const db = jest.mocked(downloadDB);
  const removeCache = jest.mocked(deleteIndexedDBVideoCacheByEpisode);
  let rows: CompletedTask[];
  const add = (id: string, downloadMode: 'indexeddb' | 'filesystem') =>
    rows.push({
      id,
      title: id,
      source: 's',
      videoId: 'v',
      episodeIndex: rows.length,
      completedAt: 0,
      downloadMode,
    });
  const left = () => rows.map((row) => row.id);

  beforeEach(() => {
    localStorage.clear();
    rows = [];
    db.getCompletedTasks.mockImplementation(async () => [...rows]);
    db.deleteCompletedTasks.mockImplementation(async (ids) => {
      rows = rows.filter((row) => !ids.includes(row.id));
    });
    removeCache.mockReset();
  });

  it('連刪兩批時只刪指定的那一批，另一批還能復原', async () => {
    for (const id of ['a1', 'a2', 'b1']) add(id, 'indexeddb');
    markRemoved(['a1', 'a2']);
    markRemoved(['b1']);
    expect(await purgeRemoved(['a1', 'a2'])).toEqual({ gone: 2, left: [] });
    expect(left()).toEqual(['b1']);
    undoRemoved(['b1']);
    expect(await purgeRemoved()).toEqual({ gone: 0, left: [] });
    expect(left()).toEqual(['b1']);
  });

  it('刪到一半按復原，還沒輪到的不刪', async () => {
    for (const id of ['a1', 'a2']) add(id, 'indexeddb');
    markRemoved(['a1', 'a2']);
    removeCache.mockImplementationOnce(async () => undoRemoved(['a1', 'a2']));
    expect(await purgeRemoved()).toEqual({ gone: 1, left: [] });
    expect(left()).toEqual(['a2']);
  });

  it('別的分頁還留著「復原」時先不清，那邊關掉了才清', async () => {
    add('a1', 'indexeddb');
    markRemoved(['a1']);
    const query = jest.fn().mockResolvedValue({
      held: [{ name: 'downloads-undo' }],
    });
    Object.assign(navigator, { locks: { query } });
    expect(await purgeRemoved()).toEqual({ gone: 0, left: [] });
    expect(left()).toEqual(['a1']);
    query.mockResolvedValue({ held: [] });
    expect(await purgeRemoved()).toEqual({ gone: 1, left: [] });
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('兩個分頁都留著「復原」時也不清；只剩自己的才先刪掉空出位子', async () => {
    add('a1', 'indexeddb');
    markRemoved(['a1']);
    const lock = { name: 'downloads-undo' };
    const query = jest.fn().mockResolvedValue({ held: [lock] });
    let granted!: () => Promise<void>;
    const request = jest.fn((_name, _options, hold) => {
      granted = hold;
    });
    Object.assign(navigator, { locks: { query, request } });
    const over = holdUndo();
    // 自己的還沒拿到，現在拿著的是別的分頁
    expect(await purgeRemoved()).toEqual({ gone: 0, left: [] });
    void granted();
    query.mockResolvedValue({ held: [lock, lock] });
    expect(await purgeRemoved()).toEqual({ gone: 0, left: [] });
    query.mockResolvedValue({ held: [lock] });
    expect(await purgeRemoved()).toEqual({ gone: 1, left: [] });
    over();
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('沒有資料夾權限時不詢問，留著下次再刪，不擋別的', async () => {
    add('f1', 'filesystem');
    add('b1', 'indexeddb');
    const requestPermission = jest.fn();
    const queryPermission = jest.fn().mockResolvedValue('prompt');
    const removeEntry = jest.fn();
    const folder = { getDirectoryHandle: async () => ({ removeEntry }) };
    db.readDownloadDir.mockResolvedValue({
      queryPermission,
      requestPermission,
      getDirectoryHandle: async () => folder,
    } as unknown as FileSystemDirectoryHandle);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    markRemoved(['f1', 'b1']);
    expect(await purgeRemoved()).toEqual({ gone: 1, left: ['f1'] });
    expect(requestPermission).not.toHaveBeenCalled();
    queryPermission.mockResolvedValue('granted');
    expect(await purgeRemoved()).toEqual({ gone: 1, left: [] });
    expect(removeEntry).toHaveBeenCalledWith('ep1', { recursive: true });
    expect(left()).toEqual([]);
  });
});
