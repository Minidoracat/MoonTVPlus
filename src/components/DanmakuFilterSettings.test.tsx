import { act, fireEvent, render, screen } from '@testing-library/react';

import { UiHost } from './ui';

jest.mock('next/navigation', () => ({ usePathname: () => '/play' }));

const onClose = jest.fn();
const onConfigUpdate = jest.fn();
/** 接下來幾次寫進帳號會失敗 */
let failures = 0;
let DanmakuFilterSettings: typeof import('./DanmakuFilterSettings').default;

beforeAll(async () => {
  // jsdom 沒有這個，面板用它判斷下面還有沒有內容
  window.ResizeObserver = class {
    observe = () => undefined;
    unobserve = () => undefined;
    disconnect = () => undefined;
  };
  window.fetch = jest.fn(async (_url, options) => {
    const ok = options?.method !== 'POST' || failures-- <= 0;
    return { ok, status: ok ? 200 : 500, json: async () => ({ rules: [] }) };
  }) as unknown as typeof fetch;
  jest.spyOn(console, 'error').mockImplementation();
  // 規則存在帳號裡的站，db.client 載入時就決定存哪裡
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'redis' } });
  DanmakuFilterSettings = (await import('./DanmakuFilterSettings')).default;
});
beforeEach(() => {
  onClose.mockClear();
  onConfigUpdate.mockClear();
});

const page = (isOpen: boolean) => (
  <>
    <UiHost />
    <DanmakuFilterSettings {...{ isOpen, onClose, onConfigUpdate }} />
  </>
);
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name })[0]);
  });

it('存失敗就不套用，面板留著讓人再按一次', async () => {
  render(page(true));
  await screen.findByRole('button', { name: '廣告' });
  await press('廣告');
  failures = 1;
  await press('儲存');
  expect(onConfigUpdate).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();

  await press('儲存');
  expect(onConfigUpdate).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('關掉以後從提示儲存，不會關到後來打開的面板，失敗也能再按一次', async () => {
  const { rerender } = render(page(true));
  await screen.findByRole('button', { name: '廣告' });
  await press('廣告');
  await press('關閉');
  rerender(page(false));
  onClose.mockClear();

  failures = 1;
  await press('儲存');
  expect(onConfigUpdate).not.toHaveBeenCalled();
  await press('儲存');
  expect(onConfigUpdate).toHaveBeenCalledTimes(1);
  // 播放頁只有一個「關掉目前的面板」，再叫一次會關到別的
  expect(onClose).not.toHaveBeenCalled();
});
