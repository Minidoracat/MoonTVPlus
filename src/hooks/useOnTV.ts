import { useEffect, useRef, useState } from 'react';

import type { CastNow, CastTV } from '@/lib/tv-cast';
import { askTV, isPlaying } from '@/hooks/useCastTV';

/** 正在播的電視。nowAt：now 是什麼時候的狀態 */
export type PlayingTV = CastTV & { now: CastNow; nowAt: number };

const PLAYING_MS = 5_000;
const IDLE_MS = 15_000;

/** 首頁用：我看得到的電視裡，哪幾台正在播。還沒問到是空的；不在前景就不問 */
export const useOnTV = () => {
  const [tvs, setTvs] = useState<PlayingTV[]>([]);
  const lookNow = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let timer = 0;
    let turn = 0;
    const look = async () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== 'visible') return;
      turn += 1;
      const mine = turn;
      const { tvs: all, code } = await askTV('GET');
      // 又問了一次、或離開這頁了
      if (mine !== turn) return;
      // 沒有開放、登入失效，一直問也不會有
      if (code === 401 || code === 403) {
        setTvs([]);
        return;
      }
      const playing = all?.filter(isPlaying).map((tv) => ({
        ...tv,
        now: tv.now as CastNow,
        nowAt: performance.now() - tv.ago,
      }));
      if (playing) setTvs(playing);
      timer = window.setTimeout(look, playing?.length ? PLAYING_MS : IDLE_MS);
    };
    lookNow.current = look;
    void look();
    document.addEventListener('visibilitychange', look);
    return () => {
      turn += 1;
      // 離開後才回來的遙控不能又開始問
      lookNow.current = async () => undefined;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);

  return { tvs, look: () => lookNow.current() };
};
