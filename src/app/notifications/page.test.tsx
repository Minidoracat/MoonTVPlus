import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { setTimeout as sleep } from 'timers/promises';

import { useUnread } from '@/lib/notifications.client';
import type { Notification } from '@/lib/types';

import { UiHost } from '@/components/ui';

import NotificationsPage from './page';

let path = '/notifications';
jest.mock('next/navigation', () => ({ usePathname: () => path }));
jest.mock('@/components/PageLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
jest.mock('@/components/shell/nav', () => ({ useNav: () => ({}) }));
jest.mock('@/hooks/useMine', () => ({ useFavorites: () => null }));

/** 伺服器上真的還有的通知 */
let stored: Notification[] = [];
/** 要伺服器回錯的動作 */
let broken = '';
/** 每次讀清單要等多久，用完就不等 */
let delays: number[] = [];

const server = async (_url: string, init?: RequestInit) => {
  const reply = (status: number, data: unknown) => ({
    ok: status === 200,
    status,
    json: async () => data,
  });
  if (init?.method !== 'POST') {
    const notifications = [...stored];
    const wait = delays.shift();
    if (wait) await sleep(wait);
    return reply(200, {
      notifications,
      unreadCount: notifications.filter(({ read }) => !read).length,
    });
  }
  const { action, notificationId } = JSON.parse(String(init.body));
  if (action === broken) return reply(500, {});
  if (action === 'mark_read') {
    stored = stored.map((item) =>
      notificationId.includes(item.id) ? { ...item, read: true } : item
    );
  }
  if (action === 'delete') {
    stored = stored.filter(({ id }) => !notificationId.includes(id));
  }
  return reply(200, {});
};

const Dot = () => <output>{useUnread()}</output>;
const app = (page: ReactNode) => (
  <>
    {page}
    <Dot />
    <UiHost />
  </>
);
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const ids = () => stored.map(({ id }) => id).join('');
const settle = () => act(() => sleep(80));

let view: ReturnType<typeof render>;
beforeEach(async () => {
  path = '/notifications';
  broken = '';
  delays = [];
  stored = ['甲', '乙', '丙'].map((title, index) => ({
    id: 'abc'[index],
    type: 'system',
    title,
    message: '',
    timestamp: Date.now() - index,
    read: false,
  }));
  global.fetch = jest.fn(server) as unknown as typeof fetch;
  view = render(app(<NotificationsPage />));
  await screen.findByText('甲');
});

describe('刪掉的通知', () => {
  it('提示還在就沒有真的刪，復原後回到原位', async () => {
    press('刪除：乙');
    expect(screen.queryByText('乙')).toBeNull();
    await settle();
    expect(ids()).toBe('abc');

    press('復原');
    await settle();
    expect(ids()).toBe('abc');
    expect(
      screen
        .getAllByRole('button', { name: /^刪除：/ })
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['刪除：甲', '刪除：乙', '刪除：丙']);
  });

  it('關掉提示就送出刪除', async () => {
    press('刪除：甲');
    press('關閉提示');
    await waitFor(() => expect(ids()).toBe('bc'));
  });

  it('連刪兩則：前一則已經不能復原，直接刪；後一則還能復原', async () => {
    press('刪除：甲');
    press('刪除：乙');
    await waitFor(() => expect(ids()).toBe('bc'));
    press('復原');
    await settle();
    expect(ids()).toBe('bc');
    expect(screen.getByText('乙')).toBeInTheDocument();
  });

  it('換到別頁就送出刪除', async () => {
    press('刪除：甲');
    path = '/account';
    view.rerender(app(null));
    await waitFor(() => expect(ids()).toBe('bc'));
  });

  it('瀏覽器離開這頁再回來：已經刪掉的不能再「復原」', async () => {
    press('刪除：甲');
    // 事件當下就要按得到舊的按鈕，才測得到還沒重畫的那一刻
    const undo = screen.getByRole('button', { name: '復原' });
    fireEvent(window, new Event('pagehide'));
    fireEvent.click(undo);
    await waitFor(() => expect(ids()).toBe('bc'));
    await settle();
    expect(screen.queryByText('甲')).toBeNull();
    expect(screen.queryByRole('button', { name: '復原' })).toBeNull();
  });

  it('刪不掉就放回清單並說原因', async () => {
    broken = 'delete';
    press('刪除：甲');
    press('關閉提示');
    expect(await screen.findByRole('alert')).toHaveTextContent('沒有刪掉');
    expect(screen.getByText('甲')).toBeInTheDocument();
  });
});

it('刪掉一則沒看過的，再全部標成已讀：紅點歸零', async () => {
  press('刪除：甲');
  // 標完已讀後那次讀得特別慢，不能蓋掉後面比較新的數字
  delays = [40];
  press(/全部標成已讀/);
  await screen.findByText('都看過了');
  await settle();
  expect(ids()).toBe('bc');
  expect(document.querySelector('output')).toHaveTextContent('0');
});
