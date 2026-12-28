import { act, fireEvent, render, screen } from '@testing-library/react';

import type { SearchResult } from '@/lib/types';

import type TVNativeVideo from '@/components/tv/player/TVNativeVideo';
import type TVSources from '@/components/tv/TVSources';

import TVPlayPage from './page';

const mockSave = jest.fn();
const mockMove = jest.fn();
let mockRecords: Record<string, unknown> = {};
let mockSkip: object | null = null;
let mockSearch = '';
let mockSource: SearchResult;
let video: Parameters<typeof TVNativeVideo>[0] | null = null;
let sources: Parameters<typeof TVSources>[0] | null = null;

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));
jest.mock('@/lib/db.client', () => ({
  generateStorageKey: (source: string, id: string) => `${source}+${id}`,
  getAllPlayRecords: () => Promise.resolve(mockRecords),
  getSkipConfig: () => Promise.resolve(mockSkip),
  migratePlayRecord: (...args: unknown[]) => {
    mockMove(...args);
    return Promise.resolve();
  },
  savePlayRecord: (...args: unknown[]) => {
    mockSave(...args);
    return Promise.resolve();
  },
}));
jest.mock('@/hooks/useTVFavorite', () => ({
  useTVFavorite: () => ({ favorited: false, toggleFavorite: jest.fn() }),
}));
jest.mock('@/components/tv/loadDetail', () => ({
  loadTVDetail: (_asked: unknown, onFound: (list: SearchResult[]) => void) =>
    Promise.resolve().then(() => onFound([mockSource])),
}));
jest.mock('@/components/tv/TVSources', () => ({
  ...jest.requireActual('@/components/tv/TVSources'),
  __esModule: true,
  default: (props: Parameters<typeof TVSources>[0]) => {
    sources = props;
    return null;
  },
  loadPlayable: (item: SearchResult) =>
    item.source === 'dead'
      ? Promise.reject(new Error('x'))
      : Promise.resolve(item),
  useSourceTests: () => ({ tests: new Map(), testing: false, run: jest.fn() }),
}));
jest.mock('@/components/tv/TVLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
jest.mock('@/components/tv/player/TVDanmaku', () => ({
  __esModule: true,
  default: () => null,
  loadDanmakuLook: () => ({}),
  saveDanmakuLook: () => undefined,
}));
jest.mock('@/components/tv/player/TVNativeVideo', () => ({
  __esModule: true,
  default: (props: Parameters<typeof TVNativeVideo>[0]) => {
    video = props;
    return <video ref={props.videoRef} aria-label='影片' />;
  },
}));

const episodes = (count: number) =>
  Array.from({ length: count }, (_, index) => `http://x/${index + 1}.mp4`);
const sourceOf = (count: number): SearchResult => ({
  id: '7',
  source: 'a',
  source_name: '示範來源',
  title: '長片',
  year: '2024',
  poster: '',
  episodes: episodes(count),
  episodes_titles: [],
});
const record = { index: 40, play_time: 600, total_time: 2700 };

const open = async (count: number, search = '') => {
  mockSource = sourceOf(count);
  mockSearch = `source=a&id=7&title=長片${search}`;
  const page = render(<TVPlayPage />);
  await act(async () => {
    await new Promise((done) => setTimeout(done));
  });
  return page;
};
/** 影片播到第幾秒 */
const play = async (current: number) => {
  Object.defineProperty(screen.getByLabelText('影片'), 'paused', {
    value: false,
  });
  await act(async () => {
    video?.onLoadingChange?.(false);
    video?.onPlayingChange?.(true);
    video?.onTime?.(current, 2700);
  });
};

beforeEach(() => {
  mockSave.mockClear();
  mockMove.mockClear();
  mockSkip = null;
  mockRecords = { 'a+7': record };
  video = null;
  sources = null;
  window.matchMedia ??= jest.fn().mockReturnValue({ matches: false });
  Element.prototype.scrollIntoView = jest.fn();
});

it('播出來才寫紀錄；沒播出來就離開，原本看到哪裡不會變', async () => {
  const page = await open(65);
  expect(video?.startTime).toBe(600);
  page.unmount();
  expect(mockSave).not.toHaveBeenCalled();

  await open(65);
  await play(601);
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0][2]).toMatchObject({
    index: 40,
    play_time: 601,
    total_time: 2700,
  });
});

it('直接連不上時改由伺服器轉播，從同一個地方接；轉播也不行才說播不出來', async () => {
  const fail = () => act(async () => video?.onError?.());
  const list = Array.from({ length: 65 }, (_, i) => `https://x/${i + 1}.m3u8`);
  const page = await open(65);
  page.unmount();
  mockSource = { ...sourceOf(65), episodes: list };
  render(<TVPlayPage />);
  await act(async () => {
    await new Promise((done) => setTimeout(done));
  });
  expect(video?.url).toBe('https://x/40.m3u8');
  await fail();
  expect(video?.url).toBe(
    `/api/proxy/vod/m3u8?url=${encodeURIComponent('https://x/40.m3u8')}&source=a`
  );
  expect(video?.startTime).toBe(600);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await fail();
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
});

it('這個來源沒有原本那一集，先播別集時不寫', async () => {
  const page = await open(3);
  expect(video?.url).toContain('3.mp4');
  expect(video?.startTime).toBe(0);
  await play(30);
  page.unmount();
  expect(mockSave).not.toHaveBeenCalled();
});

it('詳情頁帶了集數和秒數，就從那裡播，不看這個來源的舊紀錄', async () => {
  await open(65, '&index=7&t=756');
  expect(video?.url).toContain('8.mp4');
  expect(video?.startTime).toBe(756);
  expect(mockSave).not.toHaveBeenCalled();
});

it('選了某一集、真的播出來之後，網址不再寫著那一集，重新整理才會接著看', async () => {
  window.history.replaceState({}, '', '/tv/play?source=a&id=7&index=1');
  await open(65, '&index=1');
  await play(5);
  await act(() => new Promise((done) => setTimeout(done, 350)));
  expect(window.location.search).not.toContain('index=');
});

const openPane = () =>
  fireEvent.click(screen.getByRole('button', { name: '換來源' }));
const pick = (item: SearchResult) =>
  act(async () => sources?.onPick({ ...item, title: '長片' }));

it('換來源：新的播出來才把紀錄搬過去，不留兩筆', async () => {
  await open(65);
  await play(601);
  await act(async () => video?.onTime?.(650, 2700));
  openPane();
  // 這個還沒播出來就又換掉，紀錄還在一開始那個來源
  await pick({ ...sourceOf(65), source: 'b' });
  await act(async () => video?.onLoadingChange?.(false));
  openPane();
  await pick({ ...sourceOf(65), source: 'c' });
  expect(mockMove).not.toHaveBeenCalled();
  await play(651);
  expect(mockMove).toHaveBeenCalledTimes(1);
  expect(mockMove.mock.calls[0]).toEqual([
    'a',
    '7',
    'c',
    '7',
    expect.objectContaining({ index: 40, play_time: 651 }),
  ]);
});

it('換到集數少的來源又自己選別集，原本看到哪裡的那筆留著', async () => {
  await open(65);
  await play(601);
  openPane();
  await pick({ ...sourceOf(3), source: 'b' });
  await act(async () => video?.onLoadingChange?.(false));
  fireEvent.click(screen.getByRole('button', { name: '選集' }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /第 2 集/ }));
  });
  await play(30);
  expect(mockMove).not.toHaveBeenCalled();
  expect(mockSave.mock.calls.pop()).toEqual([
    'b',
    '7',
    expect.objectContaining({ index: 2 }),
  ]);
});

it('先播最後一集時又選了這一集：馬上記下來，重新整理不會跳回原本那一集', async () => {
  window.history.replaceState({}, '', '/tv/play?source=a&id=7&title=長片');
  await open(65);
  await play(601);
  openPane();
  await pick({ ...sourceOf(3), source: 'b' });
  await play(30);
  await act(() => new Promise((done) => setTimeout(done, 350)));
  expect(window.location.search).toContain('index=39');
  mockSearch = window.location.search.slice(1);
  mockSave.mockClear();
  fireEvent.click(screen.getByRole('button', { name: '選集' }));
  // 之後沒有再回報時間：暫停著也要記
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /第 3 集/ }));
  });
  expect(mockSave.mock.calls).toEqual([
    ['b', '7', expect.objectContaining({ index: 3, play_time: 30 })],
  ]);
  await act(() => new Promise((done) => setTimeout(done, 350)));
  expect(window.location.search).not.toMatch(/index=|from=|[?&]t=/);
});

it('先播別集時重新整理，還是從原本看到的那一集接，也還搬得走', async () => {
  window.history.replaceState({}, '', '/tv/play?source=a&id=7&title=長片');
  const page = await open(65);
  await play(601);
  openPane();
  await pick({ ...sourceOf(3), source: 'b' });
  await act(() => new Promise((done) => setTimeout(done, 350)));
  const { search } = window.location;
  page.unmount();
  mockSave.mockClear();

  mockSource = { ...sourceOf(3), source: 'b' };
  mockSearch = search;
  render(<TVPlayPage />);
  await act(() => new Promise((done) => setTimeout(done)));
  expect(video?.url).toContain('3.mp4');
  await play(30);
  expect(mockSave).not.toHaveBeenCalled();
  openPane();
  await pick({ ...sourceOf(65), source: 'c' });
  expect(video?.url).toContain('40.mp4');
  expect(video?.startTime).toBe(601);
  await play(602);
  expect(mockMove.mock.calls[0].slice(0, 4)).toEqual(['a', '7', 'c', '7']);
});

it('原本的來源連不上，找到的是同名翻拍：從頭播，原本那筆不動', async () => {
  mockRecords = { 'gone+1': record };
  mockSource = { ...sourceOf(65), year: '2011' };
  mockSearch = 'source=gone&id=1&title=長片&year=1987';
  window.history.replaceState({}, '', `/tv/play?${mockSearch}`);
  render(<TVPlayPage />);
  await act(() => new Promise((done) => setTimeout(done)));
  expect(screen.getByRole('alertdialog')).toHaveTextContent('2011 年的版本');
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '換下一個來源' }));
  });
  expect(video?.url).toContain('/1.mp4');
  expect(video?.startTime).toBe(0);
  await play(5);
  expect(mockMove).not.toHaveBeenCalled();
  expect(mockSave.mock.calls[0].slice(0, 2)).toEqual(['a', '7']);
  // 重新整理要找得到同一年的來源
  await act(() => new Promise((done) => setTimeout(done, 350)));
  expect(window.location.search).toContain('year=2011');
});

it('詳情頁換了來源才進來，播出來也要把原本那筆搬過來', async () => {
  mockRecords = { 'z+9': record };
  await open(65, '&index=39&t=600&from=z%2B9');
  await play(601);
  expect(mockMove.mock.calls[0].slice(0, 4)).toEqual(['z', '9', 'a', '7']);
});

it('一筆放了兩種配音：換到另一個檔接著同一秒，換回第一個檔也行；播完不接著播另一種', async () => {
  mockRecords = {};
  const two = {
    ...sourceOf(2),
    episodes_titles: ['HD中字', 'HD国语'],
  };
  mockSource = two;
  mockSearch = 'source=a&id=7&title=長片';
  render(<TVPlayPage />);
  await act(() => new Promise((done) => setTimeout(done)));
  expect(video?.url).toContain('/1.mp4');
  await play(750);
  openPane();
  expect(sources?.file).toBe(0);
  await act(async () => sources?.onPick(two, 1));
  expect([video?.url, video?.startTime]).toEqual(['http://x/2.mp4', 750]);
  await play(752);
  openPane();
  expect(sources?.file).toBe(1);
  await act(async () => sources?.onPick(two, 0));
  expect([video?.url, video?.startTime]).toEqual(['http://x/1.mp4', 752]);
  await act(async () => sources?.onPick(two, 1));
  await play(2699);
  // 換到只有一個檔的來源：同一秒接著播，不是「少了第二集」
  openPane();
  await act(async () => sources?.onPick({ ...sourceOf(1), source: 'b' }));
  expect([video?.url, video?.startTime]).toEqual(['http://x/1.mp4', 2699]);
  await play(2699);
  openPane();
  await act(async () => sources?.onPick(two, 0));
  await play(2699);
  await act(async () => video?.onEnded?.());
  expect(video?.url).toContain('/1.mp4');
});

it('設了跳過片尾，來源只給一分鐘廣告時不會一路往下跳', async () => {
  mockSkip = { enable: true, intro_time: 0, outro_time: -45 };
  await open(65);
  await play(5);
  await act(async () => video?.onTime?.(20, 60));
  expect(video?.url).toContain('40.mp4');
  await act(async () => video?.onTime?.(2660, 2700));
  expect(video?.url).toContain('41.mp4');
});

it('換來源失敗：說是哪個來源，選中的和線路還是原本那個', async () => {
  const line = (name: string) => ({
    name,
    episodes: episodes(65),
    episodes_titles: [],
  });
  mockSource = {
    ...sourceOf(65),
    source: 'tvbox:a',
    activeLine: '線路乙',
    lines: [line('線路甲'), line('線路乙')],
  };
  mockSearch = 'source=tvbox:a&id=7&title=長片';
  render(<TVPlayPage />);
  await act(async () => {
    await new Promise((done) => setTimeout(done));
  });
  await play(1);
  fireEvent.click(screen.getByRole('button', { name: '換來源' }));
  await act(async () =>
    sources?.onPick({ ...sourceOf(65), source: 'dead', source_name: '壞來源' })
  );
  expect(screen.getByRole('alertdialog')).toHaveAttribute(
    'aria-label',
    '壞來源播不出來'
  );
  fireEvent.click(screen.getByRole('button', { name: '自己選來源' }));
  expect(sources?.current).toContain('tvbox:a');
  expect(sources?.line).toBe('線路乙');
  expect(sources?.lines).toHaveLength(2);
});
