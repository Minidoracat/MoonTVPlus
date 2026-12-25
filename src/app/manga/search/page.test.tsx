/**
 * 多來源批次搜尋的 observable lifecycle。
 *
 * 這一頁的退化都不會讓任何東西「壞掉」：畫面照樣畫得出卡片，只是
 *   - 三批 5/5/2 變成一次全發（伺服器上限被繞過、第一張卡片反而更慢），
 *   - 全域進度「找過 7/12 個來源」在每批開頭被批內計數打回 0/5，
 *   - 停止搜尋留下一條還活著的 stream，或被講成連線錯誤，
 *   - 340 筆結果一次 render 340 張卡（低階手機直接卡死），
 *   - 來源清單 API 失敗時自己拆批，讓每批各吃一次 server maxSources，
 *   - 預設語言清單把明確選取的跨語言來源從 request 裡刪掉，
 *   - transport／伺服器錯誤後照樣把剩下的批次發出去。
 *
 * 所以這裡守的是「使用者看得到什麼、伺服器收到幾個 request」，
 * 不是任何內部函式的形狀：request 次序與 sourceIds、可見進度文字、
 * 停止／錯誤狀態、以及 DOM 上的卡片數量。
 */

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';

import type { MangaSearchItem, MangaSource } from '@/lib/manga.types';
import { MANGA_RESULT_RENDER_PAGE_SIZE } from '@/lib/manga-search-view';

import MangaSearchPage from './page';

/* ------------------------------------------------------------------ mocks */

const mockRouter = { push: jest.fn(), replace: jest.fn() };

let mockSearchParams = new URLSearchParams();

// Jest needs writable browser globals; keep the unavoidable cast at one named boundary.
const mutableGlobal = global as unknown as {
  fetch?: jest.Mock;
  EventSource?: unknown;
  ResizeObserver?: unknown;
};
// jsdom 沒有；橫排標籤用它判斷兩邊要不要淡出
mutableGlobal.ResizeObserver = class {
  observe = () => undefined;
  disconnect = () => undefined;
};

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams,
}));

const mockGetShelf = jest.fn();
const mockFetchSummaries = jest.fn();
const mockSaveShelf = jest.fn((..._args: unknown[]) => Promise.resolve());
let mockShelfUpdated: (shelf: object) => void = () => undefined;

jest.mock('@/lib/db.client', () => ({
  getAllMangaShelf: () => mockGetShelf(),
  subscribeToDataUpdates: (
    _event: string,
    callback: typeof mockShelfUpdated
  ) => {
    mockShelfUpdated = callback;
    return () => undefined;
  },
  saveMangaShelf: (...args: unknown[]) => mockSaveShelf(...args),
  deleteMangaShelf: jest.fn(() => Promise.resolve()),
  fetchMangaChapterSummaries: (items: unknown) => mockFetchSummaries(items),
}));

/** 外框有全站導覽、帳號選單，與這裡要守的批次流程無關 */
jest.mock('@/components/manga/MangaFrame', () => ({
  __esModule: true,
  default: ({ title, children }: { title?: string; children: ReactNode }) => (
    <main aria-label={title}>{children}</main>
  ),
}));

/* ------------------------------------------------------- fake EventSource */

type SsePayload = Record<string, unknown>;

/**
 * 可程式控制的 SSE 替身。
 *
 * 記下每一條被開出去的 stream（順序＝request 順序）與它有沒有被關掉，
 * 讓「上一批 complete 前不發下一批」與「停止要真的關連線」可被斷言。
 */
class FakeEventSource {
  static instances: FakeEventSource[] = [];

  readonly url: string;
  closed = false;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
  }

  /** 餵一則 SSE message */
  emit(payload: SsePayload) {
    if (this.closed) {
      throw new Error(`emit after close: ${this.url}`);
    }
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  /** transport 層失敗：代理中斷、401、串流提前結束 */
  fail() {
    this.onerror?.(new Event('error'));
  }

  private get parsed(): URL {
    return new URL(this.url, 'http://localhost');
  }

  get path(): string {
    return this.parsed.pathname;
  }

  get keyword(): string {
    return this.parsed.searchParams.get('q') ?? '';
  }

  /** 這一個 request 實際要伺服器查的來源（空字串＝交給伺服器決定） */
  get requestedSourceIds(): string {
    return this.parsed.searchParams.get('sourceIds') ?? '';
  }
}

/* ----------------------------------------------------------------- helpers */

function streams(): FakeEventSource[] {
  return FakeEventSource.instances;
}

function mockSourcesResponse(
  response:
    | { sources: MangaSource[]; probe?: unknown; maxSources?: number }
    | 'reject'
) {
  mutableGlobal.fetch = jest.fn((input: unknown) => {
    const url = String(input);
    if (url.startsWith('/api/manga/sources')) {
      if (response === 'reject') {
        return Promise.reject(new Error('sources unavailable'));
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(response),
      });
    }
    // 流式路徑不該打 REST 搜尋；打了就讓錯誤橫幅講清楚是誰
    return Promise.reject(new Error(`unexpected fetch in test: ${url}`));
  });
}

function sourceList(count: number): MangaSource[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${String(index + 1).padStart(2, '0')}`,
    name: `來源 ${index + 1}`,
  }));
}

function items(sourceId: string, count: number): MangaSearchItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${sourceId}-${index}`,
    sourceId,
    sourceName: `來源 ${sourceId}`,
    title: `作品 ${sourceId}-${index}`,
    cover: '',
  }));
}

function sourceResult(sourceId: string, count = 1): SsePayload {
  return {
    type: 'source_result',
    sourceId,
    elapsedMs: 120,
    results: items(sourceId, count),
  };
}

function batchComplete(attempted: number): SsePayload {
  return { type: 'complete', totalSources: attempted, failedSources: [] };
}

/** 餵事件並把 React 的更新與後續 promise 收尾都跑完 */
async function deliver(es: FakeEventSource, ...payloads: SsePayload[]) {
  await act(async () => {
    for (const payload of payloads) es.emit(payload);
    await Promise.resolve();
  });
}

async function breakTransport(es: FakeEventSource) {
  await act(async () => {
    es.fail();
    await Promise.resolve();
  });
}

/** 讓已排定的 microtask／macrotask 跑完，之後才能斷言「沒有下一批」 */
async function settle() {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

async function waitForStream(index: number): Promise<FakeEventSource> {
  await waitFor(() => expect(streams().length).toBeGreaterThan(index));
  return streams()[index];
}

/** 每部漫畫一個連到介紹頁的連結 */
function cards(): HTMLElement[] {
  return screen
    .queryAllByRole('link')
    .filter((link) => link.getAttribute('href')?.startsWith('/manga/detail'));
}

function cardCount(): number {
  return cards().length;
}

/**
 * 沒找完的說明。停止搜尋刻意**不**走這裡（那是使用者自己按的），
 * 所以「有沒有這段說明」本身就是要守的 contract。
 */
function errorNote(): HTMLElement | null {
  return screen.queryByText(/只找到一部分|這次沒有找完|來源都連不上/);
}

/* ------------------------------------------------------------------- setup */

beforeEach(() => {
  FakeEventSource.instances = [];
  mockSearchParams = new URLSearchParams();
  window.localStorage.clear();
  window.sessionStorage.clear();
  // 流式（SSE）是預設路徑，明寫以免受環境影響
  window.localStorage.setItem('fluidSearch', 'true');
  // 批次流程數的是「每筆結果一張卡」；同名合併另有一組測試
  window.localStorage.setItem('mangaSearchView', 'all');
  mockGetShelf.mockReset().mockResolvedValue({});
  mockFetchSummaries.mockReset().mockResolvedValue({});
  window.matchMedia = jest.fn(() => ({ matches: false })) as never;
  mutableGlobal.EventSource = FakeEventSource;
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
});

afterEach(() => {
  cleanup();
  delete mutableGlobal.EventSource;
  delete mutableGlobal.fetch;
});

/* -------------------------------------------------------------------- tests */

describe('MangaSearchPage 批次序列', () => {
  it('12 顆來源切成 5/5/2 依序查詢，上一批收尾前不發下一批，全域進度不歸零', async () => {
    mockSourcesResponse({ sources: sourceList(12), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '海賊' });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    expect(first.path).toBe('/api/manga/search/ws');
    expect(first.keyword).toBe('海賊');
    expect(first.requestedSourceIds).toBe('s01,s02,s03,s04,s05');

    // 分母來自批次計畫（12），不是批內回報的 5
    await deliver(
      first,
      { type: 'start', totalSources: 5 },
      sourceResult('s01'),
      sourceResult('s02'),
      sourceResult('s03')
    );
    await settle();
    expect(streams()).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByText('找過 3/12 個來源')).toBeInTheDocument()
    );

    await deliver(
      first,
      sourceResult('s04'),
      sourceResult('s05'),
      batchComplete(5)
    );
    expect(first.closed).toBe(true);

    const second = await waitForStream(1);
    expect(second.requestedSourceIds).toBe('s06,s07,s08,s09,s10');

    // 第二批開頭再報一次批內總數，全域進度不能被打回 0/5
    await deliver(
      second,
      { type: 'start', totalSources: 5 },
      sourceResult('s06')
    );
    await waitFor(() =>
      expect(screen.getByText('找過 6/12 個來源')).toBeInTheDocument()
    );

    await deliver(
      second,
      sourceResult('s07'),
      sourceResult('s08'),
      sourceResult('s09'),
      sourceResult('s10'),
      batchComplete(5)
    );

    const third = await waitForStream(2);
    expect(third.requestedSourceIds).toBe('s11,s12');

    await deliver(
      third,
      sourceResult('s11'),
      sourceResult('s12'),
      batchComplete(2)
    );
    await settle();

    // 剛好三個 request，沒有第四批
    expect(streams()).toHaveLength(3);
    // 每一批都 append，不是覆蓋
    await waitFor(() => expect(cardCount()).toBe(12));
    expect(screen.queryByRole('button', { name: '停止搜尋' })).toBeNull();
    expect(errorNote()).toBeNull();
  });
});

describe('MangaSearchPage 停止搜尋', () => {
  it('停止會關掉當前 stream、保留部分結果、不發後續批次，也不是錯誤', async () => {
    mockSourcesResponse({ sources: sourceList(12), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '海賊' });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    await deliver(first, sourceResult('s01'), sourceResult('s02'));
    await waitFor(() => expect(cardCount()).toBe(2));
    expect(screen.getByText('先找到 2 部，還在找')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '停止搜尋' }));
    await settle();

    expect(first.closed).toBe(true);
    // 尚未開始的兩批完全不發出
    expect(streams()).toHaveLength(1);
    // 已回來的結果留在畫面上
    expect(cardCount()).toBe(2);
    expect(screen.getByText('找過 2/12 個來源')).toBeInTheDocument();
    expect(screen.getByText('停下來了，先看找到的 2 部')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '停止搜尋' })).toBeNull();
    // 停止不是連線錯誤
    expect(errorNote()).toBeNull();

    // 停止後仍能重新啟動一輪搜尋
    fireEvent.click(screen.getByRole('button', { name: '搜尋' }));

    const restarted = await waitForStream(1);
    expect(restarted.closed).toBe(false);
    expect(restarted.requestedSourceIds).toBe('s01,s02,s03,s04,s05');
    expect(screen.queryByText(/停下來了/)).toBeNull();
    expect(
      screen.getByRole('button', { name: '停止搜尋' })
    ).toBeInTheDocument();

    await deliver(restarted, sourceResult('s01'));
    await waitFor(() => expect(cardCount()).toBe(1));
  });
});

describe('MangaSearchPage render 窗口', () => {
  it('340 筆結果只畫前 96 張，按「再看 96 部」才擴到 192 張', async () => {
    // 窗口大小是這條 contract 的重點，先把它釘住
    expect(MANGA_RESULT_RENDER_PAGE_SIZE).toBe(96);

    mockSourcesResponse({ sources: sourceList(2), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '海賊' });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    expect(first.requestedSourceIds).toBe('s01,s02');

    await deliver(
      first,
      sourceResult('s01', 200),
      sourceResult('s02', 140),
      batchComplete(2)
    );

    // 資料層保留全部 340 筆
    await waitFor(() =>
      expect(screen.getByText('找到 340 部')).toBeInTheDocument()
    );
    expect(cardCount()).toBe(MANGA_RESULT_RENDER_PAGE_SIZE);

    const more = () => screen.getByRole('button', { name: /^再看 \d+ 部$/ });
    fireEvent.click(more());
    await waitFor(() =>
      expect(cardCount()).toBe(MANGA_RESULT_RENDER_PAGE_SIZE * 2)
    );
    fireEvent.click(more());
    // 最後一批寫的是真的剩幾部
    await waitFor(() => expect(more()).toHaveTextContent('再看 52 部'));
  });
});

describe('MangaSearchPage 來源清單退路', () => {
  it('來源清單 API 失敗＋URL 明確選 12 顆時，只發一個 server-counted request', async () => {
    const requested = sourceList(12).map((source) => source.id);
    mockSourcesResponse('reject');
    mockSearchParams = new URLSearchParams({
      q: '海賊',
      sourceIds: requested.join(','),
    });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    // 拿不到 maxSources 就不能自己拆批：那會讓每一批各吃一次 server 上限
    expect(first.requestedSourceIds.split(',')).toEqual(requested);

    // 分母改由伺服器回報（它可能依政策砍掉幾顆）
    await deliver(first, { type: 'start', totalSources: 8 });
    await waitFor(() =>
      expect(screen.getByText('找過 0/8 個來源')).toBeInTheDocument()
    );

    await deliver(
      first,
      ...requested.slice(0, 8).map((id) => sourceResult(id)),
      batchComplete(8)
    );
    await settle();

    expect(streams()).toHaveLength(1);
    await waitFor(() => expect(cardCount()).toBe(8));
    expect(errorNote()).toBeNull();
  });

  it('明確選取的來源不在預設語言清單裡時，request 仍保留該來源 id', async () => {
    // 預設語言清單只有 s01／s02，s99 是使用者明確選的跨語言來源
    mockSourcesResponse({ sources: sourceList(2), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '海賊', sourceIds: 's99' });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    expect(first.requestedSourceIds).toBe('s99');

    await deliver(first, sourceResult('s99'), batchComplete(1));
    await settle();

    expect(streams()).toHaveLength(1);
    // 授權由伺服器判定；前端不得先把它從 request 裡刪掉
    await waitFor(() => expect(cardCount()).toBe(1));
  });
});

describe('MangaSearchPage 錯誤中止', () => {
  it('伺服器回報錯誤後不再發下一批，並保留已回來的結果', async () => {
    mockSourcesResponse({ sources: sourceList(12), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '海賊' });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    await deliver(first, sourceResult('s01'), sourceResult('s02'), {
      type: 'error',
      error: '服务端拒绝了这次搜索',
    });
    await settle();

    expect(first.closed).toBe(true);
    expect(streams()).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByText('服务端拒绝了这次搜索')).toBeInTheDocument()
    );
    expect(cardCount()).toBe(2);
    expect(screen.queryByRole('button', { name: '停止搜尋' })).toBeNull();
    expect(errorNote()).not.toBeNull();
  });

  it('transport 中斷後不再發下一批，且講成錯誤而不是「停下來了」', async () => {
    mockSourcesResponse({ sources: sourceList(12), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '海賊' });

    render(<MangaSearchPage />);

    const first = await waitForStream(0);
    await deliver(first, sourceResult('s01'));
    await breakTransport(first);
    await settle();

    expect(streams()).toHaveLength(1);
    await waitFor(() => expect(errorNote()).toHaveTextContent('只找到一部分'));
    // 連線中斷不可偽裝成「沒有結果」，也不是使用者按的停止
    expect(cardCount()).toBe(1);
    expect(screen.queryByText(/停下來了/)).toBeNull();
    expect(screen.queryByRole('button', { name: '停止搜尋' })).toBeNull();
  });
});

describe('MangaSearchPage 非流式與初始化退路', () => {
  it('fluidSearch=false 時同样按 5/5/2 请求 REST，并逐批累积结果', async () => {
    window.localStorage.setItem('fluidSearch', 'false');
    const sources = sourceList(12);
    const restRequests: string[][] = [];
    mutableGlobal.fetch = jest.fn((input: unknown) => {
      const url = String(input);
      if (url.startsWith('/api/manga/sources')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ sources, probe: {}, maxSources: 12 }),
        });
      }
      if (url.startsWith('/api/manga/search?')) {
        const sourceIds = (
          new URL(url, 'http://localhost').searchParams.get('sourceIds') || ''
        ).split(',');
        restRequests.push(sourceIds);
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              results: sourceIds.flatMap((id) => items(id, 1)),
              attemptedSources: sourceIds.length,
              failedSources: [],
              measurements: [],
            }),
        });
      }
      return Promise.reject(new Error(`unexpected fetch in test: ${url}`));
    });
    mockSearchParams = new URLSearchParams({ q: '海賊' });

    render(<MangaSearchPage />);

    await waitFor(() => expect(restRequests).toHaveLength(3));
    expect(restRequests.map((batch) => batch.length)).toEqual([5, 5, 2]);
    expect(restRequests.flat()).toEqual(sources.map((source) => source.id));
    await waitFor(() => expect(cardCount()).toBe(12));
    expect(streams()).toHaveLength(0);
  });

  it('来源 metadata 超时后仍启动 server-counted 搜索', async () => {
    jest.useFakeTimers();
    try {
      const requested = sourceList(12).map((source) => source.id);
      mutableGlobal.fetch = jest.fn((input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (!url.startsWith('/api/manga/sources')) {
          return Promise.reject(new Error(`unexpected fetch in test: ${url}`));
        }
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true }
          );
        });
      });
      mockSearchParams = new URLSearchParams({
        q: '海賊',
        sourceIds: requested.join(','),
      });

      render(<MangaSearchPage />);
      expect(streams()).toHaveLength(0);

      // metadata 未 ready 前重按同一查询不会先发一轮，readiness 只会启动一次。
      fireEvent.click(screen.getByRole('button', { name: '搜尋' }));
      expect(streams()).toHaveLength(0);

      await act(async () => {
        jest.advanceTimersByTime(2999);
        await Promise.resolve();
      });
      expect(streams()).toHaveLength(0);

      await act(async () => {
        jest.advanceTimersByTime(1);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(streams()).toHaveLength(1);
      expect(streams()[0].requestedSourceIds.split(',')).toEqual(requested);
    } finally {
      jest.useRealTimers();
    }
  });

  it('起始頁不會自己開始找；按「上次找的」才用同一組條件再找', async () => {
    window.sessionStorage.setItem(
      'manga_search_state',
      JSON.stringify({ query: '海賊', sourceId: 's02' })
    );
    mockSourcesResponse({ sources: sourceList(2), probe: {}, maxSources: 12 });

    render(<MangaSearchPage />);

    const last = await screen.findByRole('button', { name: /海賊\s來源 2/ });
    await settle();
    expect(streams()).toHaveLength(0);
    fireEvent.click(last);
    expect(mockRouter.replace).toHaveBeenCalledWith(
      `/manga/search?${new URLSearchParams({ q: '海賊', sourceId: 's02' })}`
    );
  });

  it('勾過的來源下次還在，已經關掉的那個不留', async () => {
    window.localStorage.setItem('mangaSearchSources', 's02,gone');
    mockSourcesResponse({ sources: sourceList(3), probe: {}, maxSources: 12 });

    render(<MangaSearchPage />);

    const box = await screen.findByRole('checkbox', { name: /來源 3/ });
    expect(screen.getByRole('checkbox', { name: /來源 2/ })).toBeChecked();
    fireEvent.click(box);
    expect(window.localStorage.getItem('mangaSearchSources')).toBe('s02,s03');

    fireEvent.change(screen.getByPlaceholderText('書名、作者或繪師'), {
      target: { value: '海賊' },
    });
    fireEvent.click(screen.getByRole('button', { name: '搜尋' }));
    expect(mockRouter.replace).toHaveBeenCalledWith(
      `/manga/search?${new URLSearchParams({ q: '海賊', sourceId: 's02,s03' })}`
    );
  });
});

describe('MangaSearchPage 同名合并', () => {
  const version = (
    sourceId: string,
    sourceName: string,
    title: string
  ): MangaSearchItem => ({
    id: `${sourceId}-m`,
    sourceId,
    sourceName,
    title,
    cover: '',
  });
  const result = (item: MangaSearchItem): SsePayload => ({
    type: 'source_result',
    sourceId: item.sourceId,
    elapsedMs: 120,
    results: [item],
  });

  async function renderMerged(params: Record<string, string> = {}) {
    window.localStorage.removeItem('mangaSearchView');
    mockSourcesResponse({ sources: sourceList(3), probe: {}, maxSources: 12 });
    mockSearchParams = new URLSearchParams({ q: '魔法师', ...params });
    render(<MangaSearchPage />);
    const es = await waitForStream(0);
    await deliver(
      es,
      result(version('s01', '包子', '恋爱中的魔法师')),
      result(version('s02', '读漫屋', '戀愛中的魔法師')),
      result(version('s03', '如漫画', '魔法师的远洋航线')),
      batchComplete(3)
    );
  }

  /** 三個來源合成兩部：恋爱中的魔法师（兩個來源）、魔法师的远洋航线 */
  const merged = () => screen.findByText('找到 2 部');
  const openVersions = () => {
    fireEvent.click(
      screen.getByRole('button', { name: /^恋爱中的魔法师有 2 個來源/ })
    );
    return screen.getByRole('dialog');
  };

  it('没选过排法时把简繁同名并成一张卡，清单列出各来源并补查话数', async () => {
    mockFetchSummaries.mockImplementation(
      (items: Array<{ sourceId: string; mangaId: string }>) => {
        const { sourceId, mangaId } = items[0];
        return sourceId === 's02'
          ? Promise.reject(new Error('timeout'))
          : Promise.resolve({
              [`${sourceId}+${mangaId}`]: {
                count: 215,
                latestName: '第 210 话',
              },
            });
      }
    );
    await renderMerged();

    await merged();
    expect(cardCount()).toBe(2);
    expect(mockFetchSummaries).not.toHaveBeenCalled();

    const dialog = openVersions();
    await waitFor(() => {
      expect(dialog).toHaveTextContent(/最新第 210 話\s共 215 話/);
      expect(dialog).toHaveTextContent('暫時讀不到話數');
    });
    const rows = within(dialog).getAllByRole('link');
    expect(rows).toHaveLength(2);
    expect(rows[1].getAttribute('href')).toContain('sourceId=s02');
    expect(rows[1]).toHaveTextContent('戀愛中的魔法師');
  });

  it('收藏的是另一个来源时，卡片标已在书架，清单看得出是哪一个', async () => {
    let resolveShelf: (shelf: object) => void = () => undefined;
    mockGetShelf.mockReturnValue(
      new Promise((resolve) => {
        resolveShelf = resolve;
      })
    );
    await renderMerged();
    await merged();
    // 书架比结果晚到：卡片不换版本，只多标记
    await act(async () => {
      resolveShelf({ 's02+s02-m': { title: 'x' } });
      await Promise.resolve();
    });
    const card = cards().find((link) => /恋爱中的魔法师/.test(link.innerHTML));
    expect(card).toHaveTextContent('已在書架');
    const dialog = within(openVersions());
    expect(
      dialog.getByRole('button', { name: '包子：加入書架' })
    ).toBeVisible();
    expect(
      dialog.getByRole('button', { name: '读漫屋：已在書架' })
    ).toBeVisible();
  });

  it('书架在背景更新后要跟上；移出再收藏回来保留最爱与进度', async () => {
    await renderMerged();
    await merged();
    const record = {
      title: 'x',
      sourceId: 's01',
      mangaId: 's01-m',
      favorite: true,
      lastChapterId: '9',
    };
    act(() => mockShelfUpdated({ 's01+s01-m': record }));

    const dialog = within(openVersions());
    fireEvent.click(dialog.getByRole('button', { name: '包子：已在書架' }));
    fireEvent.click(
      await dialog.findByRole('button', { name: '包子：加入書架' })
    );
    await waitFor(() =>
      expect(mockSaveShelf).toHaveBeenCalledWith('s01', 's01-m', record)
    );
  });

  it('换源进来这一次全部列出，不改写记住的排法；手动选过才记住', async () => {
    await renderMerged({ view: 'all' });
    await waitFor(() => expect(cardCount()).toBe(3));
    expect(window.localStorage.getItem('mangaSearchView')).toBeNull();
    expect(cards()[0].getAttribute('href')).toContain(
      encodeURIComponent('view=all')
    );

    fireEvent.click(screen.getByRole('button', { name: '同名合併' }));
    await waitFor(() => expect(cardCount()).toBe(2));
    expect(window.localStorage.getItem('mangaSearchView')).toBe('merge');
    expect(cards()[0].getAttribute('href')).not.toContain(
      encodeURIComponent('view=all')
    );
  });
});
