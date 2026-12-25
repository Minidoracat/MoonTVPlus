import type { Notification } from '@/lib/types';
import type { SavedRecord } from '@/hooks/useMine';

import { addedEpisodes, groupRecords } from './mine-data';

const record = (key: string, save_time: number, new_episodes?: number) =>
  ({ key, save_time, new_episodes } as SavedRecord);

const update = (
  id: string,
  old_episodes: number,
  new_episodes: number,
  read = false
) =>
  ({
    type: 'favorite_update',
    read,
    metadata: { source: 'a', id, old_episodes, new_episodes },
  } as unknown as Notification);

describe('接著看分段', () => {
  const now = new Date(2026, 0, 2, 9).getTime();
  const midnight = new Date(2026, 0, 2).getTime();

  it('有新集數的優先，其餘以今天零點分開，空的那段不出現', () => {
    const groups = groupRecords(
      [
        record('a', midnight),
        record('b', midnight - 1),
        record('c', midnight - 1, 2),
      ],
      now
    );
    expect(
      groups.map(([title, items]) => [title, items.map((item) => item.key)])
    ).toEqual([
      ['有新集數', ['c']],
      ['今天看的', ['a']],
      ['更早以前', ['b']],
    ]);
    expect(groupRecords([record('a', now)], now)).toHaveLength(1);
  });
});

describe('收藏多了幾集', () => {
  it('同一部的多次更新加在一起，看過的通知不算', () => {
    expect(
      addedEpisodes([
        update('1', 10, 12),
        update('1', 8, 10),
        update('2', 5, 6, true),
      ])
    ).toEqual({ 'a+1': 4 });
  });
});
