'use client';

import { ArrowDownUp, EyeOff, Settings } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';

import { isEpisodeHiddenByFilter } from '@/lib/episode-filter';
import {
  type Watched,
  episodeLabel,
  groupEpisodes,
  leadingDone,
} from '@/lib/play-panel';
import type { EpisodeFilterConfig } from '@/lib/types';

import EpisodeCells, { type EpisodeCell } from '@/components/EpisodeCells';
import { Btn, Empty, EpFold, Li, List, Sel } from '@/components/ui';

interface EpisodeListProps {
  total: number;
  /** 來源給的標題 */
  titles: string[];
  /** 找到的集名，沒有就是空字串 */
  names?: (string | undefined)[];
  /** 第幾集，從 1 開始 */
  current: number;
  /** 目前的來源播不了，這集不是「播放中」 */
  failed?: boolean;
  watched: Map<number, Watched>;
  filter?: EpisodeFilterConfig;
  perPage: number;
  list: boolean;
  /** 集名改寫原本的檔名 */
  rawNames: boolean;
  /** 不給就不放「選集設定」（房員） */
  onSettings?: () => void;
  onPick: (episode: number) => void;
}

/** 選集。播放進度每秒在動，所以包 memo：傳進來的東西沒變就不重畫 */
export default memo(function EpisodeList({
  total,
  titles,
  names,
  current,
  failed,
  watched,
  filter,
  perPage,
  list,
  rawNames,
  onSettings,
  onPick,
}: EpisodeListProps) {
  const groups = useMemo(
    () => groupEpisodes(titles, total, perPage),
    [titles, total, perPage]
  );
  const [page, setPage] = useState(0);
  const [descending, setDescending] = useState(false);
  const [unfolded, setUnfolded] = useState(false);

  // 換集、換來源後回到目前那集所在的那一段
  useEffect(() => {
    const index = groups.findIndex((group) => group.episodes.includes(current));
    if (index >= 0) setPage(index);
  }, [groups, current]);

  // 收成一列時要寫數字；標題抓不出數字就用第幾個
  const numberOf = (episode: number) =>
    Number(episodeLabel(titles[episode - 1], episode)) || episode;

  const group = groups[Math.min(page, groups.length - 1)];
  const { cells, folded, hidden } = useMemo(() => {
    const all = group?.episodes ?? [];
    const shown = all.filter((episode) => {
      const title = titles[episode - 1];
      return !title || !filter || !isEpisodeHiddenByFilter(title, filter);
    });
    const done =
      list && !unfolded
        ? leadingDone(shown, current, (n) => !!watched.get(n)?.done)
        : 0;
    const rows = shown.slice(done).map((episode): EpisodeCell => {
      const title = titles[episode - 1];
      const record = watched.get(episode);
      const no = episodeLabel(title, episode);
      const known = names?.[episode - 1]?.trim();
      return {
        id: episode,
        no,
        // 預告、花絮沒有集號，原本的標題要留著才認得出來
        name:
          (rawNames && title) ||
          (/^\d/.test(no)
            ? known || `第 ${no} 集`
            : [known, no].filter(Boolean).join('　')),
        state: record?.text,
        seen: !!record,
        on: episode === current,
      };
    });
    return {
      cells: descending ? rows.reverse() : rows,
      folded: shown.slice(0, done),
      hidden: all.length - shown.length,
    };
  }, [
    group,
    titles,
    names,
    current,
    watched,
    filter,
    list,
    rawNames,
    unfolded,
    descending,
  ]);

  return (
    <>
      <div className='ui-row'>
        <span className='ui-dim'>
          全 <span className='ui-num'>{total}</span> 集
          {hidden > 0 && (
            <>
              {'　'}藏起 <span className='ui-num'>{hidden}</span> 集
            </>
          )}
        </span>
        <span className='ui-sp' />
        <Btn
          kind='q'
          icon={ArrowDownUp}
          onClick={() => setDescending(!descending)}
        >
          {descending ? '最後一集在前' : '第 1 集在前'}
        </Btn>
      </div>
      {groups.length > 1 && (
        <div className='ui-row'>
          <Sel
            label='集數'
            value={String(page)}
            options={groups.map(({ label }, index) => ({
              value: String(index),
              label,
            }))}
            onChange={(value) => {
              setPage(Number(value));
              setUnfolded(false);
            }}
          />
        </div>
      )}
      {cells.length > 0 ? (
        <EpisodeCells
          key={page}
          cells={cells}
          list={list}
          wrap={rawNames}
          onText={failed ? '連不上' : undefined}
          onPick={onPick}
          foldLast={descending}
          fold={
            folded.length > 0 && (
              <EpFold
                from={numberOf(folded[0])}
                to={numberOf(folded[folded.length - 1])}
                onOpen={() => setUnfolded(true)}
              />
            )
          }
        />
      ) : (
        <Empty
          icon={EyeOff}
          title='這一段都被藏起來了'
          acts={
            onSettings && (
              <Btn icon={Settings} onClick={onSettings}>
                改選集設定
              </Btn>
            )
          }
        >
          「不想看到的集數」的規則蓋到了這裡的每一集。
        </Empty>
      )}
      {onSettings && (
        <List>
          <Li
            icon={Settings}
            name='選集設定'
            sub={`${list ? '換成格子' : '改排列方式'}、隱藏預告、修正集名`}
            onClick={onSettings}
          />
        </List>
      )}
    </>
  );
});
