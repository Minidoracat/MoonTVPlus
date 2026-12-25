'use client';

import { useRouter } from 'next/navigation';
import { type RefObject, useEffect, useRef } from 'react';

import { goBack } from '@/lib/layers';
import { isTVRemoteMenuKey } from '@/lib/tv-remote-core';

/**
 * 電視遙控器的按鍵。整個電視版只掛一次（src/app/tv/layout.tsx），真的遙控器、手機、
 * 電腦按 F1 的虛擬遙控器都走這裡。
 *
 * 頁面用 useTVKeys 先看按鍵，回傳 true 就是處理好了；沒人處理才做預設：
 * 方向鍵移焦點、確定按下焦點、選單鍵送 contextmenu、返回退一頁、首頁鍵回 /tv。
 * 確定在放開時才算數，按住就變成選單鍵。
 */

/** up down left right ok menu back home playpause，其他鍵就是原本的 event.key */
type Handler = (key: string, info: { repeat: boolean }) => boolean | void;
type Way = 'up' | 'down' | 'left' | 'right';
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const HOLD_MS = 600;
/** 兩下離得比這個近就算連按，焦點直接跳過去；慢慢捲會追不上 */
const QUICK_MS = 150;
const KEYS: Record<string, string> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'ok',
  Select: 'ok',
  Accept: 'ok',
  Escape: 'back',
  Back: 'back',
  GoBack: 'back',
  BrowserBack: 'back',
  XF86Back: 'back',
  Backspace: 'back',
  Home: 'home',
  MediaPlayPause: 'playpause',
  MediaPlay: 'playpause',
  MediaPause: 'playpause',
};
/**
 * 有些電視只給代號不給名字。返回：Android、瀏覽器、webOS、Tizen；確定：Enter、Android；
 * 播放、暫停：webOS 與 Tizen 的播放和暫停、Tizen 和瀏覽器兩用的那顆
 */
const CODES: Record<number, string> = {
  4: 'back',
  166: 'back',
  461: 'back',
  10009: 'back',
  13: 'ok',
  23: 'ok',
  415: 'playpause',
  19: 'playpause',
  10252: 'playpause',
  179: 'playpause',
};

const FOCUSABLE =
  'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

const handlers: Handler[] = [];

/** 先看按鍵。後打開的先收到，回傳 true 就不再往下 */
export const useTVKeys = (handler: Handler, on = true) => {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!on) return undefined;
    const call: Handler = (key, info) => latest.current(key, info);
    handlers.push(call);
    return () => {
      handlers.splice(handlers.indexOf(call), 1);
    };
  }, [on]);
};

const isTyping = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement &&
    !/^(range|checkbox|radio|button|submit)$/.test(el.type));

/** 焦點只在最上面那一層走：開著面板就是面板，沒有就是整頁 */
const scope = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[aria-modal="true"]')
  ).pop() ?? document.querySelector<HTMLElement>('.ui-tv-app');

const focusables = (root: Element | null = scope()) =>
  root
    ? Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) =>
          !el.closest('[data-tv-skip],[inert]') &&
          el.getClientRects().length > 0 &&
          getComputedStyle(el).visibility !== 'hidden'
      )
    : [];

export const focusTV = (el: HTMLElement, smooth = false) => {
  el.focus({ preventScroll: true });
  el.scrollIntoView({
    block: 'nearest',
    inline: 'nearest',
    behavior:
      smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'smooth'
        : 'auto',
  });
};

/**
 * 往某個方向走，下一個是誰；沒有就是 -1。
 * 先看同方向上離得近的，再看有沒有對齊；sameLine 是只能停在同一條線上的。
 */
export const pickNext = (
  from: Box,
  boxes: Box[],
  way: Way,
  sameLine = false
) => {
  const flat = way === 'left' || way === 'right';
  // 轉成「往右走」來算，四個方向就是同一條式子
  const turn = ({ left, top, right, bottom }: Box) => {
    const [a, b, c, d] = flat
      ? [left, right, top, bottom]
      : [top, bottom, left, right];
    return way === 'left' || way === 'up' ? [-b, -a, c, d] : [a, b, c, d];
  };
  const [start, end, low, high] = turn(from);
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((box, index) => {
    const [a, b, c, d] = turn(box);
    // 焦點框會放大，跟隔壁稍微重疊還是算在前面
    if (a < end - Math.min(end - start, b - a) / 3) return;
    const aside = Math.max(0, c - high, low - d);
    if (sameLine && aside > 0) return;
    const score =
      Math.max(0, a - end) * (flat ? 1 : 3) +
      aside * (flat ? 3 : 1) +
      Math.abs(c - low) / 100;
    if (score < bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
};

/** 最後停在內容的哪一格；從選單按下回到這裡 */
let lastContent: HTMLElement | null = null;
const inMenu = (el: Element) => Boolean(el.closest('[data-tv-menu]'));

const firstOf = (list: HTMLElement[]) =>
  list.find((el) => el.matches('[data-tv-first]')) ??
  list.find((el) => el.closest('[data-tv-first]')) ??
  list.find((el) => !inMenu(el)) ??
  list.find((el) => el.getAttribute('aria-current')) ??
  list[0];

/** smooth：按住不放時要關掉，慢慢捲會追不上焦點 */
export const moveFocus = (way: Way, smooth = true) => {
  const all = focusables();
  const active = document.activeElement as HTMLElement;
  if (!all.includes(active)) {
    const first = firstOf(all);
    if (first) focusTV(first);
    return;
  }
  if (way === 'down' && inMenu(active)) {
    const content = all.filter((el) => !inMenu(el));
    const next =
      lastContent && content.includes(lastContent)
        ? lastContent
        : firstOf(content);
    if (next) focusTV(next, smooth);
    return;
  }
  const line =
    way === 'left' || way === 'right' ? active.closest('[data-tv-row]') : null;
  // 左右不會跑進選單，也不會從選單掉出來；要按上下
  const list = all.filter(
    (el) =>
      el !== active &&
      (way === 'up' || way === 'down' || inMenu(el) === inMenu(active)) &&
      (!line || line.contains(el))
  );
  let next: HTMLElement | undefined =
    list[
      pickNext(
        active.getBoundingClientRect(),
        list.map((el) => el.getBoundingClientRect()),
        way,
        Boolean(line)
      )
    ];
  if (!next) return;
  if (inMenu(next) && !inMenu(active)) {
    next =
      list.find((el) => inMenu(el) && el.getAttribute('aria-current')) ?? next;
  }
  focusTV(next, smooth);
};

export const nameOf = (event: KeyboardEvent) => {
  if (KEYS[event.key]) return KEYS[event.key];
  // 代號跟鍵盤的字會撞（82 是選單鍵，也是 R）：打出一個字的就不看代號
  if (event.key.length === 1) return event.key;
  return isTVRemoteMenuKey(event) ? 'menu' : CODES[event.keyCode] ?? event.key;
};

/** 按鍵的總開關，只掛一次 */
export const useTVKeyboard = () => {
  const router = useRouter();
  useEffect(() => {
    const active = () =>
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    let moved = 0;
    const run = (key: string, repeat = false) => {
      for (let i = handlers.length - 1; i >= 0; i -= 1) {
        if (handlers[i]?.(key, { repeat })) return true;
      }
      if (/^(up|down|left|right)$/.test(key)) {
        const now = performance.now();
        moveFocus(key as Way, !repeat && now - moved > QUICK_MS);
        moved = now;
      } else if (key === 'ok') active()?.click();
      else if (key === 'menu') {
        active()?.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
        );
      } else if (key === 'back') {
        // 開著面板時最上面那筆是面板的，退一筆就是關掉它
        if (window.history.state?.uiLayer) window.history.back();
        else if (window.location.pathname !== '/tv') {
          // 首頁是最底層，再按返回不動。直接開進來的頁面用取代的，首頁後面才不會還留著它
          goBack({ push: router.replace }, '/tv');
        }
      } else if (key === 'home') router.push('/tv');
      else return false;
      return true;
    };

    // 手機和虛擬遙控器會把同一個事件送三個地方，只處理一次
    let last: Event | null = null;
    let held = 0;
    // 按著時切到別的程式就收不到放開，不清掉的話回來第一下會沒反應
    const letGo = () => {
      window.clearTimeout(held);
      held = 0;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event === last || event.defaultPrevented) return;
      last = event;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = nameOf(event);
      const el = active();
      if (isTyping(el)) {
        // 只有真的 Enter 瀏覽器會自己送出；手機、虛擬遙控器和別種確定鍵這裡代勞
        if (key === 'ok' && !(event.isTrusted && event.key === 'Enter')) {
          el.form?.requestSubmit();
        }
        // 有的遙控器返回鍵送的是 Backspace：格子空的就當返回，按住刪到空的不算
        const erase =
          event.key === 'Backspace' && (el.value !== '' || event.repeat);
        if (event.isComposing || key === 'ok' || erase) return;
        const { selectionStart: start, selectionEnd: end, value } = el;
        if (key === 'left' && (start ?? 0) > 0) return;
        if (key === 'right' && (end ?? 0) < value.length) return;
      }
      if (key === 'Tab') {
        // 開著面板時只在面板裡繞，不要跑到遮罩後面
        const top = scope();
        if (top?.getAttribute('aria-modal') !== 'true') return;
        event.preventDefault();
        const all = focusables(top);
        const at = el ? all.indexOf(el) : -1;
        const next = event.shiftKey
          ? all[(at > 0 ? at : all.length) - 1]
          : all[at + 1] ?? all[0];
        if (next) focusTV(next);
        return;
      }
      if (key === 'ok') {
        event.preventDefault();
        if (event.repeat || held) return;
        held = window.setTimeout(() => {
          held = -1;
          run('menu');
        }, HOLD_MS);
        return;
      }
      if (run(key, event.repeat)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event === last || nameOf(event) !== 'ok' || !held) return;
      last = event;
      event.preventDefault();
      const short = held > 0;
      letGo();
      if (short) run('ok');
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', letGo);
    return () => {
      letGo();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', letGo);
    };
  }, [router]);
};

/** 每一頁離開前停在哪一格 */
const memory = new Map<string, string>();
/** 剛才是按返回回來的，不是重新點進來 */
let cameBack = false;
if (typeof window !== 'undefined') {
  // 只關面板的那種返回，layers.ts 會先攔下來，不會到這裡
  window.addEventListener('popstate', () => {
    cameBack = true;
  });
}
const here = () => window.location.pathname + window.location.search;
const nameTag = (el: HTMLElement) =>
  el.dataset.tvKey ?? el.getAttribute('href') ?? el.textContent ?? '';

/**
 * 進頁先停好焦點：按返回回來的停在原本那張卡，其他的停在 data-tv-first 或內容第一個。
 * 資料是陸續到的，每次畫面更新都再看一次，直到使用者自己按過方向鍵。
 */
export const useTVFocus = (root: RefObject<HTMLElement>, ready: boolean) => {
  const wanted = useRef<string | null>();
  /** 我們自己放的焦點；不是這個就是使用者動過了 */
  const placed = useRef<Element | null>(null);
  /** 內容還沒來時先放的，來了要再移過去 */
  const early = useRef(false);
  /** 焦點最後在整頁的哪個位置；那一格不見時停在最近的，不跳回最上面 */
  const spot = useRef<{ x: number; y: number }>();
  const marked = useRef<Element | null>();
  const place = useRef<() => void>();

  useEffect(() => {
    const page = root.current;
    if (!page) return undefined;
    // 開發模式會把這段跑兩次，晚一點再放掉
    const timer = window.setTimeout(() => {
      cameBack = false;
    }, 1000);
    const remember = (event: FocusEvent) => {
      const el = event.target as HTMLElement;
      if (el === page) {
        // 換頁時 Next 會聚焦整頁的外框（Chrome 讓捲動區也能聚焦），搶回來
        place.current?.();
        return;
      }
      if (inMenu(el) || el.closest('[aria-modal="true"]')) return;
      lastContent = el;
      const { left, top } = el.getBoundingClientRect();
      spot.current = { x: left, y: top + page.scrollTop };
      const tag = nameTag(el);
      const order = focusables(page)
        .filter((other) => nameTag(other) === tag)
        .indexOf(el);
      memory.set(here(), `${order}|${tag}`);
    };
    page.addEventListener('focusin', remember);
    return () => {
      window.clearTimeout(timer);
      page.removeEventListener('focusin', remember);
    };
  }, [root]);

  place.current = () => {
    if (wanted.current === undefined) {
      wanted.current = (cameBack && memory.get(here())) || null;
    }
    // 出現新的 data-tv-first 就是整個畫面換了，照它的，不找附近的。標在按鈕上的比標在整排上的優先
    const page = root.current;
    const mark =
      page?.querySelector('a[data-tv-first],button[data-tv-first]') ??
      page?.querySelector('[data-tv-first]') ??
      null;
    if (mark && mark !== marked.current) spot.current = undefined;
    marked.current = mark;
    const active = document.activeElement;
    const free =
      !active ||
      active === document.body ||
      active === root.current ||
      !active.isConnected;
    if (!free && active !== placed.current) {
      wanted.current = null;
      placed.current = null;
      return;
    }
    // 開著面板時焦點歸面板管
    const top = scope();
    if (!top || top !== root.current) return;
    if (
      !free &&
      placed.current &&
      !wanted.current &&
      !early.current &&
      !inMenu(active)
    ) {
      return;
    }

    const all = focusables(top);
    const [order, ...rest] = wanted.current?.split('|') ?? [];
    const old = wanted.current
      ? all.filter((el) => nameTag(el) === rest.join('|'))[Number(order)]
      : undefined;
    let target = old;
    if (!target && !ready) {
      target = all.find((el) => el.getAttribute('aria-current')) ?? all[0];
    } else if (!target) {
      const last = free && !early.current ? spot.current : undefined;
      const far = (el: HTMLElement) => {
        const { left, top: up } = el.getBoundingClientRect();
        return last
          ? Math.abs(up + top.scrollTop - last.y) * 3 + Math.abs(left - last.x)
          : 0;
      };
      const content = last ? all.filter((el) => !inMenu(el)) : [];
      target = content.length
        ? content.reduce((a, b) => (far(b) < far(a) ? b : a))
        : firstOf(all);
    }
    if (!target) return;
    early.current = !ready;
    if (old) wanted.current = null;
    if (target !== active) {
      // 先記再聚焦：focusin 會改掉 memory
      placed.current = target;
      focusTV(target);
    }
  };
  useEffect(() => place.current?.());
};
