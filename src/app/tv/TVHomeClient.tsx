'use client';

import { Info, Play, Radio, Search, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { deletePlayRecords } from '@/lib/db.client';
import { recordProgress } from '@/lib/play-link';
import {
  type SavedRecord,
  useFavorites,
  usePlayRecords,
} from '@/hooks/useMine';

import { type TVList, savedHref, useTVLists } from '@/components/tv/data';
import { focusTV } from '@/components/tv/keys';
import TVCard from '@/components/tv/TVCard';
import TVLayout from '@/components/tv/TVLayout';
import TVRow, { TVRows, TVWaiting } from '@/components/tv/TVRow';
import { TVAsk, TVBtn, TVHead, TVKeyHint, TVNone } from '@/components/tv/ui';
import { Act, Bar, Pic, toast } from '@/components/ui';

const LISTS: TVList[] = [
  {
    title: '熱門電影',
    kind: 'movie',
    find: { category: '热门', type: '全部' },
  },
  { title: '熱門劇集', kind: 'tv', find: { category: 'tv', type: 'tv' } },
  {
    title: '動漫推薦',
    kind: 'tv',
    find: { category: 'tv', type: 'tv_animation' },
  },
  { title: '綜藝推薦', kind: 'tv', find: { category: 'show', type: 'show' } },
];
const MOST = 20;

/** 最近看的那部放大，其他的上下兩排 */
function Resume({ record, big }: { record: SavedRecord; big: boolean }) {
  const { episode, left, progress } = recordProgress(record);
  return (
    <>
      <Pic src={record.cover} kind='b' eager={big}>
        {big && (
          <span className='ui-tv-go'>
            <Play className='ui-ic ui-f' aria-hidden />
            接著播
          </span>
        )}
      </Pic>
      {progress > 0 && <Bar value={progress} label='看到哪裡' />}
      <b>{record.title}</b>
      <small>
        {big && episode ? (
          <>
            <span>{episode}</span>
            <i>{left}</i>
          </>
        ) : (
          [episode, left].filter(Boolean).join('　')
        )}
      </small>
    </>
  );
}

/** 長按確定：看詳情、刪除這筆紀錄 */
function RecordMenu({
  record,
  onClose,
  onDeleted,
}: {
  record: SavedRecord;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = record.origin === 'live';

  if (!asking) {
    const { episode } = recordProgress(record);
    const minutes = `看到 ${Math.max(1, Math.floor(record.play_time / 60))} 分`;
    return (
      <TVAsk
        key='menu'
        title={record.title}
        text={live ? '直播' : [episode, minutes].filter(Boolean).join('，')}
        onClose={onClose}
      >
        <TVBtn icon={live ? Radio : Info} href={savedHref('detail', record)}>
          {live ? '進入頻道' : '看詳情'}
        </TVBtn>
        <TVBtn icon={Trash2} red onClick={() => setAsking(true)}>
          刪除這筆紀錄
        </TVBtn>
        <TVBtn onClick={onClose}>關閉</TVBtn>
      </TVAsk>
    );
  }
  return (
    <TVAsk
      key='delete'
      title={`要刪除《${record.title}》的紀錄嗎？`}
      text='會從「接著看」拿掉，下次要從頭看，刪了找不回來。'
      error={error}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <TVBtn aria-disabled={busy} onClick={() => !busy && onClose()}>
        留著
      </TVBtn>
      <TVBtn
        icon={Trash2}
        red
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await deletePlayRecords([record.key]);
            onDeleted();
          } catch {
            setError('沒刪成功，看看網路有沒有連上，再試一次。');
            setBusy(false);
          }
        }}
      >
        {busy ? '正在刪除' : '刪除這筆紀錄'}
      </TVBtn>
    </TVAsk>
  );
}

export default function TVHomeClient() {
  const records = usePlayRecords()?.slice(0, MOST);
  const favorites = useFavorites()?.slice(0, MOST);
  const { states, ready, failed, retry } = useTVLists(LISTS);
  const [menu, setMenu] = useState<{ record: SavedRecord; at: number } | null>(
    null
  );
  const [deletedAt, setDeletedAt] = useState<number | null>(null);
  const resume = useRef<HTMLDivElement>(null);

  // 刪掉之後停在補上來的那張，不要跳回第一張
  useEffect(() => {
    if (deletedAt === null) return;
    setDeletedAt(null);
    const cards = resume.current?.children;
    const next = cards?.[Math.min(deletedAt, cards.length - 1)];
    if (next) focusTV(next as HTMLElement);
  }, [deletedAt]);

  const mine = Boolean(records?.length || favorites?.length);
  const waiting =
    !records ||
    !favorites ||
    (!mine && states.every(({ items, failed: miss }) => !items && !miss));

  if (!waiting && !mine && failed) {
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
  if (!waiting && !mine && states.every(({ items }) => items?.length === 0)) {
    return (
      <TVLayout>
        <TVNone title='現在沒有片單' text='可以直接用片名找。'>
          <TVBtn icon={Search} href='/tv/search'>
            直接搜尋
          </TVBtn>
        </TVNone>
      </TVLayout>
    );
  }

  return (
    <TVLayout ready={!waiting && (mine || ready)}>
      {waiting && <TVWaiting />}
      {!waiting && records.length > 0 && (
        <section className='ui-tv-sec'>
          <TVHead
            right={<TVKeyHint name='長按確定'>看詳情、刪除紀錄</TVKeyHint>}
          >
            接著看
          </TVHead>
          <div ref={resume} className='ui-tv-re' data-tv-row>
            {records.map((record, at) => (
              <Act
                key={record.key}
                href={savedHref('play', record)}
                data-tv-key={record.key}
                className={at ? 'ui-tv-sm' : 'ui-tv-big'}
                onContextMenu={() => setMenu({ record, at })}
              >
                <Resume record={record} big={at === 0} />
              </Act>
            ))}
          </div>
        </section>
      )}
      {!waiting && favorites.length > 0 && (
        <TVRow title='我的收藏'>
          {favorites.map((favorite) => (
            <TVCard
              key={favorite.key}
              item={{
                id: favorite.key,
                title: favorite.title,
                poster: favorite.cover,
              }}
              href={savedHref('detail', favorite)}
              meta={
                favorite.origin === 'live'
                  ? '直播'
                  : favorite.total_episodes > 1
                  ? `全 ${favorite.total_episodes} 集`
                  : '電影'
              }
              off={favorite.is_invalid}
            />
          ))}
        </TVRow>
      )}
      {!waiting && <TVRows lists={LISTS} states={states} onRetry={retry} />}
      {menu && (
        <RecordMenu
          record={menu.record}
          onClose={() => setMenu(null)}
          onDeleted={() => {
            setMenu(null);
            setDeletedAt(menu.at);
            toast('紀錄刪掉了');
          }}
        />
      )}
    </TVLayout>
  );
}
