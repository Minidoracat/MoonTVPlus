/** @jest-environment jsdom */

// 被測的檔案每次重新載入才匯入，這行讓它仍是模組
export {};

let mockUser = 'amy';
jest.mock('./auth', () => ({
  getAuthInfoFromBrowserCookie: () => ({ username: mockUser }),
}));

type Values = Record<string, string>;

/** 假的帳號那邊：時間自己記，跟每台裝置的時鐘無關 */
const server = {
  now: 5000,
  down: false,
  record: null as null | { data: Values; sentAt: number; updatedAt: number },
  puts: [] as { data: Values; keepalive?: boolean }[],
  /** 另一台裝置存了一份；sentAt 是那台自己的時鐘 */
  save(data: Values, sentAt: number) {
    this.record = { data, sentAt, updatedAt: ++this.now };
  },
};

const reply = (body: unknown) => ({ ok: true, json: async () => body });
const fakeFetch = jest.fn(async (_url: string, init: RequestInit = {}) => {
  if (server.down) throw new TypeError('Failed to fetch');
  if (init.method === 'PUT') {
    const { payload } = JSON.parse(String(init.body));
    server.puts.push({ data: payload.data, keepalive: init.keepalive });
    const changed =
      JSON.stringify(payload.data) !== JSON.stringify(server.record?.data);
    if (changed) server.save(payload.data, payload.updatedAt);
    return reply({ ok: true, changed, updatedAt: server.record?.updatedAt });
  }
  const { record } = server;
  return reply({
    payload: record && {
      version: 1,
      data: record.data,
      updatedAt: record.sentAt,
    },
    updatedAt: record?.updatedAt ?? null,
  });
});

let listeners: [EventTarget, string, EventListener][] = [];
const closePage = () => {
  listeners.forEach(([target, type, listener]) =>
    target.removeEventListener(type, listener)
  );
  listeners = [];
};
/** 重新載入一次網站；上一頁的監聽跟著消失 */
const openPage = async () => {
  closePage();
  jest.resetModules();
  return import('./local-settings-cloud.client');
};
const leave = async () => {
  window.dispatchEvent(new Event('pagehide'));
  // 等假伺服器的回應處理完
  for (let step = 0; step < 20; step++) await Promise.resolve();
};

beforeEach(() => {
  localStorage.clear();
  // 沒選過就是繁體，會自動補一項搜尋設定；不測語言的先用簡體
  localStorage.setItem('interfaceTraditionalChinese', 'false');
  mockUser = 'amy';
  Object.assign(server, { now: 5000, down: false, record: null, puts: [] });
  Object.assign(window, {
    fetch: fakeFetch,
    RUNTIME_CONFIG: {
      STORAGE_TYPE: 'redis',
      LOCAL_SETTINGS_SYNC_MODE: 'auto',
    },
  });
  [window, document].forEach((target) => {
    const add = target.addEventListener.bind(target);
    jest
      .spyOn(target as Window, 'addEventListener')
      .mockImplementation((type: string, listener: unknown) => {
        listeners.push([target, type, listener as EventListener]);
        add(type, listener as EventListener);
      });
  });
});
afterEach(() => {
  closePage();
  jest.restoreAllMocks();
});

describe('時間只看伺服器', () => {
  it('送出那台的時鐘慢了，拿過一次就不再重蓋', async () => {
    server.save({ exactSearch: 'false' }, 1);
    await (await openPage()).syncSettings();
    expect(localStorage.getItem('exactSearch')).toBe('false');

    const page = await openPage();
    const applied = jest.fn();
    window.addEventListener(page.SETTINGS_APPLIED_EVENT, applied);
    await page.syncSettings();
    expect(applied).not.toHaveBeenCalled();
    expect(server.puts).toEqual([]);
  });

  it('送出那台的時鐘快了，之後別台存的還是拿得到', async () => {
    server.save({ exactSearch: 'false' }, 9e15);
    await (await openPage()).syncSettings();
    server.save({ exactSearch: 'true' }, 1);
    await (await openPage()).syncSettings();
    expect(localStorage.getItem('exactSearch')).toBe('true');
  });
});

describe('每台各選各的不跟著走', () => {
  const mine = {
    interfaceTraditionalChinese: 'true',
    crossRegionTitleSearch: 'false',
    searchTraditionalToSimplified: 'true',
  };
  const kept = () =>
    Object.fromEntries(
      Object.keys(mine).map((key) => [key, localStorage.getItem(key)])
    );
  beforeEach(() =>
    Object.entries(mine).forEach(([key, value]) =>
      localStorage.setItem(key, value)
    )
  );

  it.each(['pullSettings', 'syncSettings'] as const)(
    '%s 拿到沒有這些鍵的舊備份，本機的值留著',
    async (pull) => {
      localStorage.setItem('danmakuMaxCount', '50');
      server.save({ exactSearch: 'false' }, 1);
      await (await openPage())[pull]();
      expect(kept()).toEqual(mine);
      expect(localStorage.getItem('exactSearch')).toBe('false');
      // 其他沒備份到的照舊回到預設
      expect(localStorage.getItem('danmakuMaxCount')).toBeNull();
    }
  );

  it('備份裡就算有語言和各地片名也不套用，送出時也不帶', async () => {
    server.save(
      {
        interfaceTraditionalChinese: 'false',
        crossRegionTitleSearch: 'true',
        searchTraditionalToSimplified: 'true',
      },
      1
    );
    const page = await openPage();
    await page.pullSettings();
    expect(kept()).toEqual(mine);
    await page.pushSettings();
    expect(server.record?.data).toEqual({
      searchTraditionalToSimplified: 'true',
    });
  });

  it('繁體介面自動打開的那一項，不會蓋掉使用者在別台關掉的', async () => {
    localStorage.removeItem('searchTraditionalToSimplified');
    server.save({ searchTraditionalToSimplified: 'false' }, 1);
    await (await openPage()).syncSettings();
    expect(localStorage.getItem('searchTraditionalToSimplified')).toBe('false');
    expect(server.puts).toEqual([]);
  });
});

describe('還沒送出的改動', () => {
  it('剛改完就離開，馬上送出而且關掉分頁也會送完', async () => {
    server.save({ exactSearch: 'true' }, 1);
    await (await openPage()).syncSettings();
    localStorage.setItem('exactSearch', 'false');
    await leave();
    expect(server.puts).toEqual([
      { data: { exactSearch: 'false' }, keepalive: true },
    ]);
    // 沒有新的改動就不再送
    await leave();
    expect(server.puts).toHaveLength(1);
  });

  it('沒送成功的，下次打開留著並補送，別台改的也拿得到', async () => {
    server.save({ exactSearch: 'true', danmakuMaxCount: '50' }, 1);
    await (await openPage()).syncSettings();
    localStorage.setItem('exactSearch', 'false');
    server.down = true;
    await leave();
    server.down = false;
    server.save({ exactSearch: 'true', danmakuMaxCount: '80' }, 2);

    await (await openPage()).syncSettings();
    const both = { exactSearch: 'false', danmakuMaxCount: '80' };
    expect(localStorage.getItem('exactSearch')).toBe('false');
    expect(localStorage.getItem('danmakuMaxCount')).toBe('80');
    expect(server.record?.data).toEqual(both);
  });

  it('打開後還在拿的時候改的，不會被拿回來的蓋掉', async () => {
    localStorage.setItem('exactSearch', 'true');
    server.save({ exactSearch: 'true', danmakuMaxCount: '50' }, 1);
    const syncing = (await openPage()).syncSettings();
    localStorage.setItem('exactSearch', 'false');
    await syncing;
    expect(localStorage.getItem('exactSearch')).toBe('false');
    expect(server.record?.data).toEqual({
      exactSearch: 'false',
      danmakuMaxCount: '50',
    });
  });

  it('打開時沒拿到帳號那份，離開時不送，免得蓋掉別台的', async () => {
    server.save({ danmakuMaxCount: '80' }, 1);
    server.down = true;
    expect(await (await openPage()).syncSettings()).toBe('fail');
    server.down = false;
    localStorage.setItem('exactSearch', 'false');
    await leave();
    expect(server.puts).toEqual([]);

    await (await openPage()).syncSettings();
    expect(server.record?.data).toEqual({
      danmakuMaxCount: '80',
      exactSearch: 'false',
    });
  });

  it('同一台換人登入，前一個人沒送出的不會跑進後一個人的帳號', async () => {
    server.save({ exactSearch: 'true' }, 1);
    await (await openPage()).syncSettings();
    localStorage.setItem('exactSearch', 'false');

    mockUser = 'bob';
    server.save({ exactSearch: 'true' }, 1);
    await (await openPage()).syncSettings();
    expect(localStorage.getItem('exactSearch')).toBe('true');
    expect(server.puts).toEqual([]);
  });
});
