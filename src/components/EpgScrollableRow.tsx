'use client';

import clsx from 'clsx';
import { CalendarClock, Check, ChevronDown, Unplug } from 'lucide-react';
import { useState } from 'react';

import {
  type Show,
  clock,
  minutes,
  played,
  showAt,
} from '@/app/live/channels';

import { Bar, Btn, Empty } from './ui';

const Num = ({ children }: { children: React.ReactNode }) => (
  <span className='ui-num'>{children}</span>
);

/** 節目表：播完的先收成一列，打開就看得到現在播什麼 */
export default function EpgScrollableRow({
  shows,
  now,
  loading,
  failed,
  onRetry,
}: {
  /** 照時間排好的節目 */
  shows: Show[];
  now: number;
  loading: boolean;
  /** 節目表讀不到（和「沒有節目表」不同） */
  failed: boolean;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);

  if (loading) {
    return (
      <div className='ui-list' role='status' aria-label='節目表讀取中'>
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className='ui-ep ui-pb-sh ui-sk'>
            <span className='ui-tx'>
              <i />
            </span>
          </div>
        ))}
      </div>
    );
  }
  if (failed) {
    return (
      <Empty
        icon={Unplug}
        title='讀不到節目表'
        acts={<Btn onClick={onRetry}>再試一次</Btn>}
      >
        直播還是可以看，只是不知道現在播什麼。
      </Empty>
    );
  }
  if (!shows.length) {
    return (
      <Empty icon={CalendarClock} title='這一台沒有節目表'>
        這個來源沒有給節目時間，直播還是可以看。
      </Empty>
    );
  }

  const current = showAt(shows, now);
  const done = shows.filter((show) => show.end <= now);
  return (
    <div className='ui-list'>
      {done.length > 0 && (
        <button
          type='button'
          className='ui-ep ui-fold'
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className='ui-n'>
            <Check className='ui-ic' aria-hidden />
          </span>
          <span className='ui-t'>
            已播完 <Num>{done.length}</Num> 個節目
          </span>
          <span className='ui-s'>
            {open ? '收起' : '展開'}
            <ChevronDown className='ui-ic' aria-hidden />
          </span>
        </button>
      )}
      {shows.map((show) => {
        const on = show === current;
        if (show.end <= now && !open) return null;
        return (
          <div
            key={show.start}
            className={clsx('ui-ep ui-pb-sh', on && 'ui-on')}
            aria-current={on || undefined}
          >
            <span className='ui-n ui-num'>{clock(show.start)}</span>
            <span className='ui-t'>
              {show.title}
              {on && <Bar value={played(show, now)} label='節目播到哪' />}
            </span>
            <span className='ui-s'>
              {on ? (
                <>
                  還有 <Num>{minutes(show.end - now)}</Num> 分鐘
                </>
              ) : show.end <= now ? (
                '播完了'
              ) : (
                <>
                  <Num>{minutes(show.end - show.start)}</Num> 分鐘
                </>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 這一台接下來四個節目（電腦的播放器下方） */
export function EpgStrip({ shows, now }: { shows: Show[]; now: number }) {
  return (
    <div className='ui-pb-tl'>
      {shows
        .filter((show) => show.end > now)
        .slice(0, 4)
        .map((show) => {
          const on = show.start <= now;
          return (
            <div key={show.start} className={on ? 'ui-on' : undefined}>
              <small className='ui-num'>{on ? '現在' : clock(show.start)}</small>
              <b>{show.title}</b>
              {on ? (
                <Bar value={played(show, now)} label='節目播到哪' />
              ) : (
                <small>
                  <Num>{minutes(show.end - show.start)}</Num> 分鐘
                </small>
              )}
            </div>
          );
        })}
    </div>
  );
}
