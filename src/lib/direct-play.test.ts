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
    data: result.netdisk ? JSON.parse(id) : id,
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

  it('只有片名時不硬播', () => {
    expect(parse('夜航燈塔')).toBeNull();
  });
});
