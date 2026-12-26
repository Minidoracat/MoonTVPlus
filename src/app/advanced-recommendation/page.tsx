'use client';

import { Film, Plus, Sparkles } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';

import '@/styles/ui/film.css';

import type { SearchResult } from '@/lib/types';

import PageLayout from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Chip, Empty, ScrollRow, Skel } from '@/components/ui';
import VideoCard from '@/components/VideoCard';

import HotMovies from '../movie-request/HotMovies';
import {
  ListEnd,
  LoadError,
  useJson,
  usePaged,
} from '../private-library/load';

const readResults = (data: {
  results?: SearchResult[];
  pageCount?: number;
}) => ({ items: data.results ?? [], pages: Number(data.pageCount) || 1 });

export default function AdvancedRecommendationPage() {
  const { features } = useSite();
  return (
    <PageLayout className='ui-fb' title='進階推薦'>
      {features.recommend ? <Picks /> : <NoPicks />}
    </PageLayout>
  );
}

function NoPicks() {
  const { features } = useSite();
  return (
    <>
      <Empty
        icon={Sparkles}
        title='還沒有推薦片單'
        acts={
          features.admin ? (
            <Btn kind='p' icon={Plus} href='/admin?s=script'>
              去後台加腳本
            </Btn>
          ) : (
            <Btn href='/'>回首頁找片</Btn>
          )
        }
      >
        這裡放站長自己準備的片單，像「高分冷門」「適合全家」。站長在後台加一個推薦腳本，片單就會出現。
      </Empty>
      <HotMovies />
    </>
  );
}

function Picks() {
  const router = useRouter();
  const asked = useSearchParams().get('source');
  const { data, error, retry } = useJson<{
    sources?: { key: string; name: string; description?: string }[];
  }>('/api/advanced-recommendation/sources');
  const lists = data?.sources ?? [];
  const current = lists.find(({ key }) => key === asked) ?? lists[0];
  const films = usePaged(
    current
      ? `/api/advanced-recommendation/videos?source=${encodeURIComponent(
          current.key
        )}`
      : null,
    readResults
  );

  if (error && !data) {
    return (
      <LoadError title='推薦片單現在讀不到' onRetry={retry}>
        可能是網路斷了一下。
      </LoadError>
    );
  }
  if (!data) return <Skel count={18} />;
  if (!current) return <NoPicks />;

  let body = (
    <>
      <div className='ui-grid'>
        {films.items.map((film, index) => (
          <VideoCard
            key={`${film.source}-${film.id}-${index}`}
            id={film.id}
            source={film.source}
            source_name={film.source_name}
            title={film.title}
            poster={film.poster}
            year={film.year}
            rate={
              typeof film.rating === 'number' ? String(film.rating) : undefined
            }
            douban_id={film.douban_id}
            tmdb_id={film.tmdb_id}
            typeName={film.type_name}
            from='source-search'
          />
        ))}
      </div>
      <ListEnd list={films} />
    </>
  );
  if (!films.items.length) {
    if (films.busy) body = <Skel count={18} />;
    else if (films.error) {
      body = (
        <LoadError title='這個片單現在讀不到' onRetry={films.retry}>
          可能是對方的網站暫時沒有回應。{lists.length > 1 && '可以先看別的片單。'}
        </LoadError>
      );
    } else {
      body = (
        <Empty icon={Film} title='這個片單現在是空的'>
          {lists.length > 1 ? '先看看別的片單。' : '晚一點再來看看。'}
        </Empty>
      );
    }
  }

  return (
    <>
      <ScrollRow className='ui-fb-c'>
        {lists.map(({ key, name }) => (
          <Chip
            key={key}
            on={key === current.key}
            onClick={() =>
              router.replace(
                `/advanced-recommendation?source=${encodeURIComponent(key)}`,
                { scroll: false }
              )
            }
          >
            {name}
          </Chip>
        ))}
      </ScrollRow>
      {current.description && (
        <p className='ui-dim ui-fb-c'>{current.description}</p>
      )}
      {body}
    </>
  );
}
