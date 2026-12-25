'use client';

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { fireTVRemoteKey } from '@/lib/tv-remote-core';
import type { TVRemoteKey } from '@/lib/tv-remote-types';

import { useTVKeyboard, useTVKeys } from './keys';

const WAYS = [
  { key: 'up', label: '上', icon: ChevronUp },
  { key: 'left', label: '左', icon: ChevronLeft },
  { key: 'right', label: '右', icon: ChevronRight },
  { key: 'down', label: '下', icon: ChevronDown },
] as const;

/** 電視版的按鍵，以及電腦上按 F1 出現的虛擬遙控器。整個電視版只掛一個 */
export default function TVVirtualRemote() {
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  /** 正在送我們自己的按鍵 */
  const sending = useRef(false);

  useTVKeyboard();
  // 真的按返回鍵就收起來；用滑鼠點「返回」是要頁面返回
  useTVKeys((key) => {
    if (key !== 'back' || sending.current) return false;
    setOpen(false);
    return true;
  }, open);

  useEffect(() => {
    const toggle = (event: KeyboardEvent) => {
      if (event.key !== 'F1') return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    window.addEventListener('keydown', toggle);
    return () => {
      window.removeEventListener('keydown', toggle);
      window.clearTimeout(timer.current);
    };
  }, []);

  if (!open) return null;

  const send = (key: TVRemoteKey, repeat = false) => {
    sending.current = true;
    fireTVRemoteKey(key, repeat);
    sending.current = false;
  };
  const release = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
  };
  /** 方向鍵按住會一直走；確定按住就是長按 */
  const press = (key: TVRemoteKey) => {
    release();
    if (key === 'ok') {
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        send('menu');
      }, 600);
      return;
    }
    send(key);
    const again = (wait: number) => {
      timer.current = window.setTimeout(() => {
        send(key, true);
        again(130);
      }, wait);
    };
    again(360);
  };
  const button = (key: TVRemoteKey, label: string, body: ReactNode) => (
    <button
      key={key}
      type='button'
      tabIndex={-1}
      aria-label={label}
      className={`ui-tv-p-${key}`}
      onPointerDown={(event) => {
        if (event.button === 0) press(key);
      }}
      onPointerUp={() => {
        if (key === 'ok' && timer.current) send('ok');
        release();
      }}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      {body}
    </button>
  );

  return (
    // 按下去不能搶走頁面上的焦點
    <aside
      className='ui ui-tv-vr'
      aria-label='虛擬遙控器'
      onMouseDown={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <p>
        虛擬遙控器
        <button
          type='button'
          tabIndex={-1}
          className='ui-tv-key'
          onClick={() => setOpen(false)}
        >
          按<kbd>返回</kbd>關閉
        </button>
      </p>
      <div className='ui-tv-pad'>
        {WAYS.map(({ key, label, icon: Icon }) =>
          button(
            key,
            label,
            <>
              <Icon className='ui-ic' aria-hidden />
              <span>{label}</span>
            </>
          )
        )}
        {button('ok', '確定', '確定')}
      </div>
      <div>
        {(
          [
            ['back', '返回'],
            ['home', '首頁'],
            ['menu', '選單'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type='button'
            tabIndex={-1}
            className='ui-tv-btn ui-sm'
            onClick={() => send(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </aside>
  );
}
