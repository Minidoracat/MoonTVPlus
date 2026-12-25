/* eslint-disable no-console */
'use client';

import { CloudOff, RefreshCw } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AnimeScheduleDataSource } from '@/lib/admin.types';
import {
  type BangumiTitleIndex,
  findBangumiTitleMatch,
  GetAniListScheduleData,
  indexBangumiTitles,
} from '@/lib/anilist-schedule.client';
import { resolveAnimeScheduleDataSourceSetting } from '@/lib/anime-schedule-source';
import {
  type BangumiScheduleData,
  type BangumiScheduleDay,
  type BangumiScheduleItem,
  GetBangumiCalendarData,
  GetBangumiScheduleData,
} from '@/lib/bangumi.client';
import { goPlay, playHref } from '@/lib/play-link';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import LazyPanelFallback from '@/components/LazyPanelFallback';
import { Btn, Empty, Li, Pic, Sec, Skel } from '@/components/ui';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'), {
  loading: LazyPanelFallback,
});

/** 自動：照這個順序，前一個沒有資料就換下一個 */
const AUTO: readonly AnimeScheduleDataSource[] = ['anilist', 'bangumi', 'yuc'];

interface Week {
  source: AnimeScheduleDataSource;
  data: BangumiScheduleData;
}

/** 一週的時刻表；過期自己更新 */
const useWeek = () => {
  const [week, setWeek] = useState<Week | null>(null);
  const [titles, setTitles] = useState<BangumiTitleIndex>();
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const setting = resolveAnimeScheduleDataSourceSetting(
      window.RUNTIME_CONFIG?.ANIME_SCHEDULE_DATA_SOURCE
    );
    setFailed(false);

    if (setting !== 'bangumi') {
      // 其他來源沒有中文片名和 Bangumi 編號，用片名對
      GetBangumiCalendarData().then(
        (calendar) => alive && setTitles(indexBangumiTitles(calendar)),
        () => undefined
      );
    }

    const load = async () => {
      let lastError: unknown;
      for (const source of setting === 'auto' ? AUTO : [setting]) {
        try {
          const { data, expiresAt } =
            source === 'anilist'
              ? await GetAniListScheduleData()
              : {
                  data: await GetBangumiScheduleData(source),
                  expiresAt: undefined,
                };
          if (!alive) return;
          if (
            setting === 'auto' &&
            !data.online?.length &&
            !data.days.some(({ slots }) =>
              slots.some(({ items }) => items.length > 0)
            )
          ) {
            throw new Error(`${source} 沒有時刻表`);
          }
          setWeek({ source, data });
          if (expiresAt !== undefined) {
            timer = window.setTimeout(
              () => setRound((count) => count + 1),
              Math.max(0, expiresAt - Date.now())
            );
          }
          return;
        } catch (error) {
          if (!alive) return;
          lastError = error;
        }
      }
      throw lastError;
    };
    load().catch((error) => {
      console.error('讀不到時刻表:', error);
      if (alive) setFailed(true);
    });

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [round]);

  return { week, titles, failed, retry: () => setRound((count) => count + 1) };
};

const DAY_NAMES = ['一', '二', '三', '四', '五', '六', '日'];
export const dayName = (index: number, today: number) =>
  index === today ? '今天' : `週${DAY_NAMES[index]}`;

/** 2026-12-05 → 12 月 5 日 */
const shortDate = (date = '') => {
  const [, month, day] = date.split('-');
  return day ? `${Number(month)} 月 ${Number(day)} 日` : '';
};

/** 播了沒。只知道哪天、不知道幾點的，當天不寫 */
const airedText = (item: BangumiScheduleItem, day: number, today: number) => {
  let aired: boolean | undefined = day < today;
  if (item.airingAt !== undefined) aired = item.airingAt * 1000 <= Date.now();
  else if (day === today) {
    const [hour, minute] = (item.time ?? '').split(':').map(Number);
    aired = undefined;
    if (item.time) {
      // 時刻表寫的是台北、北京時間（UTC+8）
      const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
      aired =
        hour * 60 + minute <= now.getUTCHours() * 60 + now.getUTCMinutes();
    }
  }
  return { aired, text: { true: '已更新', false: '還沒更新' }[String(aired)] };
};

/** 動漫時刻表：手機看選的那一天，電腦一次看七天 */
export function AnimeWeek({
  day,
  today,
}: {
  /** 0 是週一 */
  day: number;
  today: number;
}) {
  const router = useRouter();
  const { week, titles, failed, retry } = useWeek();
  const [opened, setOpened] = useState<BangumiScheduleItem | null>(null);

  if (failed) {
    return (
      <Empty
        icon={CloudOff}
        title='時刻表載不出來'
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={retry}>
            重新整理
          </Btn>
        }
      >
        放時刻表的網站現在連不上，通常等幾分鐘就好。
      </Empty>
    );
  }
  if (!week) return <Skel count={12} />;

  const { source, data } = week;
  const known = (item: BangumiScheduleItem) => {
    const match = titles && findBangumiTitleMatch(item, titles);
    return {
      title: item.name_cn || match?.name_cn || item.name,
      id: source === 'bangumi' ? Number(item.id) : match?.id,
    };
  };
  const cover = ({ images }: BangumiScheduleItem) =>
    images?.common ||
    images?.medium ||
    images?.small ||
    images?.grid ||
    images?.large;

  const row = (item: BangumiScheduleItem, index?: number) => {
    const { aired, text } =
      index === undefined
        ? { aired: false, text: undefined }
        : airedText(item, index, today);
    return (
      <Li
        key={item.id}
        className='ui-fa-w'
        thumb={<Pic src={cover(item)} />}
        name={known(item).title}
        sub={
          <span className={aired ? 'ui-ok' : undefined}>
            {item.episode !== undefined ? (
              <span className='ui-fa-nw'>
                第 <span className='ui-num'>{item.episode}</span> 集
              </span>
            ) : (
              item.scheduleLabel && <span>{item.scheduleLabel}</span>
            )}{' '}
            {text && <span className='ui-fa-nw'>{text}</span>}
          </span>
        }
        right={false}
        onClick={() => setOpened(item)}
      />
    );
  };

  const column = (entry: BangumiScheduleDay, index: number) => {
    // 舊版回應沒有照天分好
    const unknown =
      entry.unknown ?? data.unknown.filter(({ weekday }) => weekday === index);
    const slots = [
      ...entry.slots,
      ...(unknown.length ? [{ time: '時間不定', items: unknown }] : []),
    ];
    const total = slots.reduce((sum, { items }) => sum + items.length, 0);
    return (
      <section
        key={entry.en}
        className={index === day ? 'ui-fa-col ui-on' : 'ui-fa-col'}
      >
        <h2>
          {dayName(index, today)}
          <small className='ui-num'>{shortDate(entry.date)}</small>
          <small className='ui-num ui-only-m'>{total} 部</small>
        </h2>
        {total === 0 && <p className='ui-dim'>這天沒有</p>}
        {slots.map(({ time, items }) => (
          <div key={time} className='ui-fa-slot'>
            <b className='ui-num'>{time}</b>
            <div>{items.map((item) => row(item, index))}</div>
          </div>
        ))}
      </section>
    );
  };

  return (
    <>
      <div className='ui-fa-week'>{data.days.map(column)}</div>
      {data.online && data.online.length > 0 && (
        <Sec title='網路播出，沒有固定哪一天'>
          <div className='ui-fa-net'>
            {data.online.map((item) => row(item))}
          </div>
        </Sec>
      )}
      {opened && (
        <LazyPanelBoundary>
          <DetailPanel
            isOpen
            onClose={() => setOpened(null)}
            title={known(opened).title}
            poster={cover(opened)}
            doubanId={known(opened).id}
            bangumiId={known(opened).id}
            isBangumi={Boolean(known(opened).id)}
            type='tv'
            year={opened.air_date?.split('-')[0]}
            onPlay={() =>
              goPlay(router, playHref({ title: known(opened).title }))
            }
          />
        </LazyPanelBoundary>
      )}
    </>
  );
}
