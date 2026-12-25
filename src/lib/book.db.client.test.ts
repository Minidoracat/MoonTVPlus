import {
  deleteBookReadRecord,
  getAllBookReadRecords,
  saveBookReadRecord,
} from './book.db.client';
import type { BookReadRecord } from './book.types';

const mockFetch = jest.fn();
jest.mock('./db.client', () => ({
  fetchWithAuth: (...args: unknown[]) => mockFetch(...args),
  generateStorageKey: (source: string, id: string) => `${source}+${id}`,
}));

const KEY = 'moontv_book_history';
const record = (bookId: string) =>
  ({ sourceId: 's', bookId, saveTime: 1 } as BookReadRecord);
/** 換到下一頁時會看到哪幾本；伺服器一直連不上，看到的就是這台裝置存的 */
const nextPage = async () => {
  mockFetch.mockRejectedValue(new Error('斷網'));
  return Object.keys(await getAllBookReadRecords());
};

const useStorage = (STORAGE_TYPE: string) =>
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE } });

const seen: string[][] = [];
window.addEventListener('bookHistoryUpdated', (event) => {
  if (event instanceof CustomEvent) seen.push(Object.keys(event.detail));
});

beforeEach(() => {
  useStorage('redis');
  localStorage.setItem(KEY, JSON.stringify({ 's+a': record('a') }));
  mockFetch.mockReset();
  seen.length = 0;
});

describe('電子書紀錄：伺服器收下了，這台裝置存的才跟著改', () => {
  it('刪除失敗：換一頁紀錄還在，也不通知別的畫面', async () => {
    mockFetch.mockRejectedValue(new Error('斷網'));
    await expect(deleteBookReadRecord('s', 'a')).rejects.toThrow('斷網');
    expect(await nextPage()).toEqual(['s+a']);
    expect(seen).toEqual([]);
  });

  it('復原失敗：換一頁紀錄不會自己冒出來', async () => {
    mockFetch.mockRejectedValue(new Error('斷網'));
    await expect(saveBookReadRecord('s', 'b', record('b'))).rejects.toThrow();
    expect(await nextPage()).toEqual(['s+a']);
    expect(seen).toEqual([]);
  });

  it('成功就改，並通知別的畫面', async () => {
    mockFetch.mockResolvedValue({});
    await saveBookReadRecord('s', 'b', record('b'));
    await deleteBookReadRecord('s', 'a');
    expect(seen).toEqual([['s+a', 's+b'], ['s+b']]);
    expect(await nextPage()).toEqual(['s+b']);
  });

  it('一筆還在等、最後失敗，不會蓋掉中間存好的另一筆', async () => {
    let fail = (_: Error) => undefined as void;
    mockFetch.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const deleting = deleteBookReadRecord('s', 'a');
    mockFetch.mockResolvedValueOnce({});
    await saveBookReadRecord('s', 'b', record('b'));
    fail(new Error('逾時'));
    await expect(deleting).rejects.toThrow('逾時');
    expect(await nextPage()).toEqual(['s+a', 's+b']);
  });

  it('關掉分頁時的最後一筆，呼叫的當下就送出', () => {
    mockFetch.mockReturnValue(new Promise(() => undefined));
    void saveBookReadRecord('s', 'b', record('b'));
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ keepalive: true });
  });

  it('沒有資料庫的站直接存在這台裝置', async () => {
    useStorage('localstorage');
    await saveBookReadRecord('s', 'b', record('b'));
    await deleteBookReadRecord('s', 'a');
    expect(Object.keys(await getAllBookReadRecords())).toEqual(['s+b']);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
