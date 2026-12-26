/* eslint-disable no-console */
'use client';

import { CloudOff, RefreshCw } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { AnimeScheduleDataSource } from '@/lib/admin.types';
import {
  type BangumiTitleIndex,
  findBangumiTitleMatch,
  GetAniListScheduleData,
  indexBangumiTitles,
} from '@/lib/anilist-schedule.client';
import { resolveAnimeScheduleDataSourceSetting } from '@/lib/anime-schedule-source';
import {
  type BangumiName,
  type BangumiScheduleData,
  type BangumiScheduleItem,
  bangumiNow,
  GetBangumiCalendarData,
  GetBangumiNames,
  GetBangumiScheduleData,
} from '@/lib/bangumi.client';
import { goPlay, playHref } from '@/lib/play-link';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import { Btn, Empty, Li, Pic, Sec, Skel } from '@/components/ui';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'));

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
      GetBangumiCalendarData()
        .then(indexBangumiTitles, (): BangumiTitleIndex => new Map())
        .then((index) => alive && setTitles(index));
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

/** 一天的時刻表，照時間排；沒有時間的放最後 */
const rowsOf = ({ days, unknown }: BangumiScheduleData, day: number) => {
  const { slots, unknown: untimed } = days[day];
  // 舊版回應沒有照天分好
  const rest = untimed ?? unknown.filter(({ weekday }) => weekday === day);
  const timed: { time?: string; items: BangumiScheduleItem[] }[] = slots;
  return [...timed, { items: rest }].flatMap(({ time, items }) =>
    items.map((item) => ({ item, time }))
  );
};

/** 有假名、或一個漢字都沒有的，才要另外找中文名 */
const isForeign = (name: string) =>
  /[\u3040-\u30ff]/.test(name) || !/[\u4e00-\u9fff]/.test(name);

/** 同名但不同年的是兩部 */
const filmKey = ({ name, air_date }: BangumiScheduleItem) =>
  `${name}|${air_date ?? ''}`;

/** 播了沒。只知道哪天、不知道幾點的，當天不寫 */
const airedText = (
  item: BangumiScheduleItem,
  day: number,
  today: number,
  time?: string
) => {
  let aired: boolean | undefined = day < today;
  if (item.airingAt !== undefined) aired = item.airingAt * 1000 <= Date.now();
  else if (day === today) {
    aired = undefined;
    if (time) {
      const [hour, minute] = time.split(':').map(Number);
      const now = bangumiNow();
      aired =
        hour * 60 + minute <= now.getUTCHours() * 60 + now.getUTCMinutes();
    }
  }
  return { aired, text: { true: '已播出', false: '還沒播' }[String(aired)] };
};

/** 動漫時刻表：選哪一天就看那一天 */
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
  const [names, setNames] = useState<Record<string, BangumiName>>({});
  // 正在問和問到了的，不再問
  const asked = useRef(new Set<string>());
  // 打開時就定下來；之後才查到中文名，不能把看到一半的詳情重開
  const [opened, setOpened] = useState<{
    title: string;
    id?: number;
    year?: string;
    poster?: string;
    adult?: boolean;
  } | null>(null);

  // 本季番組表對不到的日文片名，只問正在看的這一天；問不到就留原名
  useEffect(() => {
    if (!week || !titles) return;
    const films = rowsOf(week.data, day)
      .map(({ item }) => item)
      .filter(
        (item) =>
          isForeign(item.name_cn || item.name) &&
          !findBangumiTitleMatch(item, titles)?.name_cn &&
          !asked.current.has(filmKey(item))
      );
    if (!films.length) return;
    films.forEach((film) => asked.current.add(filmKey(film)));
    GetBangumiNames(
      films.map(({ name, air_date }) => ({
        title: name,
        year: Number(air_date?.slice(0, 4)) || undefined,
      }))
    )
      .catch((error): (BangumiName | null)[] => {
        console.warn('查不到中文片名:', error);
        return [];
      })
      .then((found) => {
        const got: Record<string, BangumiName> = {};
        films.forEach((film, index) => {
          const name = found[index];
          if (name) got[filmKey(film)] = name;
          // 沒問到的，下次看這一天再問；真的沒有中文名的，站上記得，不會一直去煩 Bangumi
          else asked.current.delete(filmKey(film));
        });
        setNames((old) => ({ ...old, ...got }));
      });
  }, [day, titles, week]);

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
    const found = names[filmKey(item)];
    return {
      title: item.name_cn || match?.name_cn || found?.name_cn || item.name,
      id: source === 'bangumi' ? Number(item.id) : match?.id ?? found?.id,
    };
  };
  const cover = ({ images }: BangumiScheduleItem) =>
    images?.common ||
    images?.medium ||
    images?.small ||
    images?.grid ||
    images?.large;

  const row = (
    item: BangumiScheduleItem,
    /** 網路播出、沒有固定哪一天的不給 */
    onAir?: { time: string; aired?: boolean; text?: string }
  ) => (
    <Li
      key={item.id}
      className='ui-fa-w'
      thumb={
        <>
          {onAir && <b className='ui-num ui-fa-tm'>{onAir.time}</b>}
          <Pic src={cover(item)} />
        </>
      }
      name={known(item).title}
      sub={
        <span className={onAir?.aired ? 'ui-ok' : undefined}>
          {item.episode !== undefined ? (
            <span className='ui-fa-nw'>
              第{' '}
              <span className='ui-num'>
                {[item.episode, item.lastEpisode]
                  .filter((no) => no !== undefined)
                  .join('–')}
              </span>{' '}
              集
            </span>
          ) : (
            item.scheduleLabel && <span>{item.scheduleLabel}</span>
          )}{' '}
          {onAir?.text && <span className='ui-fa-nw'>{onAir.text}</span>}
        </span>
      }
      right={false}
      onClick={() =>
        setOpened({
          ...known(item),
          year: item.air_date?.split('-')[0],
          // 清單的小圖放大會糊
          poster: item.images?.large || cover(item),
          adult: item.adult,
        })
      }
    />
  );

  const rows = rowsOf(data, day);
  return (
    <>
      <section className='ui-fa-wk'>
        <h2>
          {dayName(day, today)}
          <small className='ui-num'>{shortDate(data.days[day].date)}</small>
          <small className='ui-num'>{rows.length} 部</small>
        </h2>
        <p className='ui-dim'>
          {rows.length
            ? '時間是台灣時間，播完通常要晚一點才看得到。'
            : '這天沒有'}
        </p>
        <div className='ui-fa-ws'>
          {rows.map(({ item, time }) =>
            row(item, {
              ...airedText(item, day, today, time),
              time: time ?? '時間不定',
            })
          )}
        </div>
      </section>
      {data.online && data.online.length > 0 && (
        <Sec title='網路播出，沒有固定哪一天'>
          <div className='ui-fa-ws'>{data.online.map((item) => row(item))}</div>
        </Sec>
      )}
      {opened && (
        <LazyPanelBoundary>
          <DetailPanel
            isOpen
            onClose={() => setOpened(null)}
            title={opened.title}
            year={opened.year}
            poster={opened.poster}
            doubanId={opened.id}
            bangumiId={opened.id}
            isBangumi={Boolean(opened.id)}
            isAnime
            isAdult={opened.adult}
            type='tv'
            onPlay={() =>
              goPlay(
                router,
                playHref({ title: opened.title, year: opened.year })
              )
            }
          />
        </LazyPanelBoundary>
      )}
    </>
  );
}
