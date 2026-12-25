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
  ['netdisk-baidu', /pan\.baidu\.com\/(?:s\/|wap\/init\?surl=)/i],
  ['netdisk-quark', /https:\/\/pan\.quark\.cn\/s\//i],
  ['netdisk-uc', /https:\/\/drive\.uc\.cn\/s\//i],
  ['netdisk-mobile', /https:\/\/(?:yun|caiyun)\.139\.com\//i],
  ['netdisk-115', /https:\/\/(?:115|anxia|115cdn)\.com\/s\//i],
];

export interface DirectPlay {
  href: string;
  /** 網盤連結要站長開放才能播 */
  netdisk: boolean;
}

/** 貼上的內容要去哪裡播；裡面沒有網址就回 null */
export function directPlay(text: string): DirectPlay | null {
  const source = NETDISKS.find(([, link]) => link.test(text))?.[0];
  if (source) {
    // 網盤連結只會是半形字，後面常緊接著「（访问码：…）」
    const shareUrl =
      text.match(/https?:\/\/[\x21-\x7e]+/i)?.[0] ??
      `https://${text.match(/pan\.baidu\.com[\x21-\x7e]+/i)?.[0]}`;
    const passcode =
      text.match(/[?&](?:pwd|passcode|accessCode|password)=([^&\s#]+)/i)?.[1] ||
      text.match(
        /(?:提取[码碼]|访问码|訪問碼|密[码碼])\s*[:：=]?\s*([a-zA-Z0-9]{4,8})/
      )?.[1] ||
      '';
    const params = new URLSearchParams({
      source,
      id: base58Encode(JSON.stringify({ shareUrl, passcode })),
      title: '網盤影片',
    });
    return { href: `/play?${params}`, netdisk: true };
  }
  const url = text.match(/https?:\/\/\S+/i)?.[0];
  return url
    ? {
        href: `/play?source=directplay&id=${base58Encode(url)}`,
        netdisk: false,
      }
    : null;
}
