import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import { useTVKeyboard } from '@/components/tv/keys';

import TVLivePanel from './TVLivePanel';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));
jest.mock('@/lib/db.client', () => ({
  getAllFavorites: () => Promise.resolve({}),
  getAllPlayRecords: () => Promise.resolve({}),
}));
jest.mock('@/hooks/useTVFavorite', () => ({
  useTVFavorite: () => ({ favorited: false, toggleFavorite: jest.fn() }),
}));

const channel = {
  id: 'c1',
  tvgId: 'c1',
  name: '港都新聞',
  group: '新聞',
  url: '',
  number: 1,
};

function Page() {
  const [open, setOpen] = useState(false);
  useTVKeyboard();
  return (
    <>
      <button onClick={() => setOpen(true)}>打開頻道表</button>
      {open && (
        <TVLivePanel
          sources={[]}
          source={{ key: 'a', name: '示範來源' }}
          channels={[channel]}
          now={channel}
          level={50}
          muted={false}
          onVolume={jest.fn()}
          onMute={jest.fn()}
          onPick={jest.fn()}
          onSource={jest.fn()}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const press = (key: string, more = {}) =>
  act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key,
      ...more,
    });
  });

it('Tab 只在頻道表裡繞，返回先收一欄再收起，焦點回到打開它的那一顆', async () => {
  // jsdom 不排版，每一格都當作看得到
  Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
  Element.prototype.scrollIntoView = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({ ok: false });
  render(<Page />);
  const opener = screen.getByRole('button', { name: '打開頻道表' });
  opener.focus();
  await act(async () => opener.click());
  const panel = screen.getByRole('dialog', { name: '頻道表' });
  expect(panel).toContainElement(document.activeElement as HTMLElement);

  await press('ArrowRight');
  expect(screen.getByRole('button', { name: '收藏' })).toHaveFocus();

  // 頭尾相接，不會跑到後面那一頁
  const stops = panel.querySelectorAll<HTMLElement>(
    'button:not([tabindex="-1"])'
  );
  act(() => stops[0].focus());
  await press('Tab', { shiftKey: true });
  expect(stops[stops.length - 1]).toHaveFocus();
  await press('Tab');
  expect(stops[0]).toHaveFocus();

  await press('Escape');
  expect(panel).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '收藏' })).toBeNull();
  await press('Escape');
  expect(panel).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});
