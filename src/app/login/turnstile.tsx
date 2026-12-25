'use client';

import { useEffect, useRef, useState } from 'react';

interface TurnstileApi {
  render: (box: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widget: string) => void;
}
const turnstile = () =>
  (window as unknown as { turnstile?: TurnstileApi }).turnstile;

/** Cloudflare 真人驗證。通過給代碼，過期給空字串；要重驗就換一個 key */
export function Turnstile({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  report.current = onToken;
  const [state, setState] = useState<'wait' | 'ready' | 'fail'>('wait');

  useEffect(() => {
    let widget = '';
    let script: HTMLScriptElement | undefined;
    const draw = () => {
      if (!box.current) return;
      widget =
        turnstile()?.render(box.current, {
          sitekey: siteKey,
          theme: document.documentElement.classList.contains('dark')
            ? 'dark'
            : 'light',
          // 滿版的最小寬度是 300px，更窄的手機放不下
          size: box.current.clientWidth < 300 ? 'compact' : 'flexible',
          callback: (token: string) => report.current(token),
          'expired-callback': () => report.current(''),
        }) ?? '';
      setState(widget ? 'ready' : 'fail');
    };
    if (turnstile()) {
      draw();
    } else {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
      script.async = true;
      script.onload = draw;
      script.onerror = () => setState('fail');
      document.body.appendChild(script);
    }
    return () => {
      script?.remove();
      if (widget) turnstile()?.remove(widget);
    };
  }, [siteKey]);

  return (
    <div>
      <div ref={box} />
      {state !== 'ready' && (
        <p className='ui-yb-ts' role='status'>
          {state === 'wait'
            ? '正在準備真人驗證…'
            : '真人驗證沒有出來。檢查一下網路，再重新整理。'}
        </p>
      )}
    </div>
  );
}
