import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { setTimeout as sleep } from 'timers/promises';

import {
  afterLayers,
  finishNavigation,
  goBack,
  startNavigation,
  startPush,
  useLayer,
} from './layers';

const wait = () => act(() => sleep(60));
const set: Record<string, (open: boolean) => void> = {};

function Panel({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  set[name] = setOpen;
  useLayer(open, () => setOpen(false));
  return open ? <p>{name}</p> : null;
}

const start = async () => {
  window.history.pushState({}, '', '/movie?type=hot');
  const view = render(
    <>
      <Panel name='篩選' />
      <Panel name='更多' />
    </>
  );
  finishNavigation(true);
  await wait();
  return { view, before: window.history.length };
};
const open = async (name: string) => {
  act(() => set[name](true));
  await wait();
};

it('按返回只關最上面那層，留在同一頁', async () => {
  const { view, before } = await start();
  const popped = jest.fn();
  window.addEventListener('popstate', popped);
  await open('篩選');
  await open('更多');
  expect(window.history.length).toBe(before + 2);

  window.history.back();
  await wait();
  expect(view.queryByText('更多')).toBeNull();
  expect(view.queryByText('篩選')).not.toBeNull();

  window.history.back();
  await wait();
  expect(view.queryByText('篩選')).toBeNull();
  expect(window.location.pathname).toBe('/movie');
  expect(document.body.style.overflow).toBe('');
  // 路由器不會收到「只是關面板」的返回
  expect(popped).not.toHaveBeenCalled();
  window.removeEventListener('popstate', popped);
});

it('按關閉會把多放的那筆退掉；關一層同時開一層共用同一筆', async () => {
  const { before } = await start();
  await open('篩選');
  act(() => {
    set['篩選'](false);
    set['更多'](true);
  });
  await wait();
  expect(window.history.length).toBe(before + 1);
  expect(window.history.state.uiLayer).toBe(1);

  act(() => set['更多'](false));
  await wait();
  expect(window.history.state.uiLayer).toBeUndefined();
});

it('面板開著時網址變了，關掉面板後留在新的網址', async () => {
  await start();
  await open('篩選');
  window.history.replaceState({}, '', '/movie?type=new');
  finishNavigation(false);
  await wait();
  act(() => set['篩選'](false));
  await wait();
  expect(window.location.search).toBe('?type=new');
});

it('網址在別處默默換過，開關面板不會洗回舊的', async () => {
  await start();
  // 播放頁換來源後自己改網址，沒有通知
  window.history.replaceState(window.history.state, '', '/movie?type=quiet');
  await open('篩選');
  act(() => set['篩選'](false));
  await wait();
  expect(window.location.search).toBe('?type=quiet');
  await open('篩選');
  window.history.back();
  await wait();
  expect(window.location.search).toBe('?type=quiet');
});

it('在篩選面板裡套用條件：返回回到套用之前', async () => {
  const { before } = await start();
  await open('篩選');
  expect(startPush('/movie?type=new')).toBe(true);
  act(() => set['篩選'](false));
  window.history.replaceState({}, '', '/movie?type=new');
  finishNavigation(false);
  await wait();
  expect(window.location.search).toBe('?type=new');
  expect(window.history.length).toBe(before + 1);

  window.history.back();
  await wait();
  expect(window.location.search).toBe('?type=hot');
});

it('開過面板再換條件，按一次返回就回到前一個條件', async () => {
  await start();
  await open('篩選');
  act(() => set['篩選'](false));
  await wait();
  window.history.pushState({}, '', '/movie?type=new');
  finishNavigation(false);
  await wait();

  window.history.back();
  await wait();
  expect(window.location.search).toBe('?type=hot');
});

it('在面板裡換頁：用取代的，返回直接回到原本那頁', async () => {
  await start();
  await open('篩選');
  expect(startPush('/detail')).toBe(true);
  act(() => set['篩選'](false));
  await wait();
  window.history.replaceState({}, '', '/detail');
  finishNavigation(true);
  await wait();
  expect(window.location.pathname).toBe('/detail');

  window.history.back();
  await wait();
  expect(window.location.pathname).toBe('/movie');
  expect(window.history.state.uiLayer).toBeUndefined();
});

it('面板開著時按頁面上的「返回」，直接回到前一頁', async () => {
  await start();
  window.history.pushState({}, '', '/detail');
  finishNavigation(true);
  await wait();
  await open('篩選');
  const router = { back: () => window.history.back(), push: jest.fn() };
  goBack(router, '/');
  await wait();
  expect(window.location.pathname).toBe('/movie');
  await act(() => sleep(700));
  expect(router.push).not.toHaveBeenCalled();
});

it('退到同一頁的前一個條件時，開著的面板一起關掉', async () => {
  const { view } = await start();
  window.history.pushState({}, '', '/movie?type=new');
  finishNavigation(false);
  await wait();
  await open('篩選');
  goBack({ back: jest.fn(), push: jest.fn() }, '/');
  await wait();
  finishNavigation(false);
  await wait();
  expect(window.location.search).toBe('?type=hot');
  expect(view.queryByText('篩選')).toBeNull();
  expect(document.body.style.overflow).toBe('');
});

it('在面板裡取代到別頁：原本那頁不留在紀錄裡', async () => {
  await start();
  window.history.pushState({}, '', '/read');
  finishNavigation(true);
  await open('更多');
  act(() => set['更多'](false));
  afterLayers(() => {
    startNavigation('/detail');
    window.history.replaceState({}, '', '/detail');
    finishNavigation(true);
  }, true);
  await wait();
  expect(window.location.pathname).toBe('/detail');

  window.history.back();
  await wait();
  expect(window.location.pathname).toBe('/movie');
});

it('從面板換網址後馬上又改一次，留在最後那個網址', async () => {
  await start();
  await open('篩選');
  startNavigation('/movie?type=new&start=1');
  act(() => set['篩選'](false));
  window.history.replaceState({}, '', '/movie?type=new&start=1');
  // 第二次已經開始，第一次做完的通知才到
  startNavigation('/movie?type=new');
  finishNavigation(false);
  await wait();
  window.history.replaceState({}, '', '/movie?type=new');
  finishNavigation(false);
  await wait();
  expect(window.location.search).toBe('?type=new');
  expect(window.history.state.uiLayer).toBeFalsy();
});

it('連按兩下「返回」只退一頁', async () => {
  await start();
  window.history.pushState({}, '', '/a');
  finishNavigation(true);
  window.history.pushState({}, '', '/b');
  finishNavigation(true);
  await wait();
  const router = { back: () => window.history.back(), push: jest.fn() };
  goBack(router, '/');
  goBack(router, '/');
  await wait();
  expect(window.location.pathname).toBe('/a');
});

it('Esc 關最上面那層', async () => {
  const { view } = await start();
  await open('篩選');
  await open('更多');
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  await wait();
  expect(view.queryByText('更多')).toBeNull();
  expect(view.queryByText('篩選')).not.toBeNull();
});
