import { nameOf, pickNext } from './keys';

jest.mock('next/navigation', () => ({
  usePathname: jest.fn(),
  useRouter: jest.fn(),
}));

/** x、y、寬、高 */
const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe('按的是哪一顆', () => {
  it.each([
    ['Enter', 13, 'ok'],
    ['Select', 0, 'ok'],
    ['Unidentified', 23, 'ok'],
    ['GoBack', 461, 'back'],
    ['Unidentified', 461, 'back'],
    ['Unidentified', 10009, 'back'],
    ['', 4, 'back'],
    ['ContextMenu', 93, 'menu'],
    ['Unidentified', 82, 'menu'],
    ['', 82, 'menu'],
    ['r', 82, 'r'],
    [']', 93, ']'],
    ['MediaPlayPause', 179, 'playpause'],
    ['Unidentified', 415, 'playpause'],
    ['PageDown', 34, 'PageDown'],
  ])('%p（代號 %d）是 %s', (key, keyCode, name) => {
    expect(nameOf(new KeyboardEvent('keydown', { key, keyCode }))).toBe(name);
  });
});

describe('方向鍵要去哪一格', () => {
  // 兩排卡片，第二排往左捲過，跟第一排沒有對齊
  const a1 = box(0, 0, 100, 150);
  const a2 = box(120, 0, 100, 150);
  const b1 = box(-90, 300, 100, 150);
  const b2 = box(30, 300, 100, 150);
  const b3 = box(150, 300, 100, 150);

  it('同一排往左右走最近的一格，到底就停', () => {
    expect(pickNext(a1, [a2, b2], 'right')).toBe(0);
    expect(pickNext(a2, [a1, b1], 'left')).toBe(0);
    expect(pickNext(a2, [a1], 'right')).toBe(-1);
  });

  it('同一排限定時，不會跳到上下排', () => {
    expect(pickNext(a2, [a1, b3], 'right', true)).toBe(-1);
  });

  it('上下挑對得最齊的，不是最左邊那格', () => {
    expect(pickNext(a2, [a1, b1, b2, b3], 'down')).toBe(3);
    expect(pickNext(b3, [a1, a2, b1, b2], 'up')).toBe(1);
  });

  it('近的一排優先，就算遠的那排對得更齊', () => {
    const near = box(400, 200, 100, 50);
    const far = box(0, 600, 100, 50);
    expect(pickNext(a1, [far, near], 'down')).toBe(1);
  });

  it('焦點卡片放大後跟隔壁重疊一點，還是走得過去', () => {
    const grown = box(-10, -10, 135, 170);
    expect(pickNext(grown, [a2], 'right')).toBe(0);
  });
});
