/**
 * @jest-environment node
 */
import { validateProxyUrlServerSide } from '@/lib/server/ssrf';
import {
  fetchVodUpstream,
  resolveVodProxyBase,
} from '@/lib/server/vod-proxy-fetch';

jest.mock('@/lib/server/ssrf', () => ({
  validateProxyUrlServerSide: jest.fn(),
}));

describe('fetchVodUpstream', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = originalFetch;
    jest.mocked(validateProxyUrlServerSide).mockResolvedValue(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('SSRF 檢查未通過時直接拒絕且不發請求', async () => {
    jest.mocked(validateProxyUrlServerSide).mockResolvedValue(false);
    const mockFetch = jest.fn();
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchVodUpstream('https://127.0.0.1/a.m3u8');
    expect(result).toEqual({ ok: false, reason: 'forbidden' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('HTTPS 正常時直接成功，不重試 HTTP', async () => {
    const fakeResponse = { ok: true, status: 200, url: 'https://cdn.test/a.m3u8' };
    const mockFetch = jest.fn().mockResolvedValue(fakeResponse);
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchVodUpstream('https://cdn.test/a.m3u8');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url).toBe('https://cdn.test/a.m3u8');
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('HTTPS 連線重設時自動退回 HTTP，且重試前再次過 SSRF 檢查', async () => {
    const fakeResponse = { ok: true, status: 200, url: 'http://cdn.test/a.m3u8' };
    const mockFetch = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(fakeResponse);
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchVodUpstream('https://cdn.test/a.m3u8');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url).toBe('http://cdn.test/a.m3u8');
    }
    expect(validateProxyUrlServerSide).toHaveBeenNthCalledWith(
      1,
      'https://cdn.test/a.m3u8'
    );
    expect(validateProxyUrlServerSide).toHaveBeenNthCalledWith(
      2,
      'http://cdn.test/a.m3u8'
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://cdn.test/a.m3u8',
      expect.objectContaining({
        headers: expect.objectContaining({ Referer: 'http://cdn.test/a.m3u8' }),
      })
    );
  });

  it('本來就是 HTTP 時連線失敗不再重試', async () => {
    const mockFetch = jest.fn().mockRejectedValue(new TypeError('fetch failed'));
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchVodUpstream('http://cdn.test/a.m3u8');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('network');
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('resolveVodProxyBase', () => {
  const makeReq = (url: string, headers: Record<string, string> = {}) =>
    ({
      url,
      headers: {
        get: (name: string) => headers[name.toLowerCase()] ?? null,
      },
    } as unknown as Request);

  it('反代環境優先讀 x-forwarded-proto 與 x-forwarded-host', () => {
    expect(
      resolveVodProxyBase(
        makeReq('http://127.0.0.1:3000/api/proxy/vod/m3u8', {
          'x-forwarded-proto': 'https, http',
          'x-forwarded-host': 'moontv.example.com:3290',
          host: '127.0.0.1:3000',
        })
      )
    ).toBe('https://moontv.example.com:3290/api/proxy/vod');
  });

  it('沒有轉發標頭時沿用 referer 協定與 host', () => {
    expect(
      resolveVodProxyBase(
        makeReq('http://127.0.0.1:3000/api/proxy/vod/m3u8', {
          referer: 'https://site.test/play',
          host: 'site.test',
        })
      )
    ).toBe('https://site.test/api/proxy/vod');
  });

  it('非法 host 標頭不拼接進代理網址', () => {
    expect(
      resolveVodProxyBase(
        makeReq('not-a-valid-url', {
          'x-forwarded-proto': 'https',
          host: 'evil.com/path',
        })
      )
    ).toBe('/api/proxy/vod');
  });
});
