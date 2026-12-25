import { act, render, screen } from '@testing-library/react';
import type Artplayer from 'artplayer';

import PlayerBar from './PlayerBar';

const setup = () => {
  const $player = document.createElement('div');
  $player.innerHTML =
    '<div class="art-control-bar"></div><div class="art-layer-over"></div>';
  document.body.append($player);
  const listeners: Record<string, Set<() => void>> = {};
  const art = {
    template: { $player },
    fullscreenWeb: true,
    isLock: false,
    currentTime: 0,
    volume: 1,
    on: (name: string, run: () => void) =>
      (listeners[name] ??= new Set()).add(run),
    off: (name: string, run: () => void) => listeners[name]?.delete(run),
    emit: (name: string) => listeners[name]?.forEach((run) => run()),
  };
  const nothing = () => undefined;
  render(
    <PlayerBar
      art={art as unknown as Artplayer}
      title='片子'
      danmaku={{ shown: true, onShown: nothing }}
      seekSeconds={10}
      jumpSeconds={90}
      onSeek={nothing}
      onJump={nothing}
      onSettings={nothing}
      onFullscreen={nothing}
      resume={null}
    />
  );
  return { art, $player };
};

it('鎖定後用返回鍵、Esc 離開全螢幕，會自己解鎖', () => {
  const { art, $player } = setup();
  act(() => screen.getByRole('button', { name: '鎖定' }).click());
  expect(art.isLock).toBe(true);
  expect($player).toHaveClass('art-lock');

  // 這兩種離開不會經過「縮小」按鈕，只有播放器的事件
  act(() => {
    art.fullscreenWeb = false;
    art.emit('fullscreenWeb');
  });
  expect(art.isLock).toBe(false);
  expect($player).not.toHaveClass('art-lock');
});
