import clsx from 'clsx';
import { Check, RotateCw } from 'lucide-react';
import { useRef, useState } from 'react';

import type { PlayRecord } from '@/lib/db.client';
import { daysUntil, dayText } from '@/lib/film';
import { recordProgress } from '@/lib/play-link';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';

import {
  Act,
  Bar,
  Btn,
  Chip,
  Note,
  Pic,
  ScrollRow,
  Sec,
  Skel,
  useFade,
} from '@/components/ui';

import { seasonText } from './season';
import type { Episode, SeasonsState } from './useTmdb';

/** 集數太多時先放目前附近這幾集 */
const NEAR = 12;
const MANY = 24;

const Names = ({ no, name }: { no: number; name: string }) => (
  <b>
    {!name || /^(第\s*\d+\s*集|episode\s*\d+)$/i.test(name) ? (
      <>
        第 <span className='ui-num'>{no}</span> 集
      </>
    ) : (
      <>
        <span className='ui-num'>{no}</span>
        {'　'}
        {name}
      </>
    )}
  </b>
);

function EpisodeCard({
  episode,
  state,
  progress,
  href,
  missing,
  fold,
  onGo,
}: {
  episode: Episode;
  state: 'on' | 'seen' | '';
  progress: PlayRecord | undefined;
  href?: string;
  /** 資料站有這一集，但來源還沒放上來 */
  missing: boolean;
  /** 看過的在手機收進「都看完了」 */
  fold: boolean;
  onGo?: (href: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { episode_number: no, name, overview, still_path } = episode;
  const airs = (daysUntil(episode.air_date ?? '') ?? 0) > 0;
  let note = dayText(episode.air_date ?? '');
  if (airs) note += '播出';
  else if (missing) note = '來源還沒有這一集';
  if (state === 'seen') note = '看完了';
  if (state === 'on') {
    note = progress
      ? `看到 ${Math.max(1, Math.floor(progress.play_time / 60))} 分`
      : '正在看';
  }
  const face = (
    <>
      <Pic
        kind='b'
        src={still_path ? getTMDBImageUrl(still_path, 'w300') : undefined}
      />
      {state === 'on' && progress && (
        <Bar value={recordProgress(progress).progress} label='這一集的進度' />
      )}
      <Names no={no} name={name} />
      {note && <small className='ui-num'>{note}</small>}
    </>
  );
  return (
    <div
      className={clsx(
        'ui-rc ui-fa-ep',
        state === 'on' && 'ui-on',
        fold && 'ui-only-d'
      )}
    >
      {href && !airs && !missing ? (
        <Act
          className='ui-fa-ek'
          href={href}
          onClick={(event) => {
            // Ctrl、⌘ 加點擊照瀏覽器的習慣開新分頁
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            onGo?.(href);
          }}
          aria-current={state === 'on' || undefined}
        >
          {face}
        </Act>
      ) : (
        <div aria-current={state === 'on' || undefined}>{face}</div>
      )}
      {overview && (
        <button
          type='button'
          className='ui-fa-et'
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className='ui-fa-ds'>{overview}</span>
        </button>
      )}
    </div>
  );
}

/** 季與集。current 只在這部片本來那一季標；linkTo 沒給就只能看不能播 */
export default function Episodes({
  state,
  home,
  current,
  record,
  available,
  linkTo,
  onGo,
}: {
  state: SeasonsState;
  home: number;
  current?: number;
  record?: PlayRecord;
  /** 本來那一季，點下去要播的來源現在有幾集；0 是不知道 */
  available: number;
  linkTo?: (season: number, episode: number) => string | undefined;
  /** 去播點到的那一集 */
  onGo?: (href: string) => void;
}) {
  const { seasons, selected, pick, episodes, failed, retry } = state;
  const [whole, setWhole] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useFade(row);

  const season = seasons?.find((item) => item.season_number === selected);
  let shown = episodes ?? [];
  // 有的來源把好幾季連著編號，這一季沒有那一集就不標
  const now =
    selected === home && shown.some((item) => item.episode_number === current)
      ? current
      : undefined;
  const many = shown.length > MANY && !whole;
  if (many) {
    const at = shown.findIndex((item) => item.episode_number === now);
    const start = Math.max(0, Math.min(at - 3, shown.length - NEAR));
    shown = shown.slice(start, start + NEAR);
  }
  const seen = now ? now - 1 : 0;
  const fold = seen > 0 && !whole;

  let body = <Skel rail kind='b' count={4} />;
  if (failed) {
    body = (
      <Note
        kind='bad'
        title='集數載不出來'
        acts={
          <Btn sm icon={RotateCw} onClick={retry}>
            再試一次
          </Btn>
        }
      >
        TMDB 現在連不上，影片還是可以播。
      </Note>
    );
  } else if (episodes && !episodes.length) {
    body = <p className='ui-dim'>這一季還沒有公布集數。</p>;
  } else if (episodes) {
    body = (
      <>
        <div ref={row} className='ui-fa-eps'>
          {fold && (
            <button
              type='button'
              className='ui-fa-old ui-only-m'
              aria-expanded={false}
              onClick={() => setWhole(true)}
            >
              <Check className='ui-ic' aria-hidden />
              <b className='ui-num'>第 {seen === 1 ? 1 : `1–${seen}`} 集</b>
              <small>{seen === 1 ? '看完了' : '都看完了'}</small>
            </button>
          )}
          {shown.map((episode) => {
            const no = episode.episode_number;
            let mark: 'on' | 'seen' | '' = '';
            if (no === now) mark = 'on';
            else if (no <= seen) mark = 'seen';
            return (
              <EpisodeCard
                key={no}
                episode={episode}
                state={mark}
                progress={record?.index === no ? record : undefined}
                href={linkTo?.(selected as number, no)}
                missing={
                  !!linkTo &&
                  selected === home &&
                  available > 0 &&
                  no > available
                }
                fold={fold && mark === 'seen'}
                onGo={onGo}
              />
            );
          })}
        </div>
        {many && (
          <Btn className='ui-fa-wide' onClick={() => setWhole(true)}>
            看全部 {episodes.length} 集
          </Btn>
        )}
      </>
    );
  }

  return (
    <Sec title='季與集'>
      {seasons && seasons.length > 1 && (
        <ScrollRow className='ui-fa-se' role='group' aria-label='選第幾季'>
          {seasons.map((item) => (
            <Chip
              key={item.season_number}
              on={item.season_number === selected}
              onClick={() => {
                pick(item.season_number);
                setWhole(false);
              }}
            >
              <span className='ui-num'>{seasonText(item)}</span>
            </Chip>
          ))}
        </ScrollRow>
      )}
      {season && selected !== home && season.overview && (
        <p className='ui-fa-sn'>
          {season.air_date && (
            <span className='ui-num'>
              {dayText(season.air_date, true)}首播{'　'}
            </span>
          )}
          {season.overview}
        </p>
      )}
      {body}
    </Sec>
  );
}
