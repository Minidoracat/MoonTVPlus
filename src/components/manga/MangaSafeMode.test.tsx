import { act, fireEvent, render, screen } from '@testing-library/react';

import {
  MangaAdultViewProvider,
  MangaSafeModeButton,
  MangaSafeModeRetry,
} from '@/components/manga/MangaSafeMode';

let mockPathname = '/manga/shelf';
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));

const root = document.documentElement;
const fetchMock = jest.fn();
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
const page = (
  <MangaAdultViewProvider value='shown'>
    <MangaSafeModeButton />
    <MangaSafeModeRetry />
  </MangaAdultViewProvider>
);

beforeEach(() => {
  delete root.dataset.mgHide;
  mockPathname = '/manga/shelf';
  fetchMock.mockReset();
  Object.assign(global, { fetch: fetchMock });
});

test('打不開時內容繼續藏著，換成可以再試一次的那一塊；再試失敗也不會露出來', async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 500 });
  render(page);
  await press('安全模式');
  expect(root.dataset.mgHide).toBe('failed');

  await press('再試一次');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(root.dataset.mgHide).toBe('failed');
});

test('還在存就換到別頁，之後才失敗，不能把那一頁藏起來', async () => {
  let fail: () => void = () => undefined;
  fetchMock.mockReturnValue(
    new Promise((_resolve, reject) => {
      fail = () => reject(new Error('offline'));
    })
  );
  const { rerender } = render(page);
  await press('安全模式');
  expect(root.dataset.mgHide).toBe('');
  mockPathname = '/manga/history';
  rerender(
    <MangaAdultViewProvider value='shown'>
      <MangaSafeModeButton />
    </MangaAdultViewProvider>
  );
  await act(async () => fail());
  expect(root.dataset.mgHide).toBeUndefined();
});
