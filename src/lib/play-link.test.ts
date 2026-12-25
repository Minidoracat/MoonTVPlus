import type { PlayRecord } from './db.client';
import {
  landOn,
  playHref,
  recordProgress,
  recordTarget,
  resumeSpot,
} from './play-link';

const record = {
  title: '夜航燈塔',
  source_name: '來源一',
  cover: '',
  year: '2026',
  index: 8,
  total_episodes: 12,
  play_time: 750,
  total_time: 2700,
  save_time: 1,
  search_title: '夜航燈塔 ',
} as PlayRecord;

describe('播放頁網址', () => {
  it('有來源就指定來源，代號裡的加號要留著', () => {
    const url = playHref(recordTarget('src+a+b', record));
    const params = new URLSearchParams(url.split('?')[1]);
    expect(url.startsWith('/play?')).toBe(true);
    expect(params.get('source')).toBe('src');
    expect(params.get('id')).toBe('a+b');
    expect(params.get('stitle')).toBe('夜航燈塔');
    expect(params.get('stype')).toBe('tv');
  });

  it('只有片名就照片名找', () => {
    const params = new URLSearchParams(
      playHref({ title: 'A&B', prefer: true }).split('?')[1]
    );
    expect(params.get('title')).toBe('A&B');
    expect(params.get('source')).toBeNull();
    expect(params.get('prefer')).toBe('true');
  });

  it('短劇走直式播放頁，在觀影室裡走一般播放頁', () => {
    const target = { title: 'x', source: 's', id: '1', isDuanju: true };
    expect(playHref(target).startsWith('/duanju/play?')).toBe(true);
    expect(playHref(target, true).startsWith('/play?')).toBe(true);
  });

  it('直播去直播頁', () => {
    expect(
      playHref({ title: 'x', source: 'live_a', id: 'live_b', origin: 'live' })
    ).toBe('/live?source=a&id=b');
  });
});

describe('看到哪裡', () => {
  it('寫第幾集、還有幾分鐘', () => {
    expect(recordProgress(record)).toEqual({
      episode: '第 8 集',
      left: '還有 33 分鐘',
      progress: 750 / 2700,
    });
  });

  it('電影不寫集數；不知道片長就寫看到幾分鐘；看完寫看完了', () => {
    const movie = { ...record, total_episodes: 1 };
    expect(recordProgress(movie).episode).toBe('');
    expect(recordProgress({ ...movie, total_time: 0 }).left).toBe(
      '看到 12 分鐘'
    );
    expect(recordProgress({ ...movie, play_time: 2690 }).left).toBe('看完了');
  });

  it('再打開時：看到一半的接著播，看完的接下一集，沒有下一集就從頭', () => {
    const ended = { ...record, play_time: 2690 };
    expect(resumeSpot(record)).toEqual({ done: false, index: 7, at: 750 });
    expect(resumeSpot(ended, 24)).toEqual({ done: true, index: 8, at: 0 });
    expect(resumeSpot(ended, 8)).toEqual({ done: true, index: 7, at: 0 });
  });

  it('只播了幾十秒廣告就結束的不算看完，短劇一集本來就短才算', () => {
    const ad = { ...record, play_time: 56, total_time: 60 };
    expect(recordProgress(ad).left).toBe('看到 1 分鐘');
    expect(resumeSpot(ad)).toEqual({ done: false, index: 7, at: 0 });
    expect(resumeSpot({ ...ad, is_duanju: true })).toEqual({
      done: true,
      index: 8,
      at: 0,
    });
  });
});

describe('打開一條線路時從哪裡播', () => {
  const spot = { index: 39, at: 600 };

  it('有那一集就從原本的時間接著播', () => {
    expect(landOn(65, spot)).toEqual({ index: 39, kept: null, startTime: 600 });
  });

  it('集數比較少時播最後一集的開頭，並記著原本看到哪裡', () => {
    expect(landOn(3, spot)).toEqual({ index: 2, kept: spot, startTime: 0 });
    expect(landOn(0, spot)).toEqual({ index: 0, kept: spot, startTime: 0 });
  });
});
