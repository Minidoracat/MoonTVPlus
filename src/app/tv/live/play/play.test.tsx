import { act, fireEvent, render, screen } from '@testing-library/react';

import type TVLivePanel from '@/components/tv/player/TVLivePanel';

import TVLivePlayPage from './page';

const mockChannel = {
  id: 'c1',
  tvgId: 'c1',
  name: '港都新聞',
  group: '新聞',
  url: 'http://x/1.mp4',
  number: 1,
};
const mockLive = {
  sources: [{ key: 'a', name: '示範來源' }],
  source: { key: 'a', name: '示範來源' },
  channels: [mockChannel],
  error: '',
  pickSource: jest.fn(),
  reload: jest.fn(),
};

const mockParams = new URLSearchParams('source=a&id=c1');
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useSearchParams: () => mockParams,
}));
jest.mock('@/lib/db.client', () => ({}));
jest.mock('@/components/tv/keys', () => ({
  // 沒掛總開關，直接收按鍵
  useTVKeys: (handler: (key: string, info: { repeat: boolean }) => void) => {
    mockPress = (key) => handler(key, { repeat: false });
  },
}));
let mockPress: (key: string) => void = () => undefined;
jest.mock('@/components/tv/player/live', () => ({
  ...jest.requireActual('@/components/tv/player/live'),
  useLive: () => mockLive,
  useGuide: () => ({ state: 'ready', rows: [] }),
}));
jest.mock('@/components/tv/TVLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
jest.mock('@/components/tv/player/TVNativeVideo', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@/components/tv/player/TVLivePanel', () => ({
  __esModule: true,
  default: ({ now, onPick }: Parameters<typeof TVLivePanel>[0]) => (
    <button onClick={() => now && onPick(now)}>選同一台</button>
  ),
}));

it('在頻道表選回同一台，右上角的提示一樣過幾秒就收', async () => {
  jest.useFakeTimers();
  const tip = () => document.querySelector('.ui-tv-ban');
  const wait = () =>
    act(async () => {
      jest.advanceTimersByTime(5000);
    });
  render(<TVLivePlayPage />);
  expect(tip()).toHaveTextContent('港都新聞');
  await wait();
  expect(tip()).toBeNull();

  act(() => mockPress('menu'));
  fireEvent.click(screen.getByRole('button', { name: '選同一台' }));
  expect(tip()).toHaveTextContent('港都新聞');
  await wait();
  expect(tip()).toBeNull();
  jest.useRealTimers();
});
