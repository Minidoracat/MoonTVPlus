'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type BangumiCalendarData,
  bangumiToday,
  GetBangumiCalendarData,
} from '@/lib/bangumi.client';

import { type TVList, detailHref, useTVLists } from '@/components/tv/data';
import TVCard from '@/components/tv/TVCard';
import TVLayout from '@/components/tv/TVLayout';
import TVRow, { tvBlanks, TVMiss, TVRows } from '@/components/tv/TVRow';
import { TVChip, TVNone } from '@/components/tv/ui';

const LISTS: TVList[] = [
  {
    title: '熱門動漫',
    kind: 'tv',
    find: { category: 'tv', type: 'tv_animation' },
  },
  {
    title: '日本動畫',
    kind: 'tv',
    find: { category: '动画', format: '电视剧', region: '日本' },
  },
  {
    title: '國產動畫',
    kind: 'tv',
    find: { category: '动画', format: '电视剧', region: '中国大陆' },
  },
  { title: '動畫電影', kind: 'movie', find: { category: '动画' } },
];
const DAYS = [
  ['Mon', '週一'],
  ['Tue', '週二'],
  ['Wed', '週三'],
  ['Thu', '週四'],
  ['Fri', '週五'],
  ['Sat', '週六'],
  ['Sun', '週日'],
];

export default function TVAnimePage() {
  /** null 還在拿，false 拿不到 */
  const [calendar, setCalendar] = useState<
    BangumiCalendarData[] | null | false
  >(null);
  const [today, setToday] = useState('');
  const [picked, setPicked] = useState('');
  const { states, failed, retry } = useTVLists(LISTS);

  const load = useCallback(() => {
    setCalendar(null);
    GetBangumiCalendarData().then(setCalendar, () => setCalendar(false));
  }, []);
  useEffect(() => {
    setToday(DAYS[bangumiToday()][0]);
    load();
  }, [load]);

  const showsOn = (day: string) =>
    (calendar || [])
      .find(({ weekday }) => weekday.en === day)
      ?.items.filter(({ images }) => images) ?? [];
  const day = picked || today;
  const shows = showsOn(day);
  const title =
    day === today
      ? '今天更新'
      : `${DAYS.find(([key]) => key === day)?.[1]}更新`;

  if (calendar === false && failed) {
    return (
      <TVLayout>
        <TVNone
          title='拿不到片單'
          text='看看電視有沒有連上網路，再按重新整理。'
          onRetry={() => {
            load();
            retry();
          }}
          search
        />
      </TVLayout>
    );
  }

  return (
    <TVLayout ready={calendar !== null}>
      {calendar !== false && (
        <div
          className='ui-tv-chips ui-tv-days'
          role='group'
          aria-label='看哪一天更新的'
          data-tv-row
        >
          {DAYS.map(([key, label]) => (
            <TVChip
              key={key}
              data-tv-key={key}
              on={key === day}
              onClick={() => setPicked(key)}
            >
              {key === today ? '今天' : label}
              {calendar && <small>{showsOn(key).length} 部</small>}
            </TVChip>
          ))}
        </div>
      )}
      {calendar === null && (
        <TVRow title={title} busy>
          {tvBlanks()}
        </TVRow>
      )}
      {calendar === false && (
        <TVMiss
          title='今天更新'
          text='拿不到新番表，其他片單可以照看。'
          onRetry={load}
        />
      )}
      {calendar && !shows.length && (
        <TVMiss
          title={title}
          text='這天沒有新番更新，可以看看別天。'
          onRetry={calendar.length ? undefined : load}
        />
      )}
      {shows.length > 0 && (
        <div data-tv-first>
          {/* 換一天就從頭看，不留在上一天捲到的地方 */}
          <TVRow key={day} title={title}>
            {shows.map((show) => {
              const { images, rating } = show;
              const item = {
                id: String(show.id),
                title: show.name_cn || show.name,
                poster:
                  images.common ||
                  images.medium ||
                  images.small ||
                  images.grid ||
                  images.large,
                type: 'tv' as const,
              };
              return (
                <TVCard
                  key={show.id}
                  // 播出年份常跟來源寫的不一樣，帶了會找不到
                  href={detailHref(item)}
                  item={{
                    ...item,
                    year: show.air_date?.split('-')[0],
                    rate: rating?.score ? rating.score.toFixed(1) : '',
                  }}
                />
              );
            })}
          </TVRow>
        </div>
      )}
      <TVRows lists={LISTS} states={states} onRetry={retry} />
    </TVLayout>
  );
}
