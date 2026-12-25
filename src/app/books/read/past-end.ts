/** 滾輪停這麼久（毫秒）才算滑完一次 */
const WHEEL_PAUSE = 200;

/**
 * 上下捲動時，已經在最底下又往下滑一次，就接下一章。
 * 從中間一路滑下來的慣性不算，要停一下再滑，才來得及看到章尾的按鈕。
 */
export function watchPastEnd(
  targets: EventTarget[],
  atEnd: () => boolean,
  onPast: () => void
) {
  let lastWheel = Date.now();
  let armed = false;
  let timer = 0;
  let startY: number | null = null;
  let pulled = false;
  const handlers = {
    wheel: (event: Event) => {
      const now = Date.now();
      if (now - lastWheel > WHEEL_PAUSE) armed = atEnd();
      lastWheel = now;
      const pushing = timer > 0 || (event as WheelEvent).deltaY > 24;
      window.clearTimeout(timer);
      timer = 0;
      if (!armed || !pushing || !atEnd()) return;
      // 等慣性停了才換，不然剩下的會把新的一章捲走
      timer = window.setTimeout(() => {
        timer = 0;
        onPast();
      }, WHEEL_PAUSE);
    },
    touchstart: (event: Event) => {
      startY = atEnd() ? (event as TouchEvent).touches[0].clientY : null;
      pulled = false;
    },
    touchmove: (event: Event) => {
      if (startY === null) return;
      pulled = startY - (event as TouchEvent).touches[0].clientY >= 60;
    },
    // 手指放開才換，不然剩下的那一段會把新的一章捲走
    touchend: () => {
      if (pulled) onPast();
      pulled = false;
    },
  };
  const entries = Object.entries(handlers);
  targets.forEach((target) =>
    entries.forEach(([name, handler]) =>
      target.addEventListener(name, handler, { passive: true })
    )
  );
  return () => {
    window.clearTimeout(timer);
    targets.forEach((target) =>
      entries.forEach(([name, handler]) =>
        target.removeEventListener(name, handler)
      )
    );
  };
}
