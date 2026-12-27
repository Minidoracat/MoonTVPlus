/** 聽配音用的計算：從播放清單挑要抓的片段、幾段聽下來算哪種語言 */

const CLIP_SECONDS = 20;
/** 一段切得很碎時也不抓太多個 */
const MAX_SEGMENTS = 20;
/** 低於這個把握就不算數：實測猜錯的都在 0.7 以下 */
const SURE = 0.8;

export interface Heard {
  lang: string | null;
  p: number;
}

const linesOf = (text: string) => text.split(/\r?\n/).map((one) => one.trim());

/** 清單裡還分畫質時，回傳流量最小的那個；聲音都一樣 */
export const pickVariant = (text: string, base: string): string | null => {
  const lines = linesOf(text);
  let best: { url: string; rate: number } | null = null;
  lines.forEach((line, at) => {
    if (!line.startsWith('#EXT-X-STREAM-INF')) return;
    const uri = lines.slice(at + 1).find((one) => one && !one.startsWith('#'));
    const rate = Number(line.match(/[:,]BANDWIDTH=(\d+)/)?.[1] ?? Infinity);
    if (uri && (!best || rate < best.rate))
      best = { url: new URL(uri, base).href, rate };
  });
  return (best as { url: string } | null)?.url ?? null;
};

/**
 * 從整片的 spot（0～1）處開始，挑大約 20 秒的片段網址。
 * shortcut: 加密、fMP4、分段讀取的來源回空的，也就是不標；抽樣 31 個都沒有這種，遇到了再加
 */
export const pickClip = (
  text: string,
  base: string,
  spot: number
): string[] => {
  if (/#EXT-X-(MAP|BYTERANGE)|#EXT-X-KEY:.*METHOD=(?!NONE)/.test(text))
    return [];
  const segments: { url: string; seconds: number }[] = [];
  let seconds = 0;
  for (const line of linesOf(text)) {
    if (line.startsWith('#EXTINF:')) seconds = parseFloat(line.slice(8)) || 0;
    else if (line && !line.startsWith('#'))
      segments.push({ url: new URL(line, base).href, seconds });
  }
  const start = segments.reduce((sum, one) => sum + one.seconds, 0) * spot;
  const clip: string[] = [];
  let at = 0;
  let got = 0;
  for (const one of segments) {
    if (at >= start && got < CLIP_SECONDS && clip.length < MAX_SEGMENTS) {
      clip.push(one.url);
      got += one.seconds;
    }
    at += one.seconds;
  }
  return clip;
};

/**
 * 有把握的那幾段裡，比其他語言加起來多兩段的才算；還不確定回 null。
 * 英文版會夾到國語廣告，小小兵說的話會被當成日語，只聽一段會標錯。
 */
export const verdict = (heard: Heard[]): string | null => {
  const sure = heard.flatMap(({ lang, p }) => (lang && p >= SURE ? lang : []));
  const lead = (lang: string) =>
    2 * sure.filter((one) => one === lang).length - sure.length;
  return sure.find((lang) => lead(lang) >= 2) ?? null;
};
