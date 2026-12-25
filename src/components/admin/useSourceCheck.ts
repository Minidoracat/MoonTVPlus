'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { SourceCheck, SourceState } from '@/lib/source-check';

import { postAdmin } from './source-kit';

const STATES: Record<string, SourceState> = {
  valid: 'ok',
  no_results: 'empty',
  invalid: 'bad',
};

/** 影片來源的檢查：讀上次的結果、跑一次新的，跑完存到伺服器 */
export function useSourceCheck(sources: { key: string; api: string }[]) {
  const [check, setCheck] = useState<SourceCheck | null>(null);
  const [failed, setFailed] = useState(false);
  /** 正在跑的這一次，已經有結果的來源 */
  const [run, setRun] = useState<Record<string, SourceState> | null>(null);
  /** 剛跑完或中途斷掉的那一次用的片名 */
  const [last, setLast] = useState<{ title: string; broken: boolean } | null>(
    null
  );
  const stop = useRef<() => void>();
  useEffect(() => () => stop.current?.(), []);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/source-check');
      if (!response.ok) throw new Error(String(response.status));
      setCheck(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  // 網址改過的來源，伺服器會把舊結果拿掉，所以名單變了要重讀
  const list = sources.map(({ key, api }) => `${key} ${api}`).join('\n');
  useEffect(() => {
    load();
  }, [list, load]);

  const start = (title: string) => {
    const results: Record<string, SourceState> = {};
    const stream = new EventSource(
      `/api/admin/source/validate?q=${encodeURIComponent(title)}`
    );
    // 上百個來源的結果會擠在一起回來，每 0.3 秒才更新一次畫面
    const paint = window.setInterval(() => setRun({ ...results }), 300);
    const end = () => {
      stream.close();
      window.clearInterval(paint);
      window.clearTimeout(limit);
      stop.current = undefined;
      setRun(null);
    };
    const giveUp = () => {
      end();
      setLast({ title, broken: true });
    };
    const limit = window.setTimeout(giveUp, 60000);
    stop.current = end;
    setLast(null);
    setRun({});

    stream.onerror = giveUp;
    stream.onmessage = async (event) => {
      const message = JSON.parse(event.data);
      if (STATES[message.status]) {
        results[message.source] = STATES[message.status];
      }
      if (message.type !== 'complete') return;
      end();
      setLast({ title, broken: false });
      setCheck({ checkedAt: Date.now(), bad: [], results });
      const saved = await postAdmin(
        '/api/admin/source-check',
        { results },
        '檢查結果沒有存下來，離開這一頁就看不到了'
      );
      if (saved) setCheck(saved);
    };
  };

  return { check, failed, run, last, load, start };
}
