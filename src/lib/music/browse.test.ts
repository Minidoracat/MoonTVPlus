/** @jest-environment jsdom */

import {
  addPage,
  chartKind,
  getMusic,
  groupBoards,
  nextSource,
  pageCount,
  readCache,
  songTime,
  writeCache,
} from './browse';
import type { Song } from './types';

const names = (boards: { name: string }[]) => boards.map(({ name }) => name);
const song = (more: Partial<Song>): Song => ({
  id: '1',
  name: '歌',
  artist: '人',
  platform: 'wy',
  ...more,
});

describe('排行榜分類', () => {
  const list = [
    '热歌榜',
    '云音乐说唱榜',
    '飙升榜',
    '美国Billboard榜',
    '听歌识曲榜',
    '新歌榜',
    '原创榜',
    '韩国Melon榜',
    '云音乐韩语说唱榜',
  ].map((name) => ({ name }));

  it('四種主要榜單照固定順序排前面，其餘分到曲風、語言、其他', () => {
    const { main, style, language, other } = groupBoards(list);
    expect(names(main)).toEqual(['飙升榜', '新歌榜', '热歌榜', '原创榜']);
    expect(names(style)).toEqual(['云音乐说唱榜']);
    expect(names(language)).toEqual([
      '美国Billboard榜',
      '韩国Melon榜',
      '云音乐韩语说唱榜',
    ]);
    expect(names(other)).toEqual(['听歌识曲榜']);
  });

  it('名稱都對不上時拿前四張當主要榜單，一張都不少', () => {
    const odd = ['甲', '乙', '丙', '丁', '戊'].map((name) => ({ name }));
    const { main, style, language, other } = groupBoards(odd);
    expect(names(main)).toEqual(['甲', '乙', '丙', '丁']);
    expect([...style, ...language, ...other]).toEqual([{ name: '戊' }]);
  });

  it('只有名稱完全對上的才有自己的圖形', () => {
    expect(['飆升榜', '尖叫新歌榜', '热歌榜', '原創榜'].map(chartKind)).toEqual(
      [0, 1, 2, 3]
    );
    expect(chartKind('抖音热歌榜')).toBe(-1);
  });
});

describe('總頁數', () => {
  it('來源有給總數才算得出來', () => {
    expect(pageCount(61, 30, 30)).toBe(3);
    expect(pageCount(12, 30, 12)).toBe(1);
  });

  it('來源沒給、給假的，就說不知道', () => {
    expect(pageCount(99999, 30, 30)).toBeNull();
    expect(pageCount(30, 30, 30)).toBeNull();
    expect(pageCount(30, 0, 30)).toBeNull();
  });
});

describe('接上下一頁', () => {
  const songs = (...ids: string[]) => ids.map((songId) => ({ songId }));

  it('重疊的歌不重複列，後面還有就繼續', () => {
    expect(addPage(songs('甲', '乙'), songs('乙', '丙'), true)).toEqual({
      items: songs('甲', '乙', '丙'),
      more: true,
    });
  });

  it('來源一直回同一批還說有下一頁，就停下來', () => {
    expect(addPage(songs('甲', '乙'), songs('甲', '乙'), true)).toEqual({
      items: songs('甲', '乙'),
      more: false,
    });
  });
});

it('歌曲長度：寫好的時間、秒數、沒給', () => {
  expect(songTime(song({ durationText: '04:09' }))).toBe('4:09');
  expect(songTime(song({ duration: 249 }))).toBe('4:09');
  expect(songTime(song({ durationText: '00:00' }))).toBe('');
  expect(songTime(song({}))).toBe('');
});

it('下一個來源：找歌手、專輯時只在找得到的兩個之間換', () => {
  expect(nextSource('wy', true)).toBe('tx');
  expect(nextSource('tx', true)).toBe('wy');
  expect(nextSource('tx')).not.toBe('tx');
});

describe('讀取', () => {
  const answer = (ok: boolean, body: unknown) =>
    Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);
  const fetchMock = jest.fn<Promise<Response>, [string]>();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('HTTP 200 但 success 是 false 也算讀不到', async () => {
    fetchMock.mockReturnValue(
      answer(true, { success: false, error: { message: '來源沒有回應' } })
    );
    await expect(getMusic('discovery/boards')).rejects.toThrow('來源沒有回應');
  });

  it('同一份排行榜同時要兩次只問一次；自己的歌單每次都問', async () => {
    fetchMock.mockReturnValue(answer(true, { success: true, data: 1 }));
    await Promise.all([getMusic('discovery/x'), getMusic('discovery/x')]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await Promise.all([getMusic('playlists'), getMusic('playlists')]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('存超過一小時的還拿得到，但標成要重讀', () => {
    writeCache('k', ['a']);
    expect(readCache('k')).toEqual({ data: ['a'], fresh: true });
    localStorage.setItem(
      'k',
      JSON.stringify({ data: ['a'], timestamp: Date.now() - 3_600_001 })
    );
    expect(readCache('k')).toEqual({ data: ['a'], fresh: false });
    localStorage.setItem('k', '{壞掉');
    expect(readCache('k')).toBeNull();
  });
});
