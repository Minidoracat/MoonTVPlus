import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { setTimeout as sleep } from 'timers/promises';

import {
  finishNavigation,
  goBack,
  navigate,
  replaceUrl,
  scrollBack,
  useLayer,
} from './layers';

// 分段等：畫面要像在瀏覽器裡一樣馬上更新，不能等到最後才一起更新
const wait = async (ms = 90) => {
  for (let passed = 0; passed < ms; passed += 15) await act(() => sleep(15));
};
const set: Record<string, (open: boolean) => void> = {};

function Panel({ name, stuck }: { name: string; stuck?: boolean }) {
  const [open, setOpen] = useState(false);
  set[name] = setOpen;
  useLayer(open, () => {
    if (!stuck) setOpen(false);
  });
  return open ? <p>{name}</p> : null;
}

/** 開始換頁；回傳的函式是「載入好了」：路由器把新的網址寫進紀錄再通知 */
const begin = (url: string, push = true) => {
  let load = () => {
    // 還沒輪到
  };
  navigate(new URL(url, window.location.href), push, (cover) => {
    const from = window.location.pathname;
    load = () => {
      window.history[cover ? 'replaceState' : 'pushState']({}, '', url);
      finishNavigation(window.location.pathname !== from);
    };
  });
  return () => load();
};
const move = async (url: string, push = true) => {
  const load = begin(url, push);
  await wait();
  act(load);
  await wait();
};

const start = async () => {
  await move('/start');
  await move('/movie?type=hot');
  const view = render(
    <>
      <Panel name='篩選' />
      <Panel name='更多' />
      <Panel name='編輯' stuck />
    </>
  );
  return { view, before: window.history.length };
};
const open = async (name: string) => {
  act(() => set[name](true));
  await wait();
};
const back = async () => {
  window.history.back();
  await wait();
};
const at = () => window.location.pathname + window.location.search;

it('按返回只關最上面那層，留在同一頁', async () => {
  const { view, before } = await start();
  const popped = jest.fn();
  window.addEventListener('popstate', popped);
  await open('篩選');
  await open('更多');
  expect(window.history.length).toBe(before + 2);

  await back();
  expect(view.queryByText('更多')).toBeNull();
  expect(view.queryByText('篩選')).not.toBeNull();

  await back();
  expect(view.queryByText('篩選')).toBeNull();
  expect(window.location.pathname).toBe('/movie');
  expect(document.body.style.overflow).toBe('');
  // 路由器不會收到「只是關面板」的返回
  expect(popped).not.toHaveBeenCalled();
  window.removeEventListener('popstate', popped);
});

it('不肯關的面板（改了還沒儲存），再按一次返回也不會離開', async () => {
  const { view } = await start();
  await open('編輯');
  await back();
  await back();
  expect(at()).toBe('/movie?type=hot');
  expect(view.queryByText('編輯')).not.toBeNull();
  expect(window.history.state.uiLayer).toBe(1);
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
  expect(window.history.state.uiLayer).toBe(0);
});

it('面板開著時改網址：再開一層按返回只關一層，全關掉後留在新的網址', async () => {
  const { view } = await start();
  await open('篩選');
  act(() => replaceUrl('/movie?type=new'));
  await open('更多');
  await back();
  expect(view.queryByText('更多')).toBeNull();
  expect(view.queryByText('篩選')).not.toBeNull();

  await back();
  expect(view.queryByText('篩選')).toBeNull();
  expect(at()).toBe('/movie?type=new');
});

it('在篩選面板裡套用條件：返回回到套用之前', async () => {
  const { before } = await start();
  await open('篩選');
  const load = begin('/movie?type=new');
  act(() => set['篩選'](false));
  act(load);
  await wait();
  expect(at()).toBe('/movie?type=new');
  expect(window.history.length).toBe(before + 1);

  await back();
  expect(at()).toBe('/movie?type=hot');
});

it('開過面板再換條件，按一次返回就回到前一個條件', async () => {
  await start();
  await open('篩選');
  act(() => set['篩選'](false));
  await wait();
  await move('/movie?type=new');
  await back();
  expect(at()).toBe('/movie?type=hot');
});

it('疊了兩層時換頁：返回直接回到原本那頁，往前也到得了新的頁', async () => {
  await start();
  await open('篩選');
  await open('更多');
  await move('/detail');
  expect(at()).toBe('/detail');

  await back();
  finishNavigation(true);
  await wait();
  expect(at()).toBe('/movie?type=hot');
  expect(window.history.state.uiLayer).toBe(0);

  window.history.forward();
  await wait();
  expect(at()).toBe('/detail');

  // 前面沒有東西了，第二層那筆不能還在
  window.history.forward();
  await wait();
  expect(at()).toBe('/detail');
});

it('換頁還在載入時按返回：關掉面板、取消換頁，前一頁還在', async () => {
  const { view } = await start();
  await open('篩選');
  begin('/play');
  await wait();
  const popped = jest.fn();
  window.addEventListener('popstate', popped);
  await back();
  window.removeEventListener('popstate', popped);
  // 路由器要收到，才會取消那次換頁
  expect(popped).toHaveBeenCalledTimes(1);
  expect(view.queryByText('篩選')).toBeNull();
  expect(at()).toBe('/movie?type=hot');

  // 馬上再開面板，返回鍵一樣有用
  await open('更多');
  await back();
  expect(view.queryByText('更多')).toBeNull();
  expect(at()).toBe('/movie?type=hot');
});

it('正要換到別頁時，不讓晚到的資料改網址', async () => {
  await start();
  const load = begin('/detail');
  replaceUrl('/movie?type=late');
  expect(at()).toBe('/movie?type=hot');
  act(load);
  await wait();
  expect(at()).toBe('/detail');
});

it('按了別頁又按回這一頁：面板馬上有自己的一筆', async () => {
  const { view } = await start();
  begin('/detail');
  begin('/movie?type=hot#top');
  await open('篩選');
  await back();
  expect(view.queryByText('篩選')).toBeNull();
  expect(at()).toBe('/movie?type=hot');
});

it('面板開著時按頁面上的「返回」，直接回到前一頁', async () => {
  await start();
  await move('/detail');
  await open('篩選');
  const push = jest.fn();
  goBack({ push }, '/');
  await wait();
  finishNavigation(true);
  await wait(400);
  expect(at()).toBe('/movie?type=hot');
  expect(push).not.toHaveBeenCalled();
});

it('每一筆自己記得前面有沒有站內的頁', async () => {
  // 整頁打開的第一筆
  window.history.pushState({ uiLayer: 0, uiInner: false }, '', '/search');
  window.dispatchEvent(
    new PopStateEvent('popstate', { state: window.history.state })
  );
  finishNavigation(true);
  const push = jest.fn();
  goBack({ push }, '/fallback');
  expect(push).toHaveBeenCalledWith('/fallback');

  // 同一頁換條件也算一頁
  await move('/search?q=a');
  await wait(400);
  goBack({ push }, '/fallback');
  await wait();
  expect(at()).toBe('/search');
  expect(push).toHaveBeenCalledTimes(1);

  // 退回第一筆，前面又沒有了
  finishNavigation(false);
  await wait(400);
  goBack({ push }, '/fallback');
  expect(push).toHaveBeenCalledTimes(2);
});

it('退到同一頁的前一個條件時，開著的面板一起關掉', async () => {
  const { view } = await start();
  await move('/movie?type=new');
  await open('篩選');
  goBack({ push: jest.fn() }, '/');
  await wait();
  finishNavigation(false);
  await wait(400);
  expect(at()).toBe('/movie?type=hot');
  expect(view.queryByText('篩選')).toBeNull();
  expect(document.body.style.overflow).toBe('');
});

it('在面板裡取代到別頁：原本那頁不留在紀錄裡，正在關面板也一樣', async () => {
  await start();
  await move('/read');
  await open('篩選');
  await open('更多');
  act(() => set['更多'](false));
  // 正在退「更多」那一筆的時候就要換頁
  await act(() => sleep(1));
  await move('/detail', false);
  expect(at()).toBe('/detail');

  await back();
  expect(at()).toBe('/movie?type=hot');
});

it('退面板那一步一直沒有反應時，過一下還是能換頁', async () => {
  await start();
  await open('篩選');
  await open('更多');
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {
    // 被頁面裡的外站框用掉了
  });
  const load = begin('/detail');
  expect(go).toHaveBeenCalled();
  await wait(2300);
  act(load);
  await wait();
  go.mockRestore();
  expect(at()).toBe('/detail');
});

it('從面板換網址後馬上又改一次，留在最後那個網址', async () => {
  await start();
  await open('篩選');
  begin('/movie?type=new&start=1', false);
  act(() => set['篩選'](false));
  // 第一次寫好網址、還沒通知，第二次就開始了
  window.history.replaceState({}, '', '/movie?type=new&start=1');
  const load = begin('/movie?type=new', false);
  await wait();
  act(load);
  await wait();
  expect(at()).toBe('/movie?type=new');
  expect(window.history.state.uiLayer).toBe(0);
});

it('連按兩下「返回」，退到進站的第一頁就停', async () => {
  const push = jest.fn();
  window.history.pushState({ uiLayer: 0, uiInner: false }, '', '/search');
  window.dispatchEvent(
    new PopStateEvent('popstate', { state: window.history.state })
  );
  await move('/search?q=a');
  await wait(400);
  goBack({ push }, '/fallback');
  await wait(30);
  finishNavigation(false);
  goBack({ push }, '/fallback');
  await wait();
  expect(at()).toBe('/search');
  expect(push).not.toHaveBeenCalled();
});

it('退回上一頁的途中又要去別頁，兩件都會做', async () => {
  await start();
  await move('/detail');
  await wait(400);
  goBack({ push: jest.fn() }, '/');
  const load = begin('/downloads');
  await wait();
  expect(at()).toBe('/movie?type=hot');
  act(load);
  await wait();
  expect(at()).toBe('/downloads');
  await back();
  expect(at()).toBe('/movie?type=hot');
});

it('連按兩下「返回」只退一頁，畫面還沒換好時按的也不算', async () => {
  await start();
  await move('/a');
  await move('/b');
  const router = { push: jest.fn() };
  goBack(router, '/');
  goBack(router, '/');
  await wait();
  goBack(router, '/');
  await wait();
  expect(at()).toBe('/a');
});

it('返回時捲回離開前的位置：內容不夠長就等，使用者自己捲就不搶', async () => {
  let height = 1000;
  let top = 0;
  Object.defineProperty(document.body, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = Math.min(value, height);
    },
  });
  await start();
  document.body.scrollTop = 700;
  await move('/movie?type=new');
  document.body.scrollTop = 50;
  await move('/detail');
  document.body.scrollTop = 0;

  // 往回兩次，每一頁記自己的
  await back();
  act(() => finishNavigation(true));
  await wait();
  expect(top).toBe(50);
  height = 300;
  await back();
  act(() => finishNavigation(false));
  await wait();
  expect(top).toBe(300);
  height = 1000;
  await wait();
  expect(top).toBe(700);

  // 停在這一頁換網址，不會又捲一次
  document.body.scrollTop = 20;
  replaceUrl('/movie?type=hot&day=1');
  act(() => finishNavigation(false));
  await wait();
  expect(top).toBe(20);

  // 還在等內容的時候使用者自己捲了
  document.body.scrollTop = 900;
  await move('/detail');
  height = 300;
  await back();
  act(() => finishNavigation(true));
  await wait();
  window.dispatchEvent(new Event('wheel'));
  height = 1000;
  document.body.scrollTop = 100;
  await wait();
  expect(top).toBe(100);
  Reflect.deleteProperty(document.body, 'scrollTop');
});

it('上面的東西沒到齊先不捲；等的時候按返回就不捲了', async () => {
  let top = 0;
  Object.defineProperty(document.body, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = value;
    },
  });
  await start();
  let ready = false;
  scrollBack(400, () => ready);
  await wait();
  expect(top).toBe(0);
  ready = true;
  await wait();
  expect(top).toBe(400);

  ready = false;
  scrollBack(800, () => ready);
  await back();
  ready = true;
  await wait();
  expect(top).toBe(400);
  Reflect.deleteProperty(document.body, 'scrollTop');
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
