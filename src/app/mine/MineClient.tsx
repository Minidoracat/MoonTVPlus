'use client';

import clsx from 'clsx';
import {
  type LucideIcon,
  Check,
  Ellipsis,
  Eraser,
  Heart,
  HeartOff,
  History,
  Link2,
  ListChecks,
  Play,
  Radio,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, Suspense, useEffect, useState } from 'react';

import '@/styles/ui/film.css';

import { getDoubanCategories } from '@/lib/douban.client';
import { findSaved, savedFilm, splitKey } from '@/lib/film';
import { playHref, recordProgress, recordTarget } from '@/lib/play-link';
import {
  appendSpecialSourceParam,
  searchHref,
  SPECIAL_SOURCE_PATH,
} from '@/lib/special-source.client';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import type { DoubanItem } from '@/lib/types';
import { base58Decode } from '@/lib/utils';
import {
  type SavedFavorite,
  type SavedRecord,
  useFavorites,
  usePlayRecords,
} from '@/hooks/useMine';
import { fixedFilm, fixKey, useTitleFix } from '@/hooks/useTitleFix';

import PageLayout, { Zone } from '@/components/PageLayout';
import {
  Act,
  Bar,
  Btn,
  Chip,
  confirmBox,
  Empty,
  Li,
  List,
  Note,
  Pic,
  Poster,
  Rail,
  ScrollRow,
  Sec,
  Skel,
  Tabs,
} from '@/components/ui';
import VideoCard from '@/components/VideoCard';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import {
  type FavoriteKind,
  addedEpisodes,
  favoriteKind,
  groupRecords,
  removeFavorites,
  removeRecords,
  useRestoring,
} from './mine-data';
import RecordMenu from './RecordMenu';

type Tab = 'record' | 'fav';

const READ_FAILED: Record<Tab, RegExp> = {
  record: /^(获取|读取)播放记录失败/,
  fav: /^(获取|读取)收藏失败/,
};

/** 讀不到時資料層只發事件、清單給空的；靠這個分出「沒有資料」和「讀不到」 */
const useReadFailed = (tab: Tab) => {
  const [failed, setFailed] = useState<Tab[]>([]);
  useEffect(() => {
    const onError = (event: Event) => {
      const { message } = (event as CustomEvent<{ message: string }>).detail;
      const which = (['record', 'fav'] as const).find((key) =>
        READ_FAILED[key].test(message)
      );
      if (which) setFailed((all) => [...all, which]);
    };
    window.addEventListener('globalError', onError);
    return () => window.removeEventListener('globalError', onError);
  }, []);
  return failed.includes(tab);
};

/** 整理時勾了哪些；null 是沒有在整理 */
type Picked = Set<string> | null;

interface PickProps {
  picked: Picked;
  onPick: (picked: Picked) => void;
}

function CheckBox({
  item,
  name,
  picked,
  onPick,
}: { item: { key: string }; name: string } & PickProps) {
  return (
    <input
      type='checkbox'
      className='ui-cb'
      aria-label={`選「${name}」`}
      checked={picked?.has(item.key) ?? false}
      onChange={(event) => {
        const next = new Set(picked);
        if (event.target.checked) next.add(item.key);
        else next.delete(item.key);
        onPick(next);
      }}
    />
  );
}

/** 整理時上面那行說明，和下面固定的一排按鈕 */
function Picker<T extends { key: string }>({
  items,
  picked,
  onPick,
  hint,
  clear,
  unit,
  onRemove,
  remove,
  children,
}: {
  items: T[];
  hint: string;
  clear: ReactNode;
  unit: string;
  /** 移除那顆按鈕 */
  remove: { text: string; icon: LucideIcon; kind: 'd' | 'dt' };
  onRemove: (items: T[]) => void;
  children: ReactNode;
} & PickProps) {
  const chosen = items.filter((item) => picked?.has(item.key));
  const all = chosen.length === items.length;
  return (
    <>
      <div className='ui-fb-pick'>
        <p>{hint}</p>
        {clear}
      </div>
      {children}
      <div className='ui-savebar ui-fb-bar'>
        <b role='status'>
          選了 <span className='ui-num'>{chosen.length}</span> {unit}
        </b>
        <span className='ui-sp' />
        <Btn
          sm
          onClick={() =>
            onPick(new Set(all ? [] : items.map((item) => item.key)))
          }
        >
          {all ? '取消全選' : '全選'}
        </Btn>
        <Btn
          sm
          kind={remove.kind}
          icon={remove.icon}
          disabled={!chosen.length}
          onClick={() => {
            onPick(null);
            onRemove(chosen);
          }}
        >
          {remove.text}
        </Btn>
      </div>
    </>
  );
}

/** 貼網址播放的紀錄沒有片名，寫網址才分得出是哪一支 */
const recordName = ({ key, title }: SavedRecord) => {
  const { source, id } = splitKey(key);
  if (source !== 'directplay') return title;
  try {
    return base58Decode(id) || title;
  } catch {
    return title;
  }
};

function RecordRow({
  record,
  inRoom,
  onMore,
  picked,
  onPick,
}: {
  record: SavedRecord;
  inRoom: boolean;
  onMore: () => void;
} & PickProps) {
  const target = recordTarget(record.key, record);
  const { episode, left, progress } = recordProgress(record);
  const name = recordName(record);
  const live = record.origin === 'live';
  let note = episode;
  let Icon: LucideIcon | undefined;
  if (live) {
    note = '直播頻道';
    Icon = Radio;
  } else if (target.source === 'directplay') {
    note = '貼網址播放';
    Icon = Link2;
  }
  const play = !picked && (
    <span className='ui-go'>
      <Play className='ui-ic' aria-hidden />
    </span>
  );
  const body = (
    <>
      {Icon && !record.cover ? (
        <span className='ui-im ui-b ui-fb-ic'>
          <Icon className='ui-ic' aria-hidden />
          {play}
        </span>
      ) : (
        <Pic src={record.cover} kind='b'>
          {Boolean(record.new_episodes) && (
            <em className='ui-flag'>多 {record.new_episodes} 集</em>
          )}
          {play}
        </Pic>
      )}
      <span className='ui-tx'>
        <b>{name}</b>
        <small className='ui-num'>
          {note && <span>{note}</span>}
          {!live && <span>{left}</span>}
        </small>
        {!live && <Bar value={progress} label='已看進度' />}
      </span>
    </>
  );
  const logo = live && 'ui-fb-lg';
  if (picked) {
    return (
      <label className='ui-fb-r'>
        <CheckBox {...{ item: record, name, picked, onPick }} />
        <span className={clsx('ui-fb-m', logo)}>{body}</span>
      </label>
    );
  }
  return (
    <div className='ui-fb-r'>
      <Act className={clsx('ui-fb-m', logo)} href={playHref(target, inRoom)}>
        {body}
      </Act>
      <Btn
        kind='q'
        icon={Ellipsis}
        className='ui-fb-v'
        aria-haspopup='dialog'
        aria-label={`更多：${name}`}
        onClick={onMore}
      >
        更多
      </Btn>
    </div>
  );
}

function Records({
  records,
  favorites,
  picked,
  onPick,
}: {
  records: SavedRecord[];
  favorites: SavedFavorite[] | null;
} & PickProps) {
  const inRoom = Boolean(useWatchRoomContextSafe()?.currentRoom);
  const [menu, setMenu] = useState<SavedRecord>();
  const [open, setOpen] = useState(false);

  const rows = groupRecords(records).map(([title, items]) => (
    <Sec key={title} title={title}>
      <div className='ui-fb-l'>
        {items.map((record) => (
          <RecordRow
            key={record.key}
            {...{ record, inRoom, picked, onPick }}
            onMore={() => {
              setMenu(record);
              setOpen(true);
            }}
          />
        ))}
      </div>
    </Sec>
  ));

  const clear = async () => {
    const yes = await confirmBox({
      title: '清空全部紀錄？',
      text: `${records.length} 筆看過的紀錄都會移除，看到哪裡也不會記得。收藏不受影響。`,
      yes: '清空紀錄',
      danger: true,
    });
    if (!yes) return;
    onPick(null);
    void removeRecords(records);
  };

  return (
    <>
      {picked ? (
        <Picker
          {...{ items: records, picked, onPick }}
          hint='勾選要移除的紀錄'
          clear={
            <Btn kind='q' icon={Eraser} className='ui-dt' onClick={clear}>
              清空全部
            </Btn>
          }
          unit='筆'
          remove={{ text: '移除紀錄', icon: Trash2, kind: 'd' }}
          onRemove={removeRecords}
        >
          {rows}
        </Picker>
      ) : (
        rows
      )}
      {menu && (
        <RecordMenu
          key={menu.key}
          record={menu}
          name={recordName(menu)}
          favorite={favorites?.find((item) => item.key === menu.key)}
          inRoom={inRoom}
          open={open}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const KINDS: [FavoriteKind, string][] = [
  ['tv', '劇集'],
  ['movie', '電影'],
  ['live', '直播頻道'],
];

/** 更新通知裡每部收藏多了幾集。沒看過的片沒有紀錄可以比，只有通知知道 */
const useAdded = () => {
  const [added, setAdded] = useState<Record<string, number>>({});
  useEffect(() => {
    fetch('/api/notifications')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setAdded(addedEpisodes(data?.notifications ?? [])))
      .catch(() => undefined); // 只差海報上的小標，不用打擾使用者
  }, []);
  return added;
};

function FavoriteCard({
  favorite,
  records,
  added,
  picked,
  onPick,
}: {
  favorite: SavedFavorite;
  records: SavedRecord[] | null;
  /** 通知裡說多了幾集 */
  added?: number;
} & PickProps) {
  const { key, total_episodes: total } = favorite;
  const film = savedFilm(key, favorite);
  const fix = useTitleFix(fixKey(film));
  const title = fix?.title || favorite.title;
  const cover = fix?.posterPath
    ? getTMDBImageUrl(fix.posterPath)
    : favorite.cover;
  // 換過正確的片，看到第幾集要認換過的那部；收藏時記的總集數是原本那部的
  const fixed = fixedFilm(film, fix);
  const { type } = fixed ?? film;
  const record = findSaved(records, fixed ?? film);
  const invalid = favorite.is_invalid;
  let meta = '電影';
  if (type === 'tv') {
    if (record) meta = `看到第 ${record.index} 集`;
    else if (total && !fixed) {
      meta = `${favorite.is_completed ? '全' : '更新到第'} ${total} 集`;
    } else meta = '劇集';
  }
  if (invalid) meta = picked ? '來源沒了' : '按一下重新找';
  if (picked) {
    return (
      <label className='ui-pc ui-fb-p'>
        <Pic src={cover}>
          <CheckBox {...{ item: favorite, name: title, picked, onPick }} />
        </Pic>
        <span className='ui-tx'>
          <b>{title}</b>
          <small className='ui-num'>{meta}</small>
        </span>
      </label>
    );
  }
  if (invalid) {
    return (
      <Poster
        name={title}
        src={cover}
        href={searchHref(favorite.search_title || title)}
        flag='來源沒了'
        meta={meta}
      />
    );
  }
  return (
    <VideoCard
      from='favorite'
      {...splitKey(key)}
      title={favorite.title}
      poster={favorite.cover}
      year={favorite.year}
      type={film.type}
      query={favorite.search_title}
      isAdult={favorite.is_adult}
      source_name={favorite.source_name}
      episodes={total}
      currentEpisode={record?.index}
      newEpisodes={record ? record.new_episodes : added}
      posterCaption={meta}
    />
  );
}

function Favorites({
  favorites,
  records,
  picked,
  onPick,
}: {
  favorites: SavedFavorite[];
  records: SavedRecord[] | null;
} & PickProps) {
  const router = useRouter();
  const wanted = useSearchParams().get('kind');
  const added = useAdded();

  const kinds = KINDS.map(
    ([kind, label]) =>
      [
        kind,
        label,
        favorites.filter((item) => favoriteKind(item) === kind),
      ] as const
  ).filter(([, , items]) => items.length > 0);
  const chosen = kinds.find(([kind]) => kind === wanted);
  const shown = chosen?.[2] ?? favorites;
  const films = shown.filter((item) => item.origin !== 'live');
  const channels = shown.filter((item) => item.origin === 'live');

  const channel = (favorite: SavedFavorite) => {
    const { key, title, cover, source_name } = favorite;
    const thumb = cover ? <Pic src={cover} kind='s' /> : undefined;
    return (
      <List key={key} className='ui-fb-lg'>
        {picked ? (
          <label className='ui-li'>
            <CheckBox {...{ item: favorite, name: title, picked, onPick }} />
            <span className='ui-li-t'>
              <b>{title}</b>
              <small>{source_name}</small>
            </span>
          </label>
        ) : (
          <Li
            icon={Radio}
            thumb={thumb}
            name={title}
            sub={source_name}
            href={playHref({ title, origin: 'live', ...splitKey(key) })}
          />
        )}
      </List>
    );
  };

  const list = (
    <>
      {films.length > 0 && !picked && (
        <p className='ui-dim ui-only-m ui-fb-gp'>
          長按海報有更多選擇，例如移除收藏
        </p>
      )}
      {films.length > 0 && (
        <div className='ui-grid'>
          {films.map((favorite) => (
            <FavoriteCard
              key={favorite.key}
              {...{ favorite, records, picked, onPick }}
              added={added[favorite.key]}
            />
          ))}
        </div>
      )}
      {channels.length > 0 && (
        <Sec title='直播頻道'>
          <div className='ui-fb-3'>{channels.map(channel)}</div>
        </Sec>
      )}
    </>
  );

  const clear = async () => {
    const yes = await confirmBox({
      title: '清空全部收藏？',
      text: `${favorites.length} 部收藏都會移除，也不會再收到新集數通知。看到哪裡的紀錄還在。`,
      yes: '清空收藏',
      danger: true,
    });
    if (!yes) return;
    onPick(null);
    void removeFavorites(favorites);
  };

  if (picked) {
    return (
      <Picker
        {...{ items: shown, picked, onPick }}
        hint={films.length ? '點海報選起來' : '勾選要取消收藏的頻道'}
        clear={
          <Btn kind='q' icon={Eraser} className='ui-dt' onClick={clear}>
            清空收藏
          </Btn>
        }
        unit='個'
        remove={{ text: '取消收藏', icon: HeartOff, kind: 'dt' }}
        onRemove={removeFavorites}
      >
        {list}
      </Picker>
    );
  }

  const go = (kind?: FavoriteKind) => () =>
    router.replace(
      appendSpecialSourceParam(`/mine?tab=fav${kind ? `&kind=${kind}` : ''}`),
      { scroll: false }
    );
  return (
    <>
      <ScrollRow className='ui-fb-c'>
        <Chip on={!chosen} count={favorites.length} onClick={go()}>
          全部
        </Chip>
        {kinds.map(([kind, label, items]) => (
          <Chip
            key={kind}
            on={kind === chosen?.[0]}
            count={items.length}
            onClick={go(kind)}
          >
            {label}
          </Chip>
        ))}
      </ScrollRow>
      {list}
    </>
  );
}

/** 還沒有紀錄或收藏的人，先給幾部片挑 */
function Hot() {
  const [movies, setMovies] = useState<DoubanItem[] | null>(null);
  useEffect(() => {
    getDoubanCategories({ kind: 'movie', category: '热门', type: '全部' }).then(
      ({ list }) => setMovies(list ?? []),
      () => setMovies([])
    );
  }, []);
  if (movies && !movies.length) return null;
  return (
    <Sec title='先看看熱門電影' more='/douban?type=movie'>
      {movies ? (
        <Rail>
          {movies.map((movie) => (
            <VideoCard
              key={movie.id}
              from='douban'
              type='movie'
              title={movie.title}
              poster={movie.poster}
              year={movie.year}
              rate={movie.rate}
              douban_id={Number(movie.id)}
            />
          ))}
        </Rail>
      ) : (
        <Skel rail />
      )}
    </Sec>
  );
}

const EMPTY: Record<Tab, { icon: LucideIcon; title: string; text: string }> = {
  record: {
    icon: History,
    title: '看過的片會出現在這裡',
    text: '看到一半也沒關係，下次按一下就接著播。',
  },
  fav: {
    icon: Heart,
    title: '還沒有收藏',
    text: '在影片頁按「收藏」就會放到這裡，有新集數會通知你。',
  },
};

function RowSkel() {
  return (
    <div className='ui-fb-l' role='status' aria-label='載入中'>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className='ui-fb-m ui-sk'>
          <span className='ui-im ui-b' />
          <span className='ui-tx'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}

function Mine({ special, onRetry }: { special: boolean; onRetry: () => void }) {
  const tab: Tab = useSearchParams().get('tab') === 'fav' ? 'fav' : 'record';
  // 要放在讀資料的前面，才聽得到一打開就失敗的那一次
  const failed = useReadFailed(tab);
  const records = usePlayRecords();
  const favorites = useFavorites();
  const [picked, setPicked] = useState<Picked>(null);
  const restoring = useRestoring();
  useEffect(() => setPicked(null), [tab, restoring]);

  const items = tab === 'fav' ? favorites : records;
  const count = (list: unknown[] | null) =>
    list &&
    list.length > 0 && (
      <>
        {' '}
        <span className='ui-num'>{list.length}</span>
      </>
    );

  let body: ReactNode;
  if (!items || (restoring && !items.length)) {
    body = tab === 'fav' ? <Skel count={12} /> : <RowSkel />;
  } else if (items.length) {
    const pick = { picked, onPick: setPicked };
    body =
      tab === 'fav' ? (
        <Favorites favorites={favorites ?? []} records={records} {...pick} />
      ) : (
        <Records records={records ?? []} favorites={favorites} {...pick} />
      );
  } else if (failed) {
    body = (
      <Note
        kind='bad'
        title={tab === 'fav' ? '收藏讀不到' : '看過的紀錄讀不到'}
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={onRetry}>
            再試一次
          </Btn>
        }
      >
        資料還在，只是這次沒有連上。檢查一下網路再試。
      </Note>
    );
  } else {
    const { icon, title, text } = EMPTY[tab];
    body = (
      <>
        <Empty
          icon={icon}
          title={title}
          acts={
            <Btn
              kind='p'
              icon={Play}
              href={special ? SPECIAL_SOURCE_PATH : '/'}
            >
              找部片來看
            </Btn>
          }
        >
          {text}
        </Empty>
        {!special && <Hot />}
      </>
    );
  }

  let tidy = '整理';
  if (picked) tidy = '完成';
  if (restoring) tidy = '正在復原';

  return (
    <PageLayout
      title='收藏與紀錄'
      className='ui-fb'
      back={special ? SPECIAL_SOURCE_PATH : undefined}
      zone={
        <Zone
          title={special ? '收藏與紀錄（特殊來源）' : '收藏與紀錄'}
          tabs={
            <Tabs
              className='ui-ztabs'
              label='收藏與紀錄'
              value={tab}
              items={[
                {
                  value: 'record',
                  label: <>接著看{count(records)}</>,
                  href: special ? '/mine?special=1' : '/mine',
                },
                {
                  value: 'fav',
                  label: <>收藏{count(favorites)}</>,
                  href: `/mine?tab=fav${special ? '&special=1' : ''}`,
                },
              ]}
            />
          }
          right={
            restoring || items?.length ? (
              <Btn
                icon={picked ? Check : ListChecks}
                busy={restoring}
                onClick={() => setPicked(picked ? null : new Set())}
              >
                {tidy}
              </Btn>
            ) : undefined
          }
        />
      }
    >
      {body}
    </PageLayout>
  );
}

/** special=1 是從 /under 進來的特殊來源版；一般版和特殊版互相看不到，換版就要重讀 */
function Root() {
  const special = useSearchParams().get('special') === '1';
  const [attempt, setAttempt] = useState(0);
  return (
    <Mine
      key={`${attempt}${special}`}
      special={special}
      onRetry={() => setAttempt(attempt + 1)}
    />
  );
}

export default function MineClient() {
  return (
    <Suspense>
      <Root />
    </Suspense>
  );
}
