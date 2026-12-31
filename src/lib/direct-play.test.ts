/** @jest-environment node */
import { directPlay } from '@/lib/direct-play';
import { base58Decode } from '@/lib/utils';

const parse = (text: string) => {
  const result = directPlay(text);
  if (!result) return null;
  const params = new URL(result.href, 'http://x').searchParams;
  const id = base58Decode(params.get('id') || '');
  return {
    source: params.get('source'),
    data: result.kind === 'netdisk' ? JSON.parse(id) : id,
  };
};

describe('貼網址播放', () => {
  it.each([
    [
      '链接: https://pan.baidu.com/s/1abc 提取码: x9y8',
      'netdisk-baidu',
      'https://pan.baidu.com/s/1abc',
      'x9y8',
    ],
    [
      'https://cloud.189.cn/t/AbCd12（访问码：ab12）',
      'netdisk-tianyi',
      'https://cloud.189.cn/t/AbCd12',
      'ab12',
    ],
    [
      'https://115cdn.com/s/sw3?password=k123&#',
      'netdisk-115',
      'https://115cdn.com/s/sw3?password=k123&#',
      'k123',
    ],
    [
      'https://pan.quark.cn/s/abc 提取碼 q1w2',
      'netdisk-quark',
      'https://pan.quark.cn/s/abc',
      'q1w2',
    ],
    [
      'https://drive.uc.cn/s/abc?pwd=u1',
      'netdisk-uc',
      'https://drive.uc.cn/s/abc?pwd=u1',
      'u1',
    ],
    [
      'https://www.123pan.com/s/a-b',
      'netdisk-123',
      'https://www.123pan.com/s/a-b',
      '',
    ],
    [
      'https://yun.139.com/shareweb/#/w/i/abc',
      'netdisk-mobile',
      'https://yun.139.com/shareweb/#/w/i/abc',
      '',
    ],
    [
      'pan.baidu.com/s/1abc?pwd=x9y8',
      'netdisk-baidu',
      'https://pan.baidu.com/s/1abc?pwd=x9y8',
      'x9y8',
    ],
  ])('網盤：%s', (text, source, shareUrl, passcode) => {
    expect(parse(text)).toEqual({ source, data: { shareUrl, passcode } });
  });

  it('影片檔網址，前後有別的字也找得到', () => {
    expect(parse('看這個 https://a.tw/影片(1).mp4?x=1&y=2 很好看')).toEqual({
      source: 'directplay',
      data: 'https://a.tw/影片(1).mp4?x=1&y=2',
    });
  });

  it.each([
    [
      '前面有別的網址',
      '來源 https://t.me/x 夸克 https://pan.quark.cn/s/abc 提取碼 1234',
      'netdisk-quark',
      'https://pan.quark.cn/s/abc',
      '1234',
    ],
    [
      '前面夾了內網網址',
      'http://127.0.0.1:8080/internal pan.baidu.com/s/1',
      'netdisk-baidu',
      'https://pan.baidu.com/s/1',
      '',
    ],
    [
      '兩個網盤各有提取碼',
      '夸克 https://pan.quark.cn/s/abc 提取码 aaaa\n百度 https://pan.baidu.com/s/1b 提取码 bbbb',
      'netdisk-baidu',
      'https://pan.baidu.com/s/1b',
      'bbbb',
    ],
    [
      '提取碼寫在前面，連結包在括號裡',
      '提取码：x9y8（https://pan.quark.cn/s/a-b）。',
      'netdisk-quark',
      'https://pan.quark.cn/s/a-b',
      'x9y8',
    ],
    [
      '後面黏著半形標點',
      '(https://pan.quark.cn/s/abc), 好看',
      'netdisk-quark',
      'https://pan.quark.cn/s/abc',
      '',
    ],
  ])('網盤：%s', (_name, text, source, shareUrl, passcode) => {
    expect(parse(text)).toEqual({ source, data: { shareUrl, passcode } });
  });

  it.each([
    ['https://a.tw/a.mp4，很好看', 'https://a.tw/a.mp4'],
    ['「https://a.tw/a.mp4?x=1」', 'https://a.tw/a.mp4?x=1'],
    ['(https://a.tw/a.mp4).', 'https://a.tw/a.mp4'],
    ['https://a.tw/v_(1)', 'https://a.tw/v_(1)'],
    ['https:// 打錯了 http://nas/v.mkv', 'http://nas/v.mkv'],
    ['http://192.168.1.5:8080', 'http://192.168.1.5:8080'],
  ])('影片檔：%s', (text, url) => {
    expect(parse(text)).toEqual({ source: 'directplay', data: url });
  });

  it.each([
    'https://live.bilibili.com/1231?live_from=81001',
    '【跨年晚会】 https://live.bilibili.com/1231 快來看',
    'https://live.bilibili.com/h5/1231',
  ])('嗶哩嗶哩直播間去直播頁看：%s', (text) => {
    expect(directPlay(text)).toEqual({
      href: '/web-live?platform=bilibili&roomId=1231',
      kind: 'live',
    });
  });

  it.each([
    'https://live.bilibili.com/',
    'https://live.bilibili.com/1231abc',
    'https://a.tw/live.bilibili.com/1231',
  ])('不是直播間的網址不當成直播間：%s', (text) => {
    expect(directPlay(text)?.kind).toBe('file');
  });

  it.each([
    '夜航燈塔',
    'https://',
    'https:///a.mp4',
    'https://，很好看',
    'https://exam',
    'https://a.tw:99999/a.mp4',
    'https://pan.quark.cn/s/',
    '链接 https://pan.baidu.com/s/（提取码：x9y8）',
  ])('沒有完整的網址就不硬播：%s', (text) => {
    expect(parse(text)).toBeNull();
  });
});
