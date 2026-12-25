export interface LyricLine {
  time: number;
  text: string;
  translation?: string;
}

export type PlayMode = 'loop' | 'single' | 'random';

const STAMP = /\[(\d{2,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

const readLines = (text = '') => {
  const lines = new Map<number, string>();
  for (const line of text.split('\n')) {
    const words = line.replace(STAMP, '').trim();
    if (!words) continue;
    // 重複的副歌會把好幾個時間寫在同一行
    for (const [, minutes, seconds, rest = '0'] of Array.from(
      line.matchAll(STAMP)
    )) {
      lines.set(
        Number(minutes) * 60 + Number(seconds) + Number(`0.${rest}`),
        words
      );
    }
  }
  return lines;
};

/** 歌詞檔轉成一句一句；翻譯照時間配到同一句 */
export const parseLyric = (
  lyric?: string,
  translated?: string
): LyricLine[] => {
  const words = readLines(lyric);
  const meanings = readLines(translated);
  return Array.from(
    new Set([...Array.from(words.keys()), ...Array.from(meanings.keys())])
  )
    .sort((a, b) => a - b)
    .map((time) => ({
      time,
      text: words.get(time) ?? '',
      translation: meanings.get(time),
    }));
};

/** 現在唱到第幾句；還沒開始唱是 -1 */
export const lineAt = (lines: LyricLine[], time: number) => {
  let at = -1;
  while (at + 1 < lines.length && lines[at + 1].time <= time) at += 1;
  return at;
};

/** 45 分鐘、1 小時 30 分鐘 */
export const minutesText = (minutes: number) =>
  [
    minutes >= 60 && `${Math.floor(minutes / 60)} 小時`,
    minutes % 60 > 0 && `${minutes % 60} 分鐘`,
  ]
    .filter(Boolean)
    .join(' ');

/** 接下來是第幾首。index 是 -1 表示這首已經從清單移除 */
export const nextIndex = (
  count: number,
  index: number,
  shuffle: boolean,
  random = Math.random
) => {
  if (shuffle && count > 1) {
    // 不會連續兩次抽到同一首
    const others = index < 0 ? count : count - 1;
    const pick = Math.floor(random() * others);
    return index >= 0 && pick >= index ? pick + 1 : pick;
  }
  return count ? (index + 1) % count : -1;
};
