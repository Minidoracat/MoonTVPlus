'use client';

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  ListMusic,
  RefreshCw,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { spaced } from '@/lib/film';
import { nextSource, pageCount, sourceName } from '@/lib/music/browse';
import { normalizeSource } from '@/lib/music/shared';
import type { MusicSource } from '@/lib/music/types';
import { useMusicData } from '@/lib/music/use-music-data';

import CoverCard, { CoverSkel } from '@/components/music/CoverCard';
import MusicPage from '@/components/music/MusicPage';
import SourcePicker from '@/components/music/SourcePicker';
import { Btn, Chip, Empty, Pager, Sheet, Tabs } from '@/components/ui';

interface SongListItem {
  id: string;
  name: string;
  pic?: string;
  source: string;
  author?: string;
  total?: number;
}
interface Tag {
  id: string;
  name: string;
}
interface Tags {
  groups: { name: string; list: Tag[] }[];
  hotTags: Tag[];
}
interface Lists {
  list: SongListItem[];
  total: number;
  limit?: number;
}

const pickTags = (data: Partial<Tags>): Tags => ({
  groups: data.groups || [],
  hotTags: data.hotTags || [],
});
const pickLists = (data: Partial<Lists>): Lists => ({
  list: data.list || [],
  total: data.total || 0,
  limit: data.limit,
});

const cardHref = (item: SongListItem) => {
  const query = new URLSearchParams({ name: item.name });
  if (item.pic) query.set('pic', item.pic);
  if (item.author) query.set('by', item.author);
  return `/music/songlists/${item.source}/${encodeURIComponent(item.id)}?${query}`;
};

function TagSheet({
  source,
  value,
  onPick,
  onClose,
}: {
  source: MusicSource;
  value: string;
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const { data, error, reload } = useMusicData(
    `discovery/songlist-tags?source=${source}`,
    pickTags,
    { cache: `music_songlist_tags_${source}`, always: true }
  );
  const groups = [
    { name: '熱門分類', list: data?.hotTags ?? [] },
    ...(data?.groups ?? []),
  ].filter((group) => group.list?.length);

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title='歌單分類'
      sub='選一個，馬上換成那一類'
    >
      <div className='ui-row'>
        <Chip on={!value} onClick={() => onPick('')}>
          全部
        </Chip>
      </div>
      {groups.map((group) => (
        <div key={group.name}>
          <h3 className='ui-lt'>{group.name}</h3>
          <div className='ui-row'>
            {group.list.map((tag) => (
              <Chip
                key={tag.id}
                on={value === tag.name}
                onClick={() => onPick(tag.name)}
              >
                {tag.name}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      {!groups.length && (
        <p className='ui-dim ui-mu-gap' role='status'>
          {error
            ? `${sourceName(source)}的分類暫時讀不到。`
            : data
              ? `${sourceName(source)}沒有分類，只能看全部。`
              : '讀取中…'}
        </p>
      )}
      {error && (
        <Btn
          className='ui-mu-gap'
          icon={RefreshCw}
          onClick={() => void reload()}
        >
          再試一次
        </Btn>
      )}
    </Sheet>
  );
}

export default function MusicSongListsPage() {
  const router = useRouter();
  const query = useSearchParams();
  const source = normalizeSource(query.get('source'));
  const tag = query.get('tagId') || '';
  const sort = query.get('sortId') === 'new' ? 'new' : 'hot';
  const page = Math.max(1, Math.trunc(Number(query.get('page'))) || 1);
  const [panel, setPanel] = useState<'source' | 'tag' | null>(null);

  const { data, error, reload } = useMusicData(
    `discovery/songlists?${new URLSearchParams({
      source,
      tagId: tag,
      sortId: sort,
      page: String(page),
    })}`,
    pickLists,
    {
      cache: `music_songlists_${source}_${tag}_${sort}_${page}`,
      always: true,
    }
  );

  /** 沒寫到的條件不變；換了條件就回第一頁 */
  const go = (next: Record<string, string>) => {
    const params = new URLSearchParams(query.toString());
    Object.entries({ page: '1', ...next }).forEach(([key, value]) => {
      if (value) params.set(key, value);
      else params.delete(key);
    });
    router.push(`/music/songlists?${params}`);
  };
  // 每個來源的分類不一樣，換來源就回到全部
  const changeSource = (next: MusicSource) => go({ source: next, tagId: '' });

  const pages = data ? pageCount(data.total, data.limit, data.list.length) : 1;
  const other = nextSource(source);

  let body;
  if (error) {
    body = (
      <Empty
        icon={CloudOff}
        title={`${sourceName(source)}的歌單暫時讀不到`}
        acts={
          <>
            <Btn kind='p' onClick={() => changeSource(other)}>
              換成{spaced(sourceName(other))}
            </Btn>
            <Btn onClick={() => setPanel('source')}>選別的來源</Btn>
            <Btn icon={RefreshCw} onClick={() => void reload()}>
              重新整理
            </Btn>
          </>
        }
      >
        換一個來源試試，或過一會兒再重新整理。
      </Empty>
    );
  } else if (!data) {
    body = <CoverSkel />;
  } else if (!data.list.length) {
    body = (
      <Empty
        icon={ListMusic}
        title={page > 1 ? '後面沒有歌單了' : '這一類沒有歌單'}
        acts={
          page > 1 ? (
            <Btn kind='p' onClick={() => go({})}>
              回第一頁
            </Btn>
          ) : (
            <>
              {tag && (
                <Btn kind='p' onClick={() => go({ tagId: '' })}>
                  看全部歌單
                </Btn>
              )}
              <Btn onClick={() => setPanel('source')}>換來源</Btn>
            </>
          )
        }
      >
        {page > 1
          ? `${sourceName(source)}的這一類只有前面幾頁。`
          : `${sourceName(source)}在這一類沒有給歌單，換一類或換來源看看。`}
      </Empty>
    );
  } else {
    body = (
      <>
        <div className='ui-grid ui-mu-g'>
          {data.list.map((item) => (
            <CoverCard
              key={`${item.source}-${item.id}`}
              name={item.name}
              src={item.pic}
              by={item.author || '未知作者'}
              note={item.total ? `${item.total} 首` : undefined}
              href={cardHref(item)}
            />
          ))}
        </div>
        {pages ? (
          <Pager
            page={page}
            total={Math.max(pages, page)}
            onChange={(next) => go({ page: String(next) })}
          />
        ) : (
          <div className='ui-pg'>
            <Btn
              sm
              icon={ChevronLeft}
              disabled={page <= 1}
              onClick={() => go({ page: String(page - 1) })}
            >
              上一頁
            </Btn>
            <span>
              第 <b className='ui-num'>{page}</b> 頁
            </span>
            <Btn
              sm
              icon={ChevronRight}
              onClick={() => go({ page: String(page + 1) })}
            >
              下一頁
            </Btn>
          </div>
        )}
      </>
    );
  }

  return (
    <MusicPage
      tab='songlists'
      source={source}
      picker={
        <SourcePicker
          source={source}
          open={panel === 'source'}
          setOpen={(open) => setPanel(open ? 'source' : null)}
          onChange={changeSource}
        />
      }
    >
      <div className='ui-mu-lf'>
        <Tabs
          seg
          label='排序'
          value={sort}
          items={[
            { value: 'hot', label: '最熱' },
            { value: 'new', label: '最新' },
          ]}
          onChange={(next) => go({ sortId: next })}
        />
        <button
          type='button'
          className='ui-sel'
          aria-haspopup='dialog'
          onClick={() => setPanel('tag')}
        >
          <span>分類</span>
          <b>{tag || '全部'}</b>
          <ChevronDown className='ui-ic' aria-hidden />
        </button>
      </div>
      {body}
      {panel === 'tag' && (
        <TagSheet
          source={source}
          value={tag}
          onClose={() => setPanel(null)}
          onPick={(name) => {
            setPanel(null);
            go({ tagId: name });
          }}
        />
      )}
    </MusicPage>
  );
}
