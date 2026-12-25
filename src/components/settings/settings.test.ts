/** @jest-environment jsdom */

import { LOCAL_SETTINGS_KEYS } from '@/lib/local-settings-sync';

import {
  moveHomeModule,
  parseHomeModules,
  readSetting,
  resetHome,
  resetSettings,
} from './settings';

const LANGUAGE = 'interfaceTraditionalChinese';
// 各地片名不跟著帳號走，但恢復預設要一起變回去
const RESET_KEYS = [...LOCAL_SETTINGS_KEYS, 'crossRegionTitleSearch'];
// 重設時清掉、沒有固定預設字串的
const REMOVED = [
  'filesystemSavePath',
  'tmdbImageBaseUrl',
  'quickForwardSeconds',
  'seekStepSeconds',
  'mangaReadDirection',
];

beforeEach(() => localStorage.clear());

describe('恢復預設', () => {
  it('除了語言，每一個設定都會變回去，配色和字的大小也是', () => {
    [...RESET_KEYS, LANGUAGE].forEach((key) =>
      localStorage.setItem(key, 'changed')
    );
    localStorage.setItem('uiPalette', 'plum');
    localStorage.setItem('uiTextSize', 'xl');

    resetSettings();

    expect(localStorage.getItem(LANGUAGE)).toBe('changed');
    const left = RESET_KEYS.filter(
      (key) => localStorage.getItem(key) === 'changed'
    );
    expect(left).toEqual([]);
    const removed = RESET_KEYS.filter(
      (key) => localStorage.getItem(key) === null
    );
    expect(removed.sort()).toEqual([...REMOVED].sort());
    expect(localStorage.getItem('uiPalette')).toBeNull();
    expect(localStorage.getItem('uiTextSize')).toBeNull();
  });

  it('首頁恢復預設不動別的設定', () => {
    localStorage.setItem('homeBannerHeightScale', '2');
    localStorage.setItem('enableTrailers', 'true');
    localStorage.setItem('bufferStrategy', 'ultra');
    resetHome();
    expect(readSetting('homeBannerHeightScale')).toBe('1');
    expect(readSetting('enableTrailers')).toBe('false');
    expect(readSetting('bufferStrategy')).toBe('ultra');
  });
});

describe('首頁區塊', () => {
  it('移動後順序重新編，讀回來還是同樣的順序', () => {
    const modules = parseHomeModules(readSetting('homeModules'));
    const moved = moveHomeModule(modules, 0, 1);
    expect(moved.map(({ id }) => id).slice(0, 2)).toEqual([
      'hotDuanju',
      'hotMovies',
    ]);
    expect(moved.map(({ order }) => order)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(parseHomeModules(JSON.stringify(moved))).toEqual(moved);
  });

  it('存檔壞掉就用一開始的六個', () => {
    expect(parseHomeModules('{壞掉')).toHaveLength(6);
  });
});
