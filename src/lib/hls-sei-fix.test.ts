import { fixShortSei } from './hls-sei-fix';

const run = (bytes: number[]) => {
  const data = Uint8Array.from(bytes);
  fixShortSei(data.buffer);
  return Array.from(data);
};
const text = (value: string) => value.split('').map((c) => c.charCodeAt(0));

describe('fixShortSei', () => {
  it('太短的 5 號標記改成沒人用的編號，其他位元組和長度不變', () => {
    const tag = [...text('tx-video'), 0x80, 0, 0, 1, 0x65, 0x88];
    // 前面四個和三個位元組的開頭都有人用
    expect(
      run([0, 0, 0, 1, 6, 5, 8, ...tag, 0, 0, 1, 6, 5, 8, ...tag])
    ).toEqual([0, 0, 0, 1, 6, 0xfe, 8, ...tag, 0, 0, 1, 6, 0xfe, 8, ...tag]);
  });

  it('合規的標記、別種標記、剛好長得像的內容都不動', () => {
    const uuid = Array.from({ length: 24 }, (_, i) => i + 32);
    const bytes = [
      ...[0, 0, 1, 6, 5, 24, ...uuid, 0x80],
      ...[0, 0, 1, 6, 1, 8, 9, 9, 0x80],
      ...[7, 0, 1, 6, 5, 8, 0, 0, 1, 0x26, 5, 8, 0, 0, 1, 6],
    ];
    expect(run(bytes)).toEqual(bytes);
  });
});
