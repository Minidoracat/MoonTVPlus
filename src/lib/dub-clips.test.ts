import { pickClip, pickVariant, verdict } from './dub-clips';

const BASE = 'https://v.example/20260101/index.m3u8';
const playlist = (count: number, seconds: number, head = '') =>
  `#EXTM3U\n${head}\n${Array.from(
    { length: count },
    (_, at) => `#EXTINF:${seconds},\n${at}.ts`
  ).join('\r\n')}\n#EXT-X-ENDLIST`;

it('從片中指定的位置挑大約二十秒，網址補完整', () => {
  expect(pickClip(playlist(100, 6), BASE, 0.5)).toEqual(
    [50, 51, 52, 53].map((at) => `https://v.example/20260101/${at}.ts`)
  );
  // 沒寫長度的不會整片都抓
  expect(pickClip(playlist(500, 0), BASE, 0.35).length).toBe(20);
});

it('解不開的格式不聽', () => {
  const key = '#EXT-X-KEY:METHOD=AES-128,URI="key"';
  expect(pickClip(playlist(9, 6, key), BASE, 0)).toEqual([]);
  expect(pickClip(playlist(9, 6, '#EXT-X-MAP:URI="i.mp4"'), BASE, 0)).toEqual(
    []
  );
  expect(pickClip(playlist(9, 6, '#EXT-X-BYTERANGE:100@0'), BASE, 0)).toEqual(
    []
  );
  expect(
    pickClip(playlist(9, 6, '#EXT-X-KEY:METHOD=NONE'), BASE, 0).length
  ).toBe(4);
});

it('分畫質的清單用流量最小的', () => {
  const text = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=1,BANDWIDTH=8000000',
    '/big/index.m3u8',
    '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=800000',
    'small/index.m3u8',
  ].join('\n');
  expect(pickVariant(text, BASE)).toBe(
    'https://v.example/20260101/small/index.m3u8'
  );
  expect(pickVariant(playlist(3, 6), BASE)).toBeNull();
});

it('有把握的比別種多兩段才算；夾到一段廣告的要再多聽一段', () => {
  const zh = { lang: 'zh', p: 0.95 };
  const en = { lang: 'en', p: 0.95 };
  const vague = { lang: 'ja', p: 0.69 };
  const silent = { lang: null, p: 0 };
  expect(verdict([zh])).toBeNull();
  expect(verdict([zh, vague])).toBeNull();
  expect(verdict([silent, silent])).toBeNull();
  expect(verdict([vague, zh, zh])).toBe('zh');
  expect(verdict([en, zh, en])).toBeNull();
  expect(verdict([en, zh, en, en])).toBe('en');
});
