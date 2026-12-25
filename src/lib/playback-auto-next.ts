const MIN_AUTO_NEXT_WATCH_SECONDS = 90;
const LONG_VIDEO_SECONDS = 300;
const NEAR_END_SECONDS = 30;

/** 這麼短就播完，多半只是廣告。短劇一集本來就短，呼叫的地方要先排除 */
export const isTooShort = (seconds: number) =>
  seconds < MIN_AUTO_NEXT_WATCH_SECONDS;

export function shouldBlockSuspiciousAutoNext(
  currentTime: number,
  duration: number
): boolean {
  const watched = Number.isFinite(currentTime) ? currentTime : 0;
  const total = Number.isFinite(duration) ? duration : 0;

  // ponytail: simple heuristic; switch to per-source manifest checks if short clips need auto-next.
  return (
    isTooShort(watched) ||
    (total >= LONG_VIDEO_SECONDS && watched < total - NEAR_END_SECONDS)
  );
}
