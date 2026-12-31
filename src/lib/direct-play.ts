import { base58Encode } from '@/lib/utils';

const NETDISKS: [source: string, link: RegExp][] = [
  [
    'netdisk-123',
    /https:\/\/(?:www\.)?123(?:684|865|912|pan)\.(?:com|cn)\/s\//i,
  ],
  [
    'netdisk-tianyi',
    /https:\/\/(?:cloud\.189\.cn\/(?:web\/share\?code=|t\/)|h5\.cloud\.189\.cn\/share\.html#\/t\/)/i,
  ],
  [
    'netdisk-baidu',
    /(?:https?:\/\/)?\bpan\.baidu\.com\/(?:s\/|wap\/init\?surl=)/i,
  ],
  ['netdisk-quark', /https:\/\/pan\.quark\.cn\/s\//i],
  ['netdisk-uc', /https:\/\/drive\.uc\.cn\/s\//i],
  ['netdisk-mobile', /https:\/\/(?:yun|caiyun)\.139\.com\//i],
  ['netdisk-115', /https:\/\/(?:115|anxia|115cdn)\.com\/s\//i],
];

const BILIBILI_LIVE =
  /^https?:\/\/live\.bilibili\.com\/(?:h5\/|blanc\/)?(\d+)(?:[/?#]|$)/i;

const CODE_WORD =
  /(?:提取[码碼]|访问码|訪問碼|密[码碼])\s*[:：=]?\s*([a-zA-Z0-9]{4,8})/;

/** 句子裡的標點、引號和括號不是網址的一部分 */
const trimEnd = (url: string) =>
  url.replace(url.includes('(') ? /[.,;:!?'"\]]+$/ : /[.,;:!?'"\])]+$/, '');

/** 打到一半的（https://、https://exam）不算；區網的主機可以只有一個字 */
const isWhole = (url: string) => {
  try {
    const { host, pathname } = new URL(url);
    return /[.:]/.test(host) || pathname !== '/';
  } catch {
    return false;
  }
};

export interface DirectPlay {
  href: string;
  /** 網盤連結和直播間要站長開放才能播 */
  kind: 'file' | 'netdisk' | 'live';
}

/** 貼上的內容要去哪裡播；裡面沒有完整的網址就回 null */
export function directPlay(text: string): DirectPlay | null {
  for (const [source, link] of NETDISKS) {
    const found = link.exec(text);
    if (!found) continue;
    const [start] = found;
    // 分享碼只會是半形字，後面常緊接著「（访问码：…）」
    const rest = text
      .slice(found.index + start.length)
      .match(/^[\w-][\x21-\x7e]*/)?.[0];
    if (!rest) return null;
    const url = trimEnd(start + rest);
    const shareUrl = /^http/i.test(url) ? url : `https://${url}`;
    const passcode =
      shareUrl.match(
        /[?&](?:pwd|passcode|accessCode|password)=([^&\s#]+)/i
      )?.[1] ||
      // 一次貼好幾個網盤時，提取碼寫在自己的連結後面
      text.slice(found.index).match(CODE_WORD)?.[1] ||
      text.match(CODE_WORD)?.[1] ||
      '';
    const params = new URLSearchParams({
      source,
      id: base58Encode(JSON.stringify({ shareUrl, passcode })),
      title: '網盤影片',
    });
    return { href: `/play?${params}`, kind: 'netdisk' };
  }
  const url = text
    .match(
      /https?:\/\/(?!\/)[^\s<>"，。、；：！？…「」『』（）【】《》“”‘’]+/gi
    )
    ?.map(trimEnd)
    .find(isWhole);
  if (!url) return null;
  const roomId = BILIBILI_LIVE.exec(url)?.[1];
  return roomId
    ? { href: `/web-live?platform=bilibili&roomId=${roomId}`, kind: 'live' }
    : {
        href: `/play?source=directplay&id=${base58Encode(url)}`,
        kind: 'file',
      };
}
