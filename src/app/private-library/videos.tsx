'use client';

import { ChevronDown, Film } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';

import { useSite } from '@/components/SiteProvider';
import {
  Btn,
  Chip,
  Empty,
  Opts,
  ScrollRow,
  Sel,
  Sheet,
  Skel,
  Tabs,
} from '@/components/ui';
import VideoCard from '@/components/VideoCard';

import { type Paged, ListEnd, LoadError, useJson, usePaged } from './load';

interface Video {
  id: string;
  title: string;
  poster: string;
  releaseDate?: string;
  year?: string;
  voteAverage?: number;
  rating?: number;
}

interface VideoList {
  list: Video[];
  totalPages: number;
  /** 只有自己的硬碟有 */
  categories?: string[];
}

const readList = (data: VideoList) => ({
  items: data.list ?? [],
  pages: data.totalPages ?? 1,
});

/** 換分類、排序：改網址就好，不多記一頁 */
const useSetParams = () => {
  const router = useRouter();
  const params = useSearchParams();
  return (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([name, value]) =>
      value ? next.set(name, value) : next.delete(name)
    );
    router.replace(`/private-library?${next}`, { scroll: false });
  };
};

function Wall({
  list,
  source,
  failed,
  empty,
}: {
  list: Paged<Video, VideoList>;
  source: string;
  failed: ReactNode;
  empty: ReactNode;
}) {
  if (!list.items.length) {
    if (list.busy) return <Skel count={18} />;
    return <>{list.error ? failed : empty}</>;
  }
  return (
    <>
      <div className='ui-grid'>
        {list.items.map((video, index) => (
          <VideoCard
            key={`${video.id}-${index}`}
            id={video.id}
            source={source}
            title={video.title}
            poster={video.poster}
            year={video.year || video.releaseDate?.split('-')[0] || ''}
            rate={
              video.rating
                ? video.rating.toFixed(1)
                : video.voteAverage?.toFixed(1) || ''
            }
            from='search'
          />
        ))}
      </div>
      <ListEnd list={list} />
    </>
  );
}

/** 自己硬碟裡的片，透過 OpenList 讀 */
export function Disk() {
  const { features } = useSite();
  const setParams = useSetParams();
  const category = useSearchParams().get('category') ?? '';
  const list = usePaged(
    `/api/openlist/list?pageSize=20&category=${encodeURIComponent(category)}`,
    readList
  );
  const categories = list.data?.categories ?? [];
  const empty = category ? (
    <Empty
      icon={Film}
      title='這一類還沒有影片'
      acts={<Btn onClick={() => setParams({ category: '' })}>看全部</Btn>}
    >
      片子掃描進來、分好類之後會出現在這裡。
    </Empty>
  ) : (
    <Empty
      icon={Film}
      title='影庫裡還沒有影片'
      acts={
        features.admin ? (
          <Btn kind='p' href='/admin?s=openlist'>
            去後台掃描
          </Btn>
        ) : (
          <Btn href='/'>回首頁找片</Btn>
        )
      }
    >
      硬碟接上之後要先掃描一次，片子才會排出來。
      {!features.admin && '可以請站長掃描。'}
    </Empty>
  );

  return (
    <>
      {categories.length > 0 && (
        <ScrollRow className='ui-fb-c'>
          {[
            ['', '全部'],
            ...categories.map((name) => [name, name]),
            ['__none__', '還沒分類'],
          ].map(([value, label]) => (
            <Chip
              key={value}
              on={value === category}
              onClick={() => setParams({ category: value })}
            >
              {label}
            </Chip>
          ))}
        </ScrollRow>
      )}
      <Wall
        list={list}
        source='openlist'
        empty={empty}
        failed={
          // 還沒掃描過，後端也是用讀不到來回答
          list.error.includes('没有 metainfo') ? (
            empty
          ) : (
            <LoadError
              title='硬碟裡的片單現在讀不到'
              onRetry={list.retry}
              acts={
                features.admin && (
                  <Btn href='/admin?s=openlist'>看硬碟的設定</Btn>
                )
              }
            >
              可能是網路斷了一下，或 OpenList 的設定改過。
            </LoadError>
          )
        }
      />
    </>
  );
}

type Order = 'Ascending' | 'Descending';

const NEW_FIRST: [Order, string][] = [
  ['Descending', '新的在前'],
  ['Ascending', '舊的在前'],
];

/** orders 第一個是選了這種排序時先用的順序 */
const SORTS: {
  value: string;
  label: string;
  sub?: string;
  orders: [Order, string][];
}[] = [
  {
    value: 'SortName',
    label: '片名',
    orders: [
      ['Ascending', '照順序'],
      ['Descending', '反過來'],
    ],
  },
  {
    value: 'DateCreated',
    label: '最近加入',
    sub: '放進 Emby 的時間',
    orders: NEW_FIRST,
  },
  { value: 'PremiereDate', label: '上映日期', orders: NEW_FIRST },
  { value: 'ProductionYear', label: '年份', orders: NEW_FIRST },
  {
    value: 'CommunityRating',
    label: '評分',
    orders: [
      ['Descending', '高分在前'],
      ['Ascending', '低分在前'],
    ],
  },
];

export function Emby({ picked }: { picked: string }) {
  const { features } = useSite();
  const setParams = useSetParams();
  const params = useSearchParams();
  const view = params.get('view') ?? '';
  const sort =
    SORTS.find(({ value }) => value === params.get('sort')) ?? SORTS[0];
  const order =
    sort.orders.find(([value]) => value === params.get('order')) ??
    sort.orders[0];

  const servers = useJson<{ sources: { key: string; name: string }[] }>(
    '/api/emby/sources'
  );
  const options = servers.data?.sources ?? [];
  const server = picked || options[0]?.key;
  const query = server && `embyKey=${encodeURIComponent(server)}`;
  const views = useJson<{ views: { id: string; name: string }[] }>(
    query ? `/api/emby/views?${query}` : null
  );
  const list = usePaged(
    query
      ? `/api/emby/list?pageSize=20&${query}&parentId=${encodeURIComponent(
          view
        )}&sortBy=${sort.value}&sortOrder=${order[0]}`
      : null,
    readList
  );
  const [draft, setDraft] = useState<{ sort: string; order: Order }>();
  const drafted = SORTS.find(({ value }) => value === draft?.sort) ?? sort;

  const failed = (retry: () => void) => (
    <LoadError
      title='Emby 現在連不上'
      onRetry={retry}
      acts={features.admin && <Btn href='/admin?s=emby'>看 Emby 的設定</Btn>}
    >
      可能是那台主機沒開，或這裡的網路連不過去。
    </LoadError>
  );
  if (!server) {
    if (servers.error) return failed(servers.retry);
    if (!servers.data) return <Skel count={18} />;
    return (
      <Empty
        icon={Film}
        title='還沒有可以看的 Emby'
        acts={
          features.admin ? (
            <Btn kind='p' href='/admin?s=emby'>
              去後台設定
            </Btn>
          ) : (
            <Btn href='/'>回首頁找片</Btn>
          )
        }
      >
        站長填好網址和帳號，片子就會出現在這裡。
      </Empty>
    );
  }

  return (
    <>
      <div className='ui-fb-f ui-fb-c'>
        {options.length > 1 && (
          <Sel
            label='伺服器'
            value={server}
            options={options.map(({ key, name }) => ({
              value: key,
              label: name,
            }))}
            onChange={(key) => setParams({ source: `emby:${key}`, view: '' })}
          />
        )}
        <button
          type='button'
          className='ui-sel'
          aria-haspopup='dialog'
          onClick={() => setDraft({ sort: sort.value, order: order[0] })}
        >
          <span>排序</span>
          <b>
            {sort.label}
            {order !== sort.orders[0] && `（${order[1]}）`}
          </b>
          <ChevronDown className='ui-ic' aria-hidden />
        </button>
      </div>
      {views.error && (
        <div className='ui-fb-c'>
          <Btn onClick={views.retry}>分類沒有載到，再試一次</Btn>
        </div>
      )}
      {views.data && views.data.views.length > 0 && (
        <ScrollRow className='ui-fb-c'>
          {[{ id: '', name: '全部' }, ...views.data.views].map(
            ({ id, name }) => (
              <Chip
                key={id}
                on={id === view}
                onClick={() => setParams({ view: id })}
              >
                {name}
              </Chip>
            )
          )}
        </ScrollRow>
      )}
      <Wall
        list={list}
        source={`emby_${server}`}
        failed={failed(list.retry)}
        empty={
          <Empty
            icon={Film}
            title='這裡還沒有影片'
            acts={
              view && <Btn onClick={() => setParams({ view: '' })}>看全部</Btn>
            }
          >
            片子放進 Emby、它掃描完之後就會出現。
          </Empty>
        }
      />
      <Sheet
        open={!!draft}
        onClose={() => setDraft(undefined)}
        title='排序'
        foot={
          <Btn
            kind='p'
            onClick={() => {
              if (draft) setParams(draft);
              setDraft(undefined);
            }}
          >
            套用排序
          </Btn>
        }
      >
        <div className='ui-stack'>
          <Opts
            label='依什麼排序'
            value={drafted.value}
            options={SORTS}
            onChange={(value) => {
              const next = SORTS.find((item) => item.value === value) ?? sort;
              setDraft({ sort: next.value, order: next.orders[0][0] });
            }}
          />
          <Tabs
            seg
            label='先後順序'
            value={draft?.order ?? null}
            items={drafted.orders.map(([value, label]) => ({ value, label }))}
            onChange={(value) =>
              setDraft({ sort: drafted.value, order: value })
            }
          />
        </div>
      </Sheet>
    </>
  );
}
