import {
  formatMangaPopularStatus,
  formatMangaSearchStatus,
  readMangaSourceHealth,
  recordMangaSourceHealth,
} from '@/lib/manga-source-health';

const STORAGE_KEY = 'moontv_manga_source_health';
const TTL_MS = 6 * 60 * 60 * 1000;

describe('recordMangaSourceHealth / readMangaSourceHealth', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.restoreAllMocks();
  });

  it('寫入成功量測並可讀回', () => {
    recordMangaSourceHealth([{ sourceId: 'a', elapsedMs: 800, failed: false }]);
    const read = readMangaSourceHealth();
    expect(read.a.elapsedMs).toBe(800);
    expect(read.a.failed).toBe(false);
  });

  it('失敗的來源不保留 elapsedMs', () => {
    recordMangaSourceHealth([
      { sourceId: 'a', elapsedMs: 800, failed: true },
    ]);
    expect(readMangaSourceHealth().a).toEqual({
      failed: true,
      measuredAt: expect.any(Number),
    });
  });

  it('逾時的來源保留 timedOut 旗標', () => {
    const map = recordMangaSourceHealth([
      { sourceId: 'a', failed: true, timedOut: true },
    ]);
    expect(map.a).toMatchObject({ failed: true, timedOut: true });
    expect(readMangaSourceHealth().a.timedOut).toBe(true);
  });

  it('來源自己回報錯誤時不標 timedOut', () => {
    const map = recordMangaSourceHealth([
      { sourceId: 'a', failed: true, timedOut: false },
    ]);
    expect(map.a.timedOut).toBeUndefined();
  });

  it('成功的來源即使誤傳 timedOut 也不會被標記', () => {
    const map = recordMangaSourceHealth([
      { sourceId: 'a', failed: false, elapsedMs: 120, timedOut: true },
    ]);
    expect(map.a).toEqual(
      expect.objectContaining({ failed: false, elapsedMs: 120 })
    );
    expect(map.a.timedOut).toBeUndefined();
  });

  it('後續成功量測會清掉先前的 timedOut', () => {
    recordMangaSourceHealth([{ sourceId: 'a', failed: true, timedOut: true }]);
    const map = recordMangaSourceHealth([
      { sourceId: 'a', failed: false, elapsedMs: 90 },
    ]);
    expect(map.a.timedOut).toBeUndefined();
    expect(map.a.failed).toBe(false);
  });

  it('後續量測覆蓋同一來源的舊值', () => {
    recordMangaSourceHealth([{ sourceId: 'a', elapsedMs: 800, failed: false }]);
    recordMangaSourceHealth([{ sourceId: 'a', failed: true }]);
    expect(readMangaSourceHealth().a.failed).toBe(true);
    expect(readMangaSourceHealth().a.elapsedMs).toBeUndefined();
  });

  it('合併不同來源而非覆蓋整份', () => {
    recordMangaSourceHealth([{ sourceId: 'a', elapsedMs: 100, failed: false }]);
    recordMangaSourceHealth([{ sourceId: 'b', elapsedMs: 200, failed: false }]);
    expect(Object.keys(readMangaSourceHealth()).sort()).toEqual(['a', 'b']);
  });

  it('忽略空的 sourceId', () => {
    recordMangaSourceHealth([{ sourceId: '', elapsedMs: 100, failed: false }]);
    expect(readMangaSourceHealth()).toEqual({});
  });

  it('空清單不寫入', () => {
    recordMangaSourceHealth([]);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('超過 TTL 的紀錄讀取時被濾掉', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        stale: { failed: false, elapsedMs: 100, measuredAt: Date.now() - TTL_MS - 1 },
        fresh: { failed: false, elapsedMs: 100, measuredAt: Date.now() },
      })
    );
    expect(Object.keys(readMangaSourceHealth())).toEqual(['fresh']);
  });

  it('形狀不對的紀錄被忽略，不會炸掉整份', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        bad: { failed: 'no', measuredAt: 'soon' },
        good: { failed: false, elapsedMs: 100, measuredAt: Date.now() },
      })
    );
    expect(Object.keys(readMangaSourceHealth())).toEqual(['good']);
  });

  it('壞掉的 JSON 回空物件', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json');
    expect(readMangaSourceHealth()).toEqual({});
  });

  it('localStorage 寫入失敗時仍回傳記憶體結果', () => {
    // jsdom 的 localStorage 是 Proxy，jest.spyOn 取不到可 mock 的方法，
    // 直接換掉 Storage.prototype.setItem
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('quota exceeded');
    };
    try {
      const result = recordMangaSourceHealth([
        { sourceId: 'a', elapsedMs: 100, failed: false },
      ]);
      expect(result.a.elapsedMs).toBe(100);
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});

describe('formatMangaPopularStatus / formatMangaSearchStatus', () => {
  const at = Date.now();
  const probe = {
    popularOk: true,
    popularMs: 800,
    searchOk: true,
    searchMs: 2500,
    testedAt: at,
  };

  it('沒有任何資料時不顯示', () => {
    expect(formatMangaPopularStatus(undefined)).toBeNull();
    expect(formatMangaSearchStatus(undefined, undefined)).toBeNull();
  });

  it('熱門版與搜尋版取的是各自能力的數字', () => {
    expect(formatMangaPopularStatus(probe)?.label).toBe('快　0.8 秒');
    expect(formatMangaSearchStatus(probe, undefined)?.label).toBe('慢　2.5 秒');
  });

  it('延遲決定顏色：<1.5s 綠、其餘琥珀', () => {
    expect(formatMangaPopularStatus(probe)?.tone).toBe('good');
    expect(formatMangaSearchStatus(probe, undefined)?.tone).toBe('slow');
  });

  it('該能力失敗時顯示連不上，另一能力不受連帶', () => {
    const failed = { ...probe, searchOk: false };
    expect(formatMangaSearchStatus(failed, undefined)).toMatchObject({
      label: '連不上',
      tone: 'bad',
    });
    expect(formatMangaPopularStatus(failed)?.label).toBe('快　0.8 秒');
  });

  it('搜尋版：probe 優先於被動量測', () => {
    const health = { failed: true, measuredAt: at };
    // 被動量測說失效，但管理員測試說可用 —— 以 probe 為準
    expect(formatMangaSearchStatus(probe, health)?.label).toBe('慢　2.5 秒');
  });

  it('搜尋版：沒有 probe 時退回被動量測', () => {
    const health = { failed: false, elapsedMs: 900, measuredAt: at };
    expect(formatMangaSearchStatus(undefined, health)).toEqual({
      label: '快　0.9 秒',
      tone: 'good',
    });
    // 成功但沒有耗時：沒有東西可寫
    expect(
      formatMangaSearchStatus(undefined, { failed: false, measuredAt: at })
    ).toBeNull();
  });

  it('搜尋版：太慢和連不上分開寫，太慢不標紅', () => {
    // 3 秒切斷只代表這一次太慢；標成「連不上」會讓使用者去停用其實健康的來源
    const health = { failed: true, timedOut: true, measuredAt: at };
    expect(formatMangaSearchStatus(undefined, health)).toEqual({
      label: '上次等太久',
      tone: 'slow',
    });
    expect(
      formatMangaSearchStatus(undefined, { failed: true, measuredAt: at })
    ).toEqual({ label: '連不上', tone: 'bad' });
  });

  // 熱門版刻意沒有 health 參數（被動量測只代表搜尋能力），
  // 錯配已由簽名擋住，不需要對應的行為測試
});
