import { useEffect, useState } from 'react';

const VOLUME_KEY = 'tv_player_volume';
const MUTED_KEY = 'tv_player_muted';

const load = () => {
  if (typeof window === 'undefined') return { volume: 1, muted: false };
  const saved = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '');
  const volume = Number.isFinite(saved) ? Math.max(0, Math.min(1, saved)) : 1;
  const muted = localStorage.getItem(MUTED_KEY);
  return { volume, muted: muted === null ? volume <= 0 : muted === 'true' };
};

/** 音量與靜音，看片和直播共用並記在這台 */
export function useTVVolume() {
  const [state, setState] = useState(load);
  /** 調過幾次；0 就是不用顯示音量 */
  const [shown, setShown] = useState(0);

  useEffect(() => {
    localStorage.setItem(VOLUME_KEY, String(state.volume));
    localStorage.setItem(MUTED_KEY, String(state.muted));
  }, [state]);

  useEffect(() => {
    if (!shown) return undefined;
    const timer = window.setTimeout(() => setShown(0), 1500);
    return () => window.clearTimeout(timer);
  }, [shown]);

  return {
    ...state,
    /** 0 到 100，靜音就是 0 */
    level: state.muted ? 0 : Math.round(state.volume * 100),
    showing: shown > 0,
    /** 大一格或小一格，一格是 5 */
    step: (way: 1 | -1) => {
      setState(({ volume }) => {
        const next = Math.round(volume * 100) + way * 5;
        const level = Math.max(0, Math.min(100, next));
        return { volume: level / 100, muted: level === 0 };
      });
      setShown((count) => count + 1);
    },
    toggleMute: () =>
      setState(({ volume, muted }) => ({
        // 音量是 0 的時候按「開聲音」也要有聲音
        volume: muted && !volume ? 0.5 : volume,
        muted: !muted,
      })),
  };
}
