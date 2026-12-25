import { useEffect, useRef } from 'react';

/**
 * 面板與返回鍵。
 *
 * 每打開一層面板，瀏覽紀錄就多放一筆同網址的紀錄；手機按返回時先關面板，不會離開
 * 這一頁。這裡只比「開著幾層」和「多放了幾筆」，差多少就補多少，所以關掉一層同時
 * 開另一層會共用同一筆，面板不肯關（改了還沒儲存）也會自己補回來。
 *
 * 換頁都從 navigate 走（TopProgressBar 會轉過來），做完再通知 finishNavigation。
 * 面板開著時新的頁蓋掉面板那一筆：載入中按返回是取消換頁、關掉面板；
 * 換好之後按返回，直接回到原本的頁。
 */

interface Layer {
  close: () => void;
  quiet: boolean;
}

/** 每一筆瀏覽紀錄都帶著的記號 */
interface Marks {
  /** 這一頁的代號：返回後還是同一個代號，就是只關了面板 */
  uiPage?: string;
  /** 上面多放了幾層 */
  uiLayer?: number;
  /** 前一筆也是站內的頁：「返回」退一頁；沒有的話去指定的頁 */
  uiInner?: boolean;
}

const stack: Layer[] = [];
let pageId = '';
let depth = 0;
let inner = false;
/** 這一筆最新的樣子。換集、換篩選會改網址，退掉面板那筆之後要帶回來 */
let current = { url: '', state: null as unknown };

/** 正在載入的換頁；push 是新的一頁，不是取代 */
let pending: { from: string; push: boolean } | null = null;
/** 是我們自己退回去的，不是使用者按返回 */
let goingBack = false;
let backTimer = 0;
let syncTimer = 0;
/** 按了頁面上的「返回」，到這個時間以前再按不算 */
let leavingUntil = 0;

/** 面板那幾筆退到剩 keep 筆才能做的事 */
const waiting: { run: () => void; keep: number }[] = [];

/** 每一頁離開時捲到哪裡；重新整理就忘了 */
const tops = new Map<string, number>();
/** 按返回回到看過的頁，還沒再去別頁 */
let returned = false;
/** 而且還沒捲回去。之後同一頁只是換網址，不能又捲一次 */
let unscrolled = false;
let scrollFrame = 0;
/** 這幾種頁自己管捲動，或一進去就該看到最上面的播放器 */
const OWN_SCROLL =
  /^\/(tv|play|live|duanju\/play|manga\/read|books\/read)(\/|$)/;

/** 井字號後面不算：只換那一段不是換頁 */
const here = () => window.location.pathname + window.location.search;

const remember = () => {
  current = { url: window.location.href, state: window.history.state };
};

const adopt = (state: unknown) => {
  const { uiPage = '', uiLayer = 0, uiInner = false } = (state ?? {}) as Marks;
  pageId = uiPage;
  depth = uiLayer;
  inner = uiInner;
};

/** 把記號寫到這一筆上（下面改過的 replaceState 會補） */
const stamp = () => window.history.replaceState(window.history.state, '');

const closeAll = () => [...stack].reverse().forEach((layer) => layer.close());

const ensureId = () => {
  if (pageId) return;
  pageId = `${Date.now()}-${Math.random()}`;
  stamp();
};

/** 這次返回的那一頁，知不知道離開時捲到哪裡 */
export const willScrollBack = () =>
  returned && tops.has(pageId) && !OWN_SCROLL.test(window.location.pathname);

const stopScroll = () => window.cancelAnimationFrame(scrollFrame);

/**
 * 內容是陸續讀到的：先捲到底，清單會接著載入，夠高了才停。使用者一動就不捲了。
 * 上面還有東西會晚到的頁給 ready，等到齊再捲。
 */
export const scrollBack = (top: number, ready = () => true) => {
  const until = Date.now() + 8000;
  const step = () => {
    const go = ready();
    // 只能寫 body：寫到 html 上，iOS 會整頁點不動
    if (go) document.body.scrollTop = top;
    if ((!go || document.body.scrollTop < top - 1) && Date.now() < until) {
      scrollFrame = window.requestAnimationFrame(step);
    }
  };
  stopScroll();
  scrollFrame = window.requestAnimationFrame(step);
};

/** 多放一筆 */
const enter = () => {
  ensureId();
  depth += 1;
  window.history.pushState(
    { ...window.history.state, uiLayer: depth } as Marks,
    ''
  );
};

const unwind = (count: number) => {
  goingBack = true;
  // 那一步可能被頁面裡的外站框用掉（例：預告片）。等不到就當作退好了，
  // 再試還是可能沒有反應，後面的換頁會永遠排不到
  backTimer = window.setTimeout(() => {
    goingBack = false;
    depth = Math.max(0, depth - count);
    stamp();
    flush();
    schedule();
  }, 2000);
  window.history.go(-count);
};

const sync = () => {
  if (pending || goingBack) return;
  if (stack.length < depth) unwind(depth - stack.length);
  while (depth < stack.length) enter();
};

// 等這一輪的畫面更新做完再比，關一層又開一層才不會多退一次
const schedule = (wait = 0) => {
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(sync, wait);
};

const flush = () => {
  while (waiting.length && !goingBack) {
    const [{ run, keep }] = waiting;
    if (depth > keep) unwind(depth - keep);
    else {
      waiting.shift();
      run();
    }
  }
};

/** 正在退的時候換網址會寫到別筆，要排隊 */
const afterLayers = (run: () => void, keep = Infinity) => {
  waiting.push({ run, keep });
  flush();
};

const handlePopState = (event: PopStateEvent) => {
  const state = event.state as Marks | null;
  const byUser = !goingBack;
  const cancelled = byUser && pending;
  window.clearTimeout(backTimer);
  goingBack = false;
  pending = null;

  if (pageId && state?.uiPage === pageId) {
    // 只是關面板，不讓路由器當成換頁重畫；換頁途中按的要讓它知道，才會取消
    if (!cancelled) event.stopImmediatePropagation();
    depth = state.uiLayer ?? 0;
    if (window.location.href !== current.url) {
      window.history.replaceState(current.state, '', current.url);
    }
    if (byUser) {
      stack
        .slice(depth)
        .reverse()
        .forEach((layer) => layer.close());
    }
    flush();
  } else {
    stopScroll();
    if (pageId) tops.set(pageId, document.body.scrollTop);
    adopt(state);
    returned = true;
    unscrolled = true;
    remember();
    closeAll();
    // 路由器處理完這次返回再換頁，不然會被它取消
    window.setTimeout(flush);
  }
  // 關面板的畫面更新要一點時間；到時候還開著的就是不肯關
  schedule(50);
};

const handleEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const panels = stack.filter((layer) => !layer.quiet);
  const top = panels[panels.length - 1];
  if (!top) return;
  event.preventDefault();
  top.close();
};

const lockScroll = () => {
  document.body.style.overflow = stack.some((layer) => !layer.quiet)
    ? 'hidden'
    : '';
};

if (typeof window !== 'undefined') {
  const { history } = window;
  const write = history.replaceState.bind(history);
  // Next 每次更新都會整份重寫這一筆，把記號補回去
  history.replaceState = (state, unused, url) => {
    write(
      { ...state, uiPage: pageId, uiLayer: depth, uiInner: inner } as Marks,
      unused,
      url
    );
    remember();
  };
  // 在模組載入時就掛上，才會比 Next 的路由器先收到
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('keydown', handleEscape);
  // 使用者自己開始捲或按了，就不要再搶
  ['wheel', 'touchstart', 'mousedown', 'keydown'].forEach((type) =>
    window.addEventListener(type, stopScroll, { capture: true, passive: true })
  );
  // 面板開著時重新整理：等頁面畫好，sync 會發現沒有面板，自己退掉那幾筆
  adopt(history.state);
  stamp();
}

/** 頁面上的「返回」：前一筆是站內的頁就退一頁，不是就去 fallback */
export const goBack = (
  router: { push: (href: string) => void },
  fallback: string
) => {
  // 連按兩下只退一頁
  if (Date.now() < leavingUntil) return;
  leavingUntil = Date.now() + 3000;
  // 面板開著時上面多放了幾筆，一起退掉才會真的離開
  if (inner) afterLayers(() => unwind(depth + 1));
  else router.push(fallback);
};

/** 換頁。load 才是真的去換，cover 表示蓋掉現在這一筆 */
export const navigate = (
  { pathname, search }: URL,
  push: boolean,
  load: (cover: boolean) => void
) => {
  const run = () => {
    const from = here();
    // 又按回現在這個網址：前一次換頁已經被取消
    pending = pathname + search === from ? null : { from, push };
    returned = false;
    stopScroll();
    if (push) {
      ensureId();
      tops.set(pageId, document.body.scrollTop);
    }
    load(!push || depth > 0);
  };
  if (push && depth > 1) {
    // 全部退掉再放一筆給新的頁蓋，不然第二層還留在「往前」
    afterLayers(() => {
      enter();
      run();
    }, 0);
  } else {
    // 取代成別頁時，要換掉的是頁面本身那一筆，面板的要先退掉
    const stay = push || pathname === window.location.pathname;
    afterLayers(run, stay ? Infinity : 0);
  }
};

/** 換頁做完或被取消了。換到別頁時，開著的面板一起關掉 */
export const finishNavigation = (pageChanged: boolean) => {
  const moved = pending && pending.from !== here();
  // 沒有記號的是路由器新放的一筆
  const pushed =
    (moved && pending?.push) || window.history.state?.uiLayer === undefined;
  if (pushed) inner = true;
  if (pushed || (moved && pageChanged)) {
    depth = 0;
    // 同一頁換條件也要換代號，不然返回前一個條件會被當成只是關面板
    pageId = '';
  }
  pending = null;
  stamp();
  leavingUntil = Math.min(leavingUntil, Date.now() + 300);
  if (pageChanged) closeAll();
  if (unscrolled && willScrollBack()) scrollBack(tops.get(pageId) ?? 0);
  unscrolled = false;
  schedule(pageChanged ? 50 : 0);
};

/** 只改網址列，不換頁。正要換到別頁時不改：路由器會以為那次換頁不要了 */
export const replaceUrl = (url: string) => {
  if (!pending) window.history.replaceState({}, '', url);
};

/**
 * 面板打開時呼叫：返回鍵與 Esc 會關掉最上面那層，後面的頁面不能捲。
 * quiet：畫面上沒有東西，只想攔返回鍵（例：改了還沒儲存），Esc 和捲動照常。
 */
export const useLayer = (open: boolean, onClose: () => void, quiet = false) => {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const layer = { close: () => close.current(), quiet };
    stack.push(layer);
    lockScroll();
    schedule();
    return () => {
      const index = stack.indexOf(layer);
      if (index >= 0) stack.splice(index, 1);
      lockScroll();
      schedule();
    };
  }, [open, quiet]);
};
