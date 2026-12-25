'use client';

import { X } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import '@/styles/ui/music.css';

import { useMusicTimeAs } from '@/lib/music/now-playing';
import type { Song } from '@/lib/music/types';

import { Lyrics } from './music/player/controls';
import { type LyricLine, lineAt } from './music/player/logic';
import { Btn, toast } from './ui';

const WIDTH = 380;
const HEIGHT = 320;
const SMALL_HEIGHT = 130;

/** 只有電腦的 Chrome、Edge 有；型別檔還沒收進去 */
interface DocumentPictureInPicture {
  requestWindow: (size: { width: number; height: number }) => Promise<Window>;
}
const getApi = () =>
  (
    window as Window & { documentPictureInPicture?: DocumentPictureInPicture }
  ).documentPictureInPicture;

/** 小視窗是另一份網頁：把樣式、配色、字級搬過去，之後換深淺色也跟著換 */
const dress = (win: Window) => {
  const { head, documentElement: root } = win.document;
  // 抄內容，不抄 <link>：不用再下載一次，也不會先閃一下沒樣式的字
  Array.from(document.styleSheets).forEach((sheet) => {
    const style = win.document.createElement('style');
    try {
      style.textContent = Array.from(
        sheet.cssRules,
        (rule) => rule.cssText
      ).join('\n');
    } catch {
      // 別的網站、擴充功能放的樣式，瀏覽器不給讀，也用不到
      return;
    }
    head.append(style);
  });
  const copy = () => {
    root.getAttributeNames().forEach((name) => root.removeAttribute(name));
    Array.from(document.documentElement.attributes).forEach(({ name, value }) =>
      root.setAttribute(name, value)
    );
  };
  copy();
  const watch = new MutationObserver(copy);
  watch.observe(document.documentElement, { attributes: true });
  win.addEventListener('pagehide', () => watch.disconnect());
};

/** 浮動歌詞的視窗。open 只能在按按鈕的當下呼叫，瀏覽器才肯開 */
export function useLyricsWindow() {
  const [win, setWin] = useState<Window | null>(null);
  const api = getApi();

  const open = async () => {
    if (!api) return;
    try {
      const next = await api.requestWindow({ width: WIDTH, height: HEIGHT });
      dress(next);
      // 再按一次會換一個新視窗，舊的關掉時不能把新的也收掉
      next.addEventListener('pagehide', () =>
        setWin((now) => (now === next ? null : now))
      );
      setWin(next);
    } catch (error) {
      console.warn('浮動歌詞打不開', error);
      toast('浮動歌詞打不開，再按一次試試', { bad: true });
    }
  };

  return { win, open: api && (() => void open()) };
}

const readLook = () => {
  try {
    return {
      small: localStorage.getItem('lyricsPiPMinimized') === 'true',
      opacity: Number(localStorage.getItem('lyricsPiPOpacity')) || 0.9,
    };
  } catch {
    return { small: false, opacity: 0.9 };
  }
};
const saveLook = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 存不進去就只在這次生效
  }
};

/** 浮在其他程式上面的歌詞 */
export function LyricsPiPWindow({
  win,
  song,
  lines,
  onSeek,
}: {
  win: Window;
  song: Song;
  lines: LyricLine[] | null;
  onSeek: (time: number) => void;
}) {
  const [small, setSmall] = useState(() => readLook().small);
  const [opacity, setOpacity] = useState(() => readLook().opacity);
  const at = useMusicTimeAs((time) => lineAt(lines ?? [], time));
  const line = lines?.[Math.max(0, at)];

  // 清空播放清單、播放器收掉時一起關
  useEffect(() => () => win.close(), [win]);

  const resize = () => {
    saveLook('lyricsPiPMinimized', String(!small));
    setSmall(!small);
    win.resizeTo(win.outerWidth, small ? HEIGHT : SMALL_HEIGHT);
  };

  let body = (
    <p className='ui-dim' role='status'>
      正在讀取歌詞…
    </p>
  );
  if (lines && !line) {
    body = <p className='ui-dim'>讀不到歌詞，也可能是純音樂。</p>;
  } else if (lines && line) {
    body = small ? (
      <p className='ui-mu-one'>{line.text || line.translation}</p>
    ) : (
      <Lyrics lines={lines} onSeek={onSeek} />
    );
  }

  return createPortal(
    <div
      className='ui ui-mu-pip'
      style={{ '--o': `${opacity * 100}%` } as CSSProperties}
    >
      <div className='ui-mu-ph'>
        <b>{song.name}</b>
        <Btn kind='q' sm onClick={resize}>
          {small ? '放大' : '縮小'}
        </Btn>
        <Btn kind='q' sm icon={X} onClick={() => win.close()}>
          關閉
        </Btn>
      </div>
      {body}
      {!small && (
        <label className='ui-rg ui-mu-vol'>
          <span>透明度</span>
          <input
            type='range'
            aria-valuetext={`${Math.round(opacity * 100)}%`}
            min={0.3}
            max={1}
            step={0.05}
            value={opacity}
            style={
              { '--p': `${((opacity - 0.3) / 0.7) * 100}%` } as CSSProperties
            }
            onChange={(event) => {
              const next = Number(event.target.value);
              setOpacity(next);
              saveLook('lyricsPiPOpacity', String(next));
            }}
          />
        </label>
      )}
    </div>,
    win.document.body
  );
}
