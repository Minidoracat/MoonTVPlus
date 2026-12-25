'use client';

import { BookImage, BookOpen, History, Music, RotateCw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  addSearchHistory,
  clearSearchHistory,
  deleteSearchHistory,
} from '@/lib/db.client';
import { getDoubanCategories } from '@/lib/douban.client';
import { fetchTMDBHot } from '@/lib/tmdb.client';

import { useNav } from '@/components/shell/nav';
import {
  Act,
  Btn,
  confirmBox,
  Note,
  Rail,
  Sec,
  Skel,
  toast,
} from '@/components/ui';
import VideoCard from '@/components/VideoCard';

const OTHERS = [
  { key: 'manga', href: '/manga/search', icon: BookImage, label: '找漫畫' },
  { key: 'books', href: '/books/search', icon: BookOpen, label: '找電子書' },
  { key: 'music', href: '/music/search', icon: Music, label: '找歌' },
];

/** 搜尋框下面：不是找影片的，帶著打好的字過去找。站上沒開的不出現 */
export function OtherSearch({ query }: { query: string }) {
  const { read } = useNav();
  const open = OTHERS.filter(({ key }) =>
    read.some((item) => item.key === key)
  );
  if (!open.length) return null;
  const text = query.trim();
  return (
    <div className='ui-fa-3'>
      <span>不是找影片？</span>
      {open.map(({ key, href, icon, label }) => (
        <Btn
          key={key}
          sm
          icon={icon}
          href={text ? `${href}?q=${encodeURIComponent(text)}` : href}
        >
          {label}
        </Btn>
      ))}
    </div>
  );
}

const forget = async (text: string) => {
  await deleteSearchHistory(text);
  toast(`「${text}」刪掉了`, {
    act: '復原',
    onAct: () => void addSearchHistory(text),
  });
};

/** 平常先列這麼多，剩下的按了才展開，下面的熱門才看得到 */
const FIRST = 8;

/** 最近找過的字：按了再找一次，可以一筆一筆刪 */
export function RecentSearches({
  items,
  href,
}: {
  items: string[];
  href: (text: string) => string;
}) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const clear = async () => {
    const yes = await confirmBox({
      title: '清除最近找過的？',
      text: `${items.length} 筆都會刪掉，刪了不能復原。收藏和觀看紀錄不受影響。`,
      yes: `清除 ${items.length} 筆`,
      danger: true,
    });
    if (!yes) return;
    await clearSearchHistory();
    toast('最近找過的都清掉了');
  };
  return (
    <Sec
      className='ui-fa-rcs'
      title='最近找過的'
      extra={
        <Btn kind='q' onClick={() => void clear()}>
          全部清除
        </Btn>
      }
    >
      <div className='ui-list ui-fa-rc'>
        {items.slice(0, all ? undefined : FIRST).map((text) => (
          <div key={text}>
            <Act href={href(text)}>
              <History className='ui-ic' aria-hidden />
              <span>{text}</span>
            </Act>
            <button
              type='button'
              aria-label={`刪除「${text}」`}
              onClick={() => void forget(text)}
            >
              <X className='ui-ic' aria-hidden />
            </button>
          </div>
        ))}
      </div>
      {!all && items.length > FIRST && (
        <Btn kind='q' onClick={() => setAll(true)}>
          {`看全部 ${items.length} 筆`}
        </Btn>
      )}
    </Sec>
  );
}

/** 特殊來源的搜尋紀錄只存這台裝置，排成一個個小標籤 */
export function SpecialSearches({
  items,
  href,
}: {
  items: string[];
  href: (text: string) => string;
}) {
  if (!items.length) return null;
  const clear = async () => {
    const yes = await confirmBox({
      title: '要清空搜尋紀錄嗎？',
      text: '找過的字會全部刪掉，找不回來。看片進度不會動到。',
      yes: '清空搜尋紀錄',
      danger: true,
    });
    if (!yes) return;
    await clearSearchHistory();
    toast('搜尋紀錄清空了');
  };
  return (
    <Sec
      title='搜尋紀錄'
      extra={
        <Btn kind='q' onClick={() => void clear()}>
          清空
        </Btn>
      }
    >
      <div className='ui-row'>
        {items.map((text) => (
          <span key={text} className='ui-yb-hs'>
            <Act href={href(text)}>{text}</Act>
            <button
              type='button'
              aria-label={`刪除「${text}」`}
              onClick={() => void forget(text)}
            >
              <X className='ui-ic' aria-hidden />
            </button>
          </span>
        ))}
      </div>
    </Sec>
  );
}

const KINDS = ['tv', 'movie'] as const;
type Kind = (typeof KINDS)[number];
interface HotItem {
  id: string;
  title: string;
  poster: string;
  rate: string;
  year: string;
}

/** 劇集和電影交錯排，兩種都看得到 */
const loadHot = async (load: (kind: Kind) => Promise<{ list: HotItem[] }>) => {
  const [tv, movie] = await Promise.all(
    KINDS.map(async (type) => {
      const { list } = await load(type).catch(() => ({ list: [] }));
      return list.map((item) => ({ ...item, type }));
    })
  );
  return tv
    .flatMap((item, index) => [item, ...movie.slice(index, index + 1)])
    .concat(movie.slice(tv.length))
    .slice(0, 24);
};

/** 還沒打字時：這週大家在看什麼 */
export function WeekHot() {
  const [rail, setRail] = useState<{
    from: 'tmdb' | 'douban';
    items: (HotItem & { type: Kind })[];
  } | null>(null);
  const load = useCallback(async () => {
    setRail(null);
    const items = await loadHot((kind) =>
      fetchTMDBHot({ kind, window: 'week', pageLimit: 12 })
    );
    if (items.length) {
      setRail({ from: 'tmdb', items });
      return;
    }
    // 站長沒設定 TMDB 時改用豆瓣的熱門
    setRail({
      from: 'douban',
      items: await loadHot((kind) =>
        getDoubanCategories({
          kind,
          category: '热门',
          type: '全部',
          pageLimit: 12,
        })
      ),
    });
  }, []);
  useEffect(() => void load(), [load]);

  let body = <Skel rail count={8} />;
  if (rail?.items.length) {
    body = (
      <Rail>
        {rail.items.map((item) => (
          <VideoCard
            key={`${item.type}-${item.id}`}
            from={rail.from}
            title={item.title}
            poster={item.poster}
            year={item.year}
            rate={item.rate}
            type={item.type}
            tmdb_id={rail.from === 'tmdb' ? Number(item.id) : undefined}
            douban_id={rail.from === 'douban' ? Number(item.id) : undefined}
          />
        ))}
      </Rail>
    );
  } else if (rail) {
    body = (
      <Note
        kind='warn'
        title='現在拿不到這一排片單'
        acts={
          <Btn sm icon={RotateCw} onClick={() => void load()}>
            再試一次
          </Btn>
        }
      />
    );
  }
  return <Sec title='還沒想到？先看這週熱門'>{body}</Sec>;
}
