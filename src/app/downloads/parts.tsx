'use client';

import { type LucideIcon, ChevronDown, Ellipsis, RotateCw } from 'lucide-react';
import { type ReactNode, useMemo, useRef } from 'react';

import {
  type Samples,
  clockText,
  dayText,
  leftText,
  secondsLeft,
} from '@/lib/downloads';
import { playHref, recordTarget } from '@/lib/play-link';
import { isSpecialSourceKey } from '@/lib/special-source.client';
import {
  type SavedFavorite,
  type SavedRecord,
  useFavorites,
  usePlayRecords,
} from '@/hooks/useMine';

import { Bar, Btn, Note, Pic } from '@/components/ui';

/** 數字用等寬的，百分比和時間在跳時旁邊的字才不會跟著抖 */
export const nums = (text: string) =>
  text.split(/(\d[\d:.]*)/).map((part, index) =>
    index % 2 ? (
      <span key={index} className='ui-num'>
        {part}
      </span>
    ) : (
      part
    )
  );

/** 小字裡的幾件事用全形空白隔開，沒有的那幾件略過 */
export const joined = (...parts: (string | number | false | undefined)[]) =>
  parts.filter(Boolean).join('　');

export const whenText = (time: number) => `${dayText(time)} ${clockText(time)}`;

interface Episode {
  source: string;
  videoId: string;
  episodeIndex: number;
}

export type Shelf = Map<string, SavedRecord | SavedFavorite>;

/** 下載只存了片名；封面、來源名稱、是不是電影從看過的和收藏的找 */
export const useShelf = () => {
  const records = usePlayRecords();
  const favorites = useFavorites();
  return useMemo(() => {
    const saved: Shelf = new Map();
    favorites?.forEach((item) => saved.set(item.key, item));
    records?.forEach((item) => saved.set(item.key, item));
    return saved;
  }, [records, favorites]);
};

/** 一律走一般播放頁：只有它會用下載好的檔案。episode 從 1 開始 */
export const playLink = (
  { source, videoId, episodeIndex }: Episode,
  title: string,
  shelf: Shelf
) => {
  const key = `${source}+${videoId}`;
  const saved = shelf.get(key);
  const target =
    saved && 'play_time' in saved
      ? { ...recordTarget(key, saved), isDuanju: false }
      : { source, id: videoId, title };
  // playHref 只在特殊來源的頁面裡才會加，少了它播放頁拿不到這個來源
  const special = isSpecialSourceKey(source) ? '&special=1' : '';
  return `${playHref(target)}&episode=${episodeIndex + 1}${special}`;
};

/** 「還要 4 分鐘」；沒在下載或還估不出來是空字串 */
export const useLeft = () => {
  const samples = useRef<Samples>(new Map());
  return (id: string, running: boolean, got: number, total: number) => {
    if (running) return leftText(secondsLeft(samples.current, id, got, total));
    samples.current.delete(id);
    return '';
  };
};

/** 正在下載的一列。按左邊整塊和「更多」一樣 */
export function DoingRow({
  name,
  cover,
  episode,
  state,
  bad,
  progress,
  act,
  onMore,
}: {
  name: string;
  cover?: string;
  /** 第 9 集；電影是空的 */
  episode: string;
  state: string;
  bad?: boolean;
  progress: number;
  /** 現在用得到的那一個動作 */
  act?: { text: string; icon: LucideIcon; onClick: () => void };
  onMore: () => void;
}) {
  const label = `${name}${episode && ` ${episode}`}`;
  return (
    <div className='ui-fb-r'>
      <button
        type='button'
        className='ui-fb-m'
        aria-label={`${label}，${state}，看更多`}
        onClick={onMore}
      >
        <Pic src={cover} kind='b' />
        <span className='ui-tx'>
          <b>{name}</b>
          {episode && <small>{nums(episode)}</small>}
          <small>
            {bad ? (
              <span className='ui-bad-t'>{nums(state)}</span>
            ) : (
              nums(state)
            )}
          </small>
          <Bar value={progress} label='下載進度' />
        </span>
      </button>
      <div className='ui-fb-a'>
        {act && (
          <Btn
            kind='q'
            icon={act.icon}
            className='ui-fb-v'
            aria-label={`${act.text}${label}`}
            onClick={act.onClick}
          >
            {act.text}
          </Btn>
        )}
        <Btn
          kind='q'
          icon={Ellipsis}
          className='ui-fb-v'
          aria-label={`更多，${label}`}
          onClick={onMore}
        >
          更多
        </Btn>
      </div>
    </div>
  );
}

/** 下載好的一部，打開看有哪幾集 */
export function VideoFold({
  name,
  sub,
  cover,
  open,
  check,
  children,
}: {
  name: string;
  sub: string;
  cover?: string;
  open: boolean;
  /** 整理時，勾選整部的格子 */
  check?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className='ui-fold' open={open}>
      <summary>
        {check}
        <Pic src={cover} kind='b' />
        <span className='ui-li-t'>
          <b>{name}</b>
          <small>{nums(sub)}</small>
        </span>
        <ChevronDown className='ui-ic' aria-hidden />
      </summary>
      <div className='ui-fold-b'>{children}</div>
    </details>
  );
}

/** 讀取中的灰底，長得和下面的清單一樣 */
export function Waiting() {
  return (
    <div className='ui-fb-2' role='status' aria-label='載入中'>
      {[0, 1].map((column) => (
        <div key={column} className='ui-fb-l ui-one ui-two'>
          {[0, 1, 2].map((row) => (
            <div key={row} className='ui-fb-r ui-sk'>
              <span className='ui-fb-m'>
                <span className='ui-im ui-b' />
                <span className='ui-tx'>
                  <i />
                  <i />
                </span>
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function LoadFailed({
  title,
  onRetry,
  children,
}: {
  title: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <Note
      kind='bad'
      title={title}
      acts={
        <Btn icon={RotateCw} onClick={onRetry}>
          再試一次
        </Btn>
      }
    >
      {children}
    </Note>
  );
}
