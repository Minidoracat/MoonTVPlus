'use client';

import { Loader } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import '@/styles/ui/manga.css';

import { Empty } from '@/components/ui';

/** 等這麼久就說明是來源慢：禁漫內頁約 3 秒、巴卡冷啟動可到 16 秒 */
const SLOW_AFTER_SECONDS = 8;

/**
 * 路由 loading 換成頁面自己的等待畫面時是不同元件實例；同一個標籤在這段時間內被接手，
 * 就沿用原本的起點，免得「已經等了 2 秒」消失又從頭數，看起來像重新開始。
 */
const HANDOFF_MS = 500;
const handoffs = new Map<string, { startedAt: number; endedAt: number }>();

/**
 * 等待畫面：跑動的進度條＋已經等了幾秒。只有骨架在閃時，上游一慢就像當掉；
 * 秒數在跳代表還在等回應，等久了再說明是來源慢，並給一條出路（acts）。
 */
export default function MangaLoadingStatus({
  label,
  handoff = label,
  sourceName = '來源',
  acts,
  children,
}: {
  label: string;
  /** 前後兩個等待畫面標題不同、秒數要接著算時，給同一個代號 */
  handoff?: string;
  sourceName?: string;
  /** 等久了才出現的按鈕 */
  acts?: ReactNode;
  children?: ReactNode;
}) {
  const [seconds, setSeconds] = useState(0);
  const handoffRef = useRef(handoff);

  useEffect(() => {
    const key = handoffRef.current;
    const previous = handoffs.get(key);
    const startedAt =
      previous && Date.now() - previous.endedAt < HANDOFF_MS
        ? previous.startedAt
        : Date.now();
    handoffs.delete(key);
    const tick = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
      handoffs.set(key, { startedAt, endedAt: Date.now() });
    };
  }, []);

  const slow = seconds >= SLOW_AFTER_SECONDS;
  return (
    <div className='ui-mg-wt'>
      <Empty
        icon={Loader}
        title={label}
        acts={
          <>
            <span className='ui-bar' aria-hidden>
              <i className='motion-safe:animate-progress-indeterminate' />
            </span>
            {acts && (
              // 位置先留著，按鈕出現時畫面才不會往上跳
              <span style={{ visibility: slow ? 'visible' : 'hidden' }}>
                {acts}
              </span>
            )}
          </>
        }
      >
        {/* 每秒跳的字不播報，只在變慢時播報一次（下面那行） */}
        <span aria-hidden>
          {seconds < 2 ? (
            `正在等${sourceName}回應。`
          ) : (
            <>
              已經等了 <span className='ui-num'>{seconds}</span> 秒
              {slow ? `，${sourceName}現在比較慢` : ''}。
            </>
          )}
        </span>
        {children}
      </Empty>
      <p role='status' className='ui-vh'>
        {slow ? `${label}，${sourceName}現在比較慢` : label}
      </p>
    </div>
  );
}
