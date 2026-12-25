'use client';

import { type TVList, useTVLists } from './data';
import TVLayout from './TVLayout';
import { TVRows, TVWaiting } from './TVRow';
import { TVNone } from './ui';

/** 電影、劇集、綜藝：一列一類 */
export default function TVBrowsePage({ lists }: { lists: TVList[] }) {
  const { states, ready, failed, retry } = useTVLists(lists);
  if (failed) {
    return (
      <TVLayout>
        <TVNone
          title='拿不到片單'
          text='看看電視有沒有連上網路，再按重新整理。'
          onRetry={retry}
          search
        />
      </TVLayout>
    );
  }
  if (states.every(({ items }) => items?.length === 0)) {
    return (
      <TVLayout>
        <TVNone
          title='現在沒有片單'
          text='等一下再重新整理，或直接用片名找。'
          onRetry={retry}
          search
        />
      </TVLayout>
    );
  }
  const waiting = states.every((state) => !state.items && !state.failed);
  return (
    <TVLayout ready={ready}>
      {waiting ? (
        <TVWaiting />
      ) : (
        <TVRows lists={lists} states={states} onRetry={retry} />
      )}
    </TVLayout>
  );
}
