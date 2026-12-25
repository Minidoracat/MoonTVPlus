import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MouseEvent } from 'react';

import { SaveBar } from './form';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));
jest.mock('./overlay', () => ({ askBox: () => Promise.resolve('other') }));

it('改了沒存就按連結：先問，說要離開才照那個連結原本的動作走，只走一次', async () => {
  const leave = jest.fn((event: MouseEvent) => event.preventDefault());
  render(
    <>
      <SaveBar changes={1} onSave={jest.fn()} onReset={jest.fn()} />
      <a href='/admin' onClick={leave}>
        返回
      </a>
    </>
  );
  fireEvent.click(screen.getByRole('link', { name: '返回' }));
  expect(leave).not.toHaveBeenCalled();
  await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
});
