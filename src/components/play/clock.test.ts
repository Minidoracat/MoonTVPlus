import { clock } from './clock';

describe('clock', () => {
  it.each([
    [0, '0:00'],
    [59.9, '0:59'],
    [756, '12:36'],
    [3729, '1:02:09'],
    [NaN, '0:00'],
    [Infinity, '0:00'],
    [-3, '0:00'],
  ])('%s 秒 → %s', (seconds, text) => {
    expect(clock(seconds)).toBe(text);
  });
});
