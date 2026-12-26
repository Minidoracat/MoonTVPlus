import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import { searchCacheKey } from '@/lib/safe-mode.client';

import SearchPage from './page';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockSearchParams = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams,
  usePathname: () => '/search',
}));

jest.mock('@/lib/danmaku/traditional-to-simplified', () => ({
  loadTraditionalToSimplifiedConverter: jest.fn(),
}));

jest.mock('@/lib/db.client', () => ({
  addSearchHistory: jest.fn(),
  getAllPlayRecords: jest.fn(() => Promise.resolve({})),
  getCachedPlayRecordsSnapshot: jest.fn(() => ({})),
  getSearchHistory: jest.fn(() => Promise.resolve([])),
  subscribeToDataUpdates: jest.fn(() => jest.fn()),
}));

jest.mock('@/lib/special-source.client', () => ({
  appendSpecialSourceParam: (url: string) => url,
  isSpecialSourceContext: jest.fn(() => false),
  SPECIAL_SOURCE_PATH: '/under',
}));

jest.mock('@/components/PageLayout', () => ({
  __esModule: true,
  // 搜尋框放在 zone 裡，要一起畫出來
  default: ({
    zone,
    children,
  }: {
    zone: React.ReactNode;
    children: React.ReactNode;
  }) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const react = require('react');
    return react.createElement('main', null, zone, children);
  },
  Zone: () => null,
}));

// 還沒打字時的那幾塊（這週熱門會自己去要資料），這裡不測
jest.mock('@/components/search/Idle', () => ({
  OtherSearch: () => null,
  RecentSearches: () => null,
  SpecialSearches: () => null,
  WeekHot: () => null,
}));

// 以下子元件在本檔案只需要「不渲染」，共用同一份 null 模組
function mockNullComponent() {
  return { __esModule: true, default: () => null };
}

jest.mock('@/components/AcgSearch', mockNullComponent);
jest.mock('@/components/DetailPanel', mockNullComponent);
jest.mock('@/components/PansouSearch', mockNullComponent);
jest.mock('@/components/SearchSuggestions', mockNullComponent);
jest.mock('@/components/VideoCard', mockNullComponent);
jest.mock('@/components/VirtualScrollableGrid', mockNullComponent);

const mockedLoadConverter = jest.mocked(loadTraditionalToSimplifiedConverter);
const mockFetch = jest.fn();
const mutableGlobal = global as unknown as {
  fetch?: jest.Mock;
  requestAnimationFrame?: jest.Mock;
};

type RuntimeWindow = Window & {
  RUNTIME_CONFIG?: Record<string, boolean>;
};

function submittedQuery(callIndex = 0): string | null {
  const href = mockRouter.push.mock.calls[callIndex]?.[0];
  return href ? new URL(href, 'http://localhost').searchParams.get('q') : null;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

beforeEach(() => {
  mockSearchParams = new URLSearchParams();
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
  mockedLoadConverter.mockReset();
  mockFetch.mockReset().mockResolvedValue({
    json: () => Promise.resolve({ results: [] }),
  });
  mutableGlobal.fetch = mockFetch;
  mutableGlobal.requestAnimationFrame = jest.fn();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem('fluidSearch', 'false');
  (window as RuntimeWindow).RUNTIME_CONFIG = {};
});

afterEach(() => {
  cleanup();
  delete mutableGlobal.fetch;
  delete mutableGlobal.requestAnimationFrame;
  delete (window as RuntimeWindow).RUNTIME_CONFIG;
});

describe('搜尋 OpenCC 按需載入', () => {
  it('功能關閉時不載入 OpenCC，URL query 仍會自動搜尋', async () => {
    window.localStorage.setItem('searchTraditionalToSimplified', 'false');
    mockSearchParams = new URLSearchParams({ q: '繁體查詢', type: 'video' });

    render(<SearchPage />);

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(`q=${encodeURIComponent('繁體查詢')}`)
      )
    );
    expect(mockedLoadConverter).not.toHaveBeenCalled();
  });

  it('功能開啟後第一次提交會等待 converter 再使用轉換結果', async () => {
    const { promise, resolve } = deferred<((text: string) => string) | null>();
    mockedLoadConverter.mockReturnValue(promise);
    window.localStorage.setItem('searchTraditionalToSimplified', 'true');
    render(<SearchPage />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '繁體查詢' } });
    fireEvent.submit(input.closest('form')!);

    expect(mockedLoadConverter).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();

    await act(async () => {
      resolve((text) => text.replace('繁體', '简体'));
      await Promise.resolve();
    });

    await waitFor(() => expect(submittedQuery()).toBe('简体查詢'));
  });

  it('轉換未完成時輸入改變不提交或覆寫新查詢', async () => {
    const { promise, resolve } = deferred<(text: string) => string>();
    mockedLoadConverter.mockReturnValue(promise);
    window.localStorage.setItem('searchTraditionalToSimplified', 'true');
    render(<SearchPage />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '舊查詢' } });
    fireEvent.submit(input.closest('form')!);
    fireEvent.change(input, { target: { value: '新查詢' } });

    await act(async () => {
      resolve((text) => `已轉換:${text}`);
      await Promise.resolve();
    });

    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(input).toHaveValue('新查詢');
  });

  it('轉換未完成時清除輸入不會提交舊查詢', async () => {
    const { promise, resolve } = deferred<(text: string) => string>();
    mockedLoadConverter.mockReturnValue(promise);
    window.localStorage.setItem('searchTraditionalToSimplified', 'true');
    render(<SearchPage />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '舊查詢' } });
    fireEvent.submit(input.closest('form')!);
    fireEvent.click(screen.getByRole('button', { name: '清除' }));

    await act(async () => {
      resolve((text) => `已轉換:${text}`);
      await Promise.resolve();
    });

    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(input).toHaveValue('');
  });

  it('searchParams 導航會取消尚未完成的手動搜尋', async () => {
    const { promise, resolve } = deferred<(text: string) => string>();
    mockedLoadConverter.mockReturnValue(promise);
    window.localStorage.setItem('searchTraditionalToSimplified', 'true');
    const { rerender } = render(<SearchPage />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '待取消查詢' } });
    fireEvent.submit(input.closest('form')!);

    window.localStorage.setItem('searchTraditionalToSimplified', 'false');
    mockSearchParams = new URLSearchParams({ q: '返回查詢' });
    rerender(<SearchPage />);

    await act(async () => {
      resolve((text) => `已轉換:${text}`);
      await Promise.resolve();
    });

    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(input).not.toHaveValue('已轉換:待取消查詢');
  });

  it('loader 回傳 null 時提示並用原查詢，下一次操作會重新載入', async () => {
    mockedLoadConverter
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce((text) => `已轉換:${text}`);
    window.localStorage.setItem('searchTraditionalToSimplified', 'true');
    render(<SearchPage />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '第一次' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => expect(submittedQuery()).toBe('第一次'));
    expect(
      screen.getByText('繁簡轉換現在用不了，先用你打的字找。')
    ).toBeTruthy();

    fireEvent.change(input, { target: { value: '第二次' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => expect(mockedLoadConverter).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(submittedQuery(1)).toBe('已轉換:第二次'));
  });
});

describe('邊找邊出結果', () => {
  const streams: FakeStream[] = [];
  class FakeStream {
    onmessage?: (event: { data: string }) => void;
    onerror?: () => void;
    closed = false;
    constructor(public url: string) {
      streams.push(this);
    }
    close() {
      this.closed = true;
    }
    // 關掉後還是送得出來，模擬已經排隊的舊事件
    send(payload: object) {
      this.onmessage?.({ data: JSON.stringify(payload) });
    }
    found(title: string) {
      this.send({
        type: 'source_result',
        results: [
          {
            id: title,
            title,
            poster: '',
            episodes: [''],
            episodes_titles: [],
            source: 'demo',
            source_name: '示範',
            year: '2025',
          },
        ],
      });
    }
  }
  const stream = async (count: number) => {
    await waitFor(() => expect(streams).toHaveLength(count));
    return streams[count - 1];
  };
  const params = (q: string, mode = 'title') =>
    new URLSearchParams({ q, type: 'video', mode });
  const { EventSource: original } = window;

  beforeEach(() => {
    streams.length = 0;
    window.EventSource = FakeStream as unknown as typeof EventSource;
    window.localStorage.setItem('fluidSearch', 'true');
  });
  afterEach(() => {
    window.EventSource = original;
  });

  it('同一個字換成找演員，舊連線馬上關，晚到的舊事件不算數', async () => {
    mockSearchParams = params('星海');
    const { rerender } = render(<SearchPage />);
    const old = await stream(1);
    act(() => old.send({ type: 'start', totalSources: 1 }));

    // 新的那次還停在等繁簡轉換，舊的就要關了
    const { promise, resolve } = deferred<(text: string) => string>();
    mockedLoadConverter.mockReturnValue(promise);
    window.localStorage.setItem('searchTraditionalToSimplified', 'true');
    mockSearchParams = params('星海', 'person');
    rerender(<SearchPage />);
    expect(old.closed).toBe(true);
    act(() => old.onerror?.());
    expect(screen.queryAllByText(/找不了|連不上/)).toHaveLength(0);

    await act(async () => resolve((text) => text));
    const next = await stream(2);
    act(() => {
      old.found('星海舊片');
      old.send({ type: 'complete', completedSources: 1 });
      old.onerror?.();
    });
    expect(next.closed).toBe(false);
    expect(window.sessionStorage).toHaveLength(0);

    act(() => {
      next.send({ type: 'start', totalSources: 1 });
      next.send({ type: 'aliases', aliases: ['星海新片'] });
      next.found('星海新片');
      next.send({ type: 'complete', completedSources: 1 });
    });
    expect(await screen.findByText('星海新片')).toBeInTheDocument();
    expect(screen.queryByText('星海舊片')).toBeNull();
    expect(screen.queryAllByText(/找不了|連不上/)).toHaveLength(0);
  });

  it('找完當下就存好，畫面還沒更新就換字也不會存錯', async () => {
    mockSearchParams = params('甲');
    render(<SearchPage />);
    const only = await stream(1);
    let kept = '';
    act(() => {
      only.send({ type: 'start', totalSources: 1 });
      only.send({ type: 'aliases', aliases: ['乙'] });
      only.found('乙');
      only.send({ type: 'complete', completedSources: 1 });
      kept = window.sessionStorage.getItem(searchCacheKey('甲')) ?? '{}';
    });
    expect(JSON.parse(kept)).toMatchObject({
      aliases: ['乙'],
      results: [{ title: '乙' }],
    });
  });
});
