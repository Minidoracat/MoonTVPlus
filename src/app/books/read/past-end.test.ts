import { watchPastEnd } from './past-end';

describe('捲到底再滑一次', () => {
  let atEnd = false;
  const onPast = jest.fn();
  const box = document.createElement('div');
  let stop: () => void;

  const wheel = (after: number) => {
    jest.advanceTimersByTime(after);
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
  };
  const touch = (type: string, clientY: number) =>
    box.dispatchEvent(
      Object.assign(new Event(type), { touches: [{ clientY }] })
    );

  beforeEach(() => {
    jest.useFakeTimers();
    atEnd = false;
    onPast.mockClear();
    stop = watchPastEnd([box], () => atEnd, onPast);
  });
  afterEach(() => {
    stop();
    jest.useRealTimers();
  });

  it('滾輪一路滑到底不會換章；停一下再滾，等滾完才換，一次只換一章', () => {
    wheel(300);
    atEnd = true;
    wheel(50);
    wheel(50);
    jest.advanceTimersByTime(300);
    expect(onPast).not.toHaveBeenCalled();
    wheel(0);
    wheel(50);
    expect(onPast).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(onPast).toHaveBeenCalledTimes(1);
  });

  it('滾到一半又往回捲就不換', () => {
    atEnd = true;
    wheel(300);
    atEnd = false;
    wheel(50);
    jest.advanceTimersByTime(1000);
    expect(onPast).not.toHaveBeenCalled();
  });

  it('手指要從最底下開始往上推，放開才換', () => {
    touch('touchstart', 500);
    atEnd = true;
    touch('touchmove', 300);
    touch('touchend', 300);
    touch('touchstart', 500);
    touch('touchmove', 470);
    touch('touchend', 470);
    expect(onPast).not.toHaveBeenCalled();
    touch('touchstart', 500);
    touch('touchmove', 300);
    expect(onPast).not.toHaveBeenCalled();
    touch('touchend', 300);
    expect(onPast).toHaveBeenCalledTimes(1);
  });
});
