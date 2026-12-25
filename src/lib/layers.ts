import { useEffect, useRef } from 'react';

/**
 * 面板與返回鍵。
 *
 * 每打開一層面板，瀏覽紀錄就多放一筆同網址的紀錄；手機按返回時先關面板，不會離開
 * 這一頁。這裡只比「開著幾層」和「多放了幾筆」，差多少就補多少，所以關掉一層同時
 * 開另一層會共用同一筆。
 *
 * 換頁時（TopProgressBar 會通知）用取代的方式蓋掉面板那一筆，返回才會直接回到原本的頁。
 */

interface Layer {
  close: () => void;
  quiet: boolean;
}
interface LayerState {
  uiPage?: string;
  uiLayer?: number;
}

const stack: Layer[] = [];
/** 這個分頁在站內換過頁：「返回」就退一頁，沒有的話去指定的頁 */
const INNER_KEY = 'uiInner';
/** 目前位置上面多放了幾筆 */
let depth = 0;
/** 這一頁的代號：返回後還是同一個代號，就是只關了面板 */
let pageId = '';
/** 是我們自己退回去的，不是使用者按返回 */
let goingBack = false;
let navigating = false;
/** 正要去的網址 */
let destination = '';
/** 按了頁面上的「返回」，還沒退完 */
let leaving = false;
/** 等面板那幾筆退完才能做的換頁 */
const waiting: (() => void)[] = [];
/** 面板開著時按了換頁：新的那一頁取代了面板那一筆 */
let replacedLayer = false;
let navigationTimer = 0;
let syncTimer = 0;
/** 換集、換篩選會改網址；退掉面板那筆之後要把最新的網址帶回來 */
let current: { url: string; state: unknown } | null = null;

const remember = () => {
  current = { url: window.location.href, state: window.history.state };
};

const closeAll = () =>
  stack
    .splice(0)
    .reverse()
    .forEach((layer) => layer.close());

const sync = () => {
  syncTimer = 0;
  if (navigating || goingBack) return;
  if (stack.length > depth) {
    if (!depth) {
      pageId = `${Date.now()}-${Math.random()}`;
      window.history.replaceState(
        { ...window.history.state, uiPage: pageId },
        ''
      );
      remember();
    }
    while (depth < stack.length) {
      depth += 1;
      window.history.pushState(
        { ...window.history.state, uiPage: pageId, uiLayer: depth },
        ''
      );
    }
  } else if (stack.length < depth) {
    goingBack = true;
    remember();
    window.history.go(stack.length - depth);
  }
};

// 等這一輪的畫面更新做完再比，關一層又開一層才不會多退一次
const schedule = () => {
  if (!syncTimer) syncTimer = window.setTimeout(sync);
};

/**
 * 面板那幾筆還在退的時候換網址會寫到別筆，等退完再做。
 * replacePage：要取代的是頁面本身那一筆，先把面板的退掉
 */
export const afterLayers = (run: () => void, replacePage = false) => {
  if (replacePage && depth && !goingBack) {
    goingBack = true;
    remember();
    window.history.go(-depth);
  }
  if (goingBack) waiting.push(run);
  else run();
};

const handlePopState = (event: PopStateEvent) => {
  updateLayers(event);
  waiting.splice(0).forEach((run) => run());
};

const updateLayers = (event: PopStateEvent) => {
  const state = event.state as LayerState | null;
  if (!pageId || state?.uiPage !== pageId) {
    goingBack = false;
    depth = 0;
    pageId = '';
    closeAll();
    // 別頁留下的面板紀錄：再退一筆就是那一頁本身
    if (state?.uiLayer) {
      event.stopImmediatePropagation();
      window.history.back();
    }
    return;
  }

  // 只是關面板：不讓路由器當成換頁重畫
  event.stopImmediatePropagation();
  const target = state.uiLayer ?? 0;
  const byUser = !goingBack && target < depth;
  goingBack = false;
  depth = target;
  if (current && window.location.href !== current.url) {
    window.history.replaceState(
      { ...(current.state as object), uiPage: pageId, uiLayer: target },
      '',
      current.url
    );
  }
  if (byUser) {
    // 當場移出清單：等畫面更新才移，下面的比對會以為又開了一層
    stack
      .splice(target)
      .reverse()
      .forEach((layer) => layer.close());
  }
  schedule();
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
  // 在模組載入時就掛上，才會比 Next 的路由器先收到
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('keydown', handleEscape);
  const { uiLayer, ...rest } = (window.history.state ?? {}) as LayerState;
  if (uiLayer) window.history.replaceState(rest, '');
  // 重新整理還是同一段瀏覽；從外面開進來或另開分頁就重新算
  const [entry] = (performance.getEntriesByType?.('navigation') ??
    []) as PerformanceNavigationTiming[];
  if (entry?.type === 'navigate') sessionStorage.removeItem(INNER_KEY);
}

/** 頁面上的「返回」：站內有上一頁就退一頁，沒有就去 fallback */
export const goBack = (
  router: { back: () => void; push: (href: string) => void },
  fallback: string
) => {
  if (!sessionStorage.getItem(INNER_KEY)) {
    router.push(fallback);
    return;
  }
  // 連按兩下只退一頁
  if (leaving) return;
  leaving = true;
  afterLayers(() => {
    const timer = window.setTimeout(() => {
      leaving = false;
      // 已經退到最前面時瀏覽器不會有反應，按了要有地方去
      router.push(fallback);
    }, 600);
    window.addEventListener(
      'popstate',
      () => {
        leaving = false;
        window.clearTimeout(timer);
      },
      { once: true, capture: true }
    );
    // 面板開著時上面多放了幾筆，一起退掉才會真的離開
    if (depth) window.history.go(-depth - 1);
    else router.back();
  });
};

/** 網址要變了。回傳 true 表示有面板開著 */
export const startNavigation = (target: string) => {
  const { href } = new URL(target, window.location.href);
  if (href !== window.location.href) {
    navigating = true;
    destination = href;
    window.clearTimeout(navigationTimer);
    // 換頁失敗或被取消時不會有人通知，過一陣子自己恢復
    navigationTimer = window.setTimeout(() => {
      navigating = false;
      replacedLayer = false;
      schedule();
    }, 10000);
  }
  return depth > 0;
};

/** 按連結或 push：面板開著就用取代的，但它是新的一頁，返回要回到換之前 */
export const startPush = (target: string) => {
  const replace = startNavigation(target);
  replacedLayer = replace && navigating;
  return replace;
};

/** 網址更新完成；換到別頁時，開著的面板一起關掉 */
export const finishNavigation = (pageChanged: boolean) => {
  // 這次才剛做完，下一次換網址已經開始：等下一次做完再比
  if (navigating && !pageChanged && window.location.href !== destination) return;
  navigating = false;
  window.clearTimeout(navigationTimer);
  remember();
  if (pageChanged || replacedLayer) depth = 0;
  replacedLayer = false;
  // 同一頁換條件：前一筆還留著舊代號，返回時會被當成只是關面板
  if (!depth) pageId = '';
  if (pageChanged) {
    sessionStorage.setItem(INNER_KEY, '1');
    closeAll();
  }
  schedule();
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
