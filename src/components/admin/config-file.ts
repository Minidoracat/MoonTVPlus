/** 設定檔（JSON）的檢查與合併；瀏覽器的錯誤訊息各家不同又是英文，自己找位置 */

interface JsonError {
  /** 第幾行，從 1 開始 */
  line: number;
  title: string;
}

class Stop extends Error {
  constructor(readonly at: number, readonly what: string) {
    super(what);
  }
}

/** JSON 只認這四種空白，\s 還會多收全形空白、NBSP 和 BOM */
const TOKEN =
  // JSON 的字串裡不能直接放控制字元，所以要寫出來
  // eslint-disable-next-line no-control-regex
  /[ \t\r\n]*(?:([{}[\],:])|("(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*")|(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])|(?:true|false|null)\b)|$)/y;

/** 有些編輯器會在檔案最前面放一個看不見的記號（BOM），JSON.parse 不收 */
export const dropBom = (text: string) => text.replace(/^\uFEFF/, '');

/** 找出第一個寫錯的地方；格式正確回 null */
export const findJsonError = (text: string): JsonError | null => {
  let pos = 0;
  /** 上一個字結束的位置：少逗號要指到那一行 */
  let last = 0;
  let token = '';

  const next = () => {
    last = pos;
    TOKEN.lastIndex = pos;
    const found = TOKEN.exec(text);
    if (!found) {
      const at = pos + text.slice(pos).search(/[^ \t\r\n]/);
      if (/\s/.test(text[at])) {
        throw new Stop(at, '有特殊的空白，要換成一般的空白');
      }
      if (text[at] === '"') throw new Stop(at, '的引號沒有關好');
      if (/['‘’“”「]/.test(text[at])) throw new Stop(at, '要用雙引號 "');
      if (text[at] === '/' || text[at] === '#') {
        throw new Stop(at, '不能寫註解');
      }
      throw new Stop(at, '有看不懂的字');
    }
    pos = TOKEN.lastIndex;
    token = found[1] ?? found[2] ?? found[3] ?? '';
  };

  const list = (close: string, item: () => void) => {
    next();
    if (token === close) return;
    for (;;) {
      item();
      next();
      if (token === close) return;
      if (token !== ',') {
        throw new Stop(last, token ? '後面少一個逗號' : `後面少一個 ${close}`);
      }
      const comma = pos - 1;
      next();
      if (token === close) throw new Stop(comma, '最後多了一個逗號');
    }
  };

  const value = () => {
    if (token === '{') {
      list('}', () => {
        if (token[0] !== '"') throw new Stop(pos - 1, '的名稱要用雙引號 "');
        next();
        if (token !== ':') throw new Stop(last, '的名稱後面少一個冒號');
        next();
        value();
      });
    } else if (token === '[') {
      list(']', value);
    } else if (!token || ',:]}'.includes(token)) {
      throw new Stop(last, '後面少了內容');
    }
  };

  try {
    next();
    value();
    next();
    if (token) throw new Stop(pos - 1, '多了一段內容');
    return null;
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    const line = text.slice(0, error.at).split('\n').length;
    return { line, title: `第 ${line} 行${error.what}` };
  }
};

export type ConfigCheck =
  | { ok: true; sources: number; categories: number }
  | { ok: false; title: string; line?: number };

/** 看設定檔能不能用：能用就數有幾個來源、分類 */
export const checkConfigFile = (text: string): ConfigCheck => {
  if (!text.trim()) return { ok: false, title: '內容是空的' };
  let data;
  try {
    const error = findJsonError(text);
    if (error) return { ok: false, ...error };
    data = JSON.parse(text);
  } catch {
    // 邊打字邊檢查，這裡丟出錯誤會整頁變成錯誤畫面
    return { ok: false, title: '格式有錯' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, title: '最外面要用 { } 包起來', line: 1 };
  }
  return {
    ok: true,
    sources: Object.keys(data.api_site ?? {}).length,
    categories: Array.isArray(data.custom_category)
      ? data.custom_category.length
      : 0,
  };
};

/** 手寫的檔案可能有 "代號": null */
type Sites = Record<string, { api?: string } | null>;

/**
 * 把上傳的檔案加進現在的內容（兩份都要先檢查過格式）：
 * 網址已經有的來源略過，代號一樣、網址不同的換成檔案裡的。
 * 檔案裡沒有影片來源就回 null。
 */
export const mergeConfigFile = (current: string, uploaded: string) => {
  const base = current.trim() ? JSON.parse(current) : {};
  const incoming = JSON.parse(uploaded);
  const sites = Object.entries<Sites[string]>(incoming.api_site ?? {}).filter(
    ([, site]) => site && typeof site === 'object'
  );
  const total = sites.length;
  if (!total) return null;
  const existing: Sites = base.api_site ?? {};
  const known = new Set(Object.values(existing).map((site) => site?.api));
  const added = sites.filter(([, site]) => !site?.api || !known.has(site.api));
  return {
    total,
    added: added.length,
    skipped: total - added.length,
    replaced: added.filter(([key]) => key in existing).length,
    /** 檔案裡還有來源以外的內容（分類、直播…），會蓋過現在的 */
    others: Object.keys(incoming).some((key) => key !== 'api_site'),
    text: JSON.stringify(
      {
        ...base,
        ...incoming,
        api_site: { ...existing, ...Object.fromEntries(added) },
      },
      null,
      2
    ),
  };
};
