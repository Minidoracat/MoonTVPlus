'use client';

import clsx from 'clsx';
import { Check } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { SearchResult } from '@/lib/types';

import { Bar, Pic } from '@/components/ui';

import type { DanmakuLook } from './TVDanmaku';
import { getTVEpisodeName } from './utils';
import { focusTV, useTVKeys } from '../keys';
import { TVChip, TVKeyHint, TVPane } from '../ui';

export type TVPlayerTab = 'episodes' | 'source' | 'settings' | 'about';

const TABS: Array<{ id: TVPlayerTab; label: string }> = [
  { id: 'episodes', label: '選集' },
  { id: 'source', label: '換來源' },
  { id: 'settings', label: '設定' },
  { id: 'about', label: '介紹' },
];

/** 打開面板先停在哪：換來源停在第一個別的來源，其他照 data-tv-first */
const START: Partial<Record<TVPlayerTab, string>> = {
  source: '.ui-tv-srcs .ui-tv-li:not(.ui-on)',
  about: '.ui-tv-tabs .ui-on',
};

/** 播放時右邊那一欄：選集、換來源、設定、介紹 */
export function TVPlayerPane({
  tab,
  movie,
  onTab,
  onClose,
  children,
}: {
  tab: TVPlayerTab;
  /** 只有一集：沒有「選集」 */
  movie: boolean;
  onTab: (tab: TVPlayerTab) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const tabs = movie ? TABS.slice(1) : TABS;
  const at = tabs.findIndex(({ id }) => id === tab);

  useEffect(() => {
    const pane = row.current?.parentElement;
    const start =
      pane?.querySelector<HTMLElement>(START[tab] ?? '[data-tv-first]') ??
      pane?.querySelector<HTMLElement>('[data-tv-first], .ui-on');
    if (start) focusTV(start);
    // 只有剛打開時要停好位置，換分頁時焦點留在分頁上
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useTVKeys((key) => {
    if (!row.current?.contains(document.activeElement)) return false;
    if (tab === 'about' && (key === 'up' || key === 'down')) {
      row.current.parentElement
        ?.querySelector('.ui-tv-desc')
        ?.scrollBy({ top: key === 'up' ? -200 : 200, behavior: 'smooth' });
      return true;
    }
    // 在分頁上按左右就直接換過去；其他分頁不能停，從下面按上來才不會換掉
    const step = { left: -1, right: 1 }[key];
    if (!step) return false;
    const next = tabs[at + step];
    if (next) {
      onTab(next.id);
      (row.current.children[at + step] as HTMLElement).focus();
    }
    return true;
  });

  return (
    <TVPane title={tabs[at].label} hideTitle onClose={onClose}>
      <div ref={row} className='ui-tv-tabs' data-tv-row>
        {tabs.map(({ id, label }) => (
          <TVChip
            key={id}
            on={id === tab}
            data-tv-skip={id === tab ? undefined : ''}
            onClick={() => onTab(id)}
          >
            {label}
          </TVChip>
        ))}
      </div>
      {children}
    </TVPane>
  );
}

const PAGE = 30;

/** 選集。每 30 集一段 */
export function TVEpisodes({
  detail,
  now,
  seen,
  progress,
  onPick,
}: {
  detail: SearchResult;
  /** 現在播的，從 0 開始 */
  now: number;
  /** 看到第幾集之前，那些都算看完 */
  seen: number;
  /** 0 到 1 */
  progress: number;
  onPick: (index: number) => void;
}) {
  const total = detail.episodes.length;
  const [page, setPage] = useState(Math.floor(now / PAGE));
  useEffect(() => setPage(Math.floor(now / PAGE)), [now]);

  return (
    <>
      {total > PAGE && (
        <div className='ui-tv-segs' data-tv-row>
          {Array.from({ length: Math.ceil(total / PAGE) }, (_, at) => (
            <TVChip key={at} on={at === page} onClick={() => setPage(at)}>
              <span className='ui-num'>
                {at * PAGE + 1}-{Math.min(total, (at + 1) * PAGE)}
              </span>
            </TVChip>
          ))}
        </div>
      )}
      <div className='ui-tv-list' key={page}>
        {detail.episodes.slice(page * PAGE, (page + 1) * PAGE).map((_, at) => {
          const index = page * PAGE + at;
          const on = index === now;
          const done = !on && index < seen;
          return (
            <button
              key={index}
              type='button'
              className={clsx('ui-tv-li', on && 'ui-on', done && 'ui-seen')}
              aria-current={on || undefined}
              data-tv-first={on || undefined}
              onClick={() => onPick(index)}
            >
              <span className='ui-num ui-tv-no'>{index + 1}</span>
              <b>
                {getTVEpisodeName(detail.episodes_titles?.[index], index) ||
                  `第 ${index + 1} 集`}
              </b>
              {done && (
                <small>
                  <Check className='ui-ic' aria-hidden />
                  看完了
                </small>
              )}
              {on && <Bar value={progress} label='這一集看到哪裡' />}
            </button>
          );
        })}
      </div>
      <p className='ui-tv-keys'>
        <TVKeyHint name='確定'>播這一集</TVKeyHint>
        <TVKeyHint name='數字鍵'>跳到那一集</TVKeyHint>
        <TVKeyHint name='返回'>關掉這欄</TVKeyHint>
      </p>
    </>
  );
}

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/** 一格一格調的設定 */
const STEPS: Array<{
  field: keyof DanmakuLook;
  label: string;
  less: string;
  more: string;
  min: number;
  max: number;
  step: number;
  percent: boolean;
}> = [
  {
    field: 'fontSize',
    label: '彈幕大小',
    less: '小一點',
    more: '大一點',
    min: 20,
    max: 46,
    step: 2,
    percent: false,
  },
  {
    field: 'displayArea',
    label: '彈幕範圍',
    less: '少一點',
    more: '多一點',
    min: 24,
    max: 72,
    step: 6,
    percent: true,
  },
  {
    field: 'opacity',
    label: '彈幕深淺',
    less: '淡一點',
    more: '深一點',
    min: 25,
    max: 100,
    step: 5,
    percent: true,
  },
];

function TVSwitch({
  label,
  note,
  on,
  onClick,
}: {
  label: string;
  note?: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={on}
      aria-label={label}
      className='ui-tv-set'
      onClick={onClick}
    >
      <b>{label}</b>
      {note && <small>{note}</small>}
      <span className={clsx('ui-tv-sw', on && 'ui-on')}>
        <em>{on ? '開' : '關'}</em>
        <i />
      </span>
    </button>
  );
}

export function TVPlayerSettings({
  rate,
  onRate,
  danmaku,
  danmakuNote,
  onDanmaku,
  look,
  onLook,
  skipAds,
  onSkipAds,
  muted,
  onMuted,
  full,
  onFull,
}: {
  rate: number;
  onRate: (rate: number) => void;
  danmaku: boolean;
  /** 開著但沒有字的原因 */
  danmakuNote?: string;
  onDanmaku: () => void;
  look: DanmakuLook;
  onLook: (look: DanmakuLook) => void;
  skipAds: boolean;
  onSkipAds: () => void;
  muted: boolean;
  onMuted: () => void;
  full: boolean;
  onFull: () => void;
}) {
  return (
    <>
      <div className='ui-tv-sets'>
        <div className='ui-tv-set ui-col'>
          <b>播放速度</b>
          <span className='ui-tv-sps' role='radiogroup' aria-label='播放速度'>
            {RATES.map((value) => (
              <button
                key={value}
                type='button'
                role='radio'
                aria-checked={value === rate}
                data-tv-first={value === rate || undefined}
                className={clsx(
                  'ui-tv-chip ui-tv-sp',
                  value === rate && 'ui-on'
                )}
                onClick={() => onRate(value)}
              >
                <Check className='ui-ic' aria-hidden />
                <span className='ui-num'>{value} 倍</span>
              </button>
            ))}
          </span>
        </div>
        <TVSwitch
          label='彈幕'
          note={danmakuNote}
          on={danmaku}
          onClick={onDanmaku}
        />
        {STEPS.map(({ field, label, less, more, min, max, step, percent }) => {
          const scale = field === 'opacity' ? 100 : 1;
          const value = Math.round(look[field] * scale);
          const move = (next: number) =>
            onLook({
              ...look,
              [field]: Math.max(min, Math.min(max, next)) / scale,
            });
          return (
            <div key={field} className='ui-tv-set'>
              <b>{label}</b>
              <span className='ui-tv-step' data-tv-row>
                <button
                  type='button'
                  className='ui-tv-chip'
                  onClick={() => move(value - step)}
                >
                  {less}
                </button>
                <span className='ui-num' role='status'>
                  {value}
                  {percent && '%'}
                </span>
                <button
                  type='button'
                  className='ui-tv-chip'
                  onClick={() => move(value + step)}
                >
                  {more}
                </button>
              </span>
            </div>
          );
        })}
        <TVSwitch label='跳過廣告' on={skipAds} onClick={onSkipAds} />
        <TVSwitch label='靜音' on={muted} onClick={onMuted} />
        <TVSwitch label='全螢幕' on={full} onClick={onFull} />
      </div>
      <p className='ui-tv-keys'>
        <TVKeyHint name='上下左右'>選項目</TVKeyHint>
        <TVKeyHint name='確定'>改這一項</TVKeyHint>
        <TVKeyHint name='返回'>關掉這欄</TVKeyHint>
      </p>
    </>
  );
}

export function TVPlayerAbout({
  detail,
  now,
  movie,
}: {
  detail: SearchResult;
  now: number;
  movie: boolean;
}) {
  const [long, setLong] = useState(false);
  const name = getTVEpisodeName(detail.episodes_titles?.[now], now);
  const text = detail.desc
    ?.replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (
    <>
      <div className='ui-tv-ab'>
        <Pic src={detail.poster} />
        <div>
          <h2>{detail.title}</h2>
          {!movie && (
            <p>
              第 <span className='ui-num'>{now + 1}</span> 集
              {name && '　' + name}
            </p>
          )}
          <p>
            {[detail.type_name || detail.class, detail.year]
              .filter((part) => part && part !== 'unknown')
              .join('　')}
          </p>
          {!movie && (
            <p>
              全 <span className='ui-num'>{detail.episodes.length}</span> 集
            </p>
          )}
          <p>目前用{detail.source_name || detail.source}</p>
        </div>
      </div>
      <p
        className='ui-tv-desc'
        ref={(el) => {
          if (el) setLong(el.scrollHeight > el.clientHeight + 4);
        }}
      >
        {text || '這個來源沒有寫簡介'}
      </p>
      <p className='ui-tv-keys'>
        <TVKeyHint name='左右'>看其他分頁</TVKeyHint>
        {long && <TVKeyHint name='上下'>看完簡介</TVKeyHint>}
        <TVKeyHint name='返回'>關掉這欄</TVKeyHint>
      </p>
    </>
  );
}
