'use client';

import { Check, ChevronDown } from 'lucide-react';
import { type MouseEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { MangaChapter } from '@/lib/manga.types';
import {
  isMangaVolumeChapter,
  parseMangaChapterName,
} from '@/lib/manga-reader';

import { Act, Badge, Bar, Btn } from '@/components/ui';

/** 上千話一次全畫會卡，先畫這麼多，其餘按了再畫 */
const BATCH = 120;

/** 今年的只寫月日；來源沒給就是空字串 */
export const formatChapterDate = (value: number | undefined) => {
  if (!value || value < 0) return '';
  const date = new Date(value > 1_000_000_000_000 ? value : value * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const day = [date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
  return date.getFullYear() === new Date().getFullYear()
    ? day
    : `${date.getFullYear()}-${day}`;
};

/** 章節清單（介紹頁與閱讀器共用）。chapters 由舊到新，話或單行本其中一種 */
export default function MangaChapterList({
  chapters,
  newestFirst,
  current,
  newCount = 0,
  startAtCurrent = false,
  hrefFor,
  onPick,
}: {
  chapters: MangaChapter[];
  newestFirst: boolean;
  /** 上次讀到的那話；page 從 0 起算 */
  current: { id: string; page: number; pageCount: number } | null;
  /** 最後面幾話是新的 */
  newCount?: number;
  /** 閱讀器面板用：目前這話不在第一批時，改從它附近畫起，打開才捲得到 */
  startAtCurrent?: boolean;
  hrefFor: (chapter: MangaChapter) => string;
  onPick?: (event: MouseEvent<HTMLElement>, chapter: MangaChapter) => void;
}) {
  const [unfolded, setUnfolded] = useState(false);
  /** 按「再看」多畫的話數 */
  const [more, setMore] = useState({ above: 0, below: 0 });
  const listRef = useRef<HTMLDivElement>(null);

  const currentIndex = chapters.findIndex(
    (chapter) => chapter.id === current?.id
  );
  const readCount = !unfolded && currentIndex > 1 ? currentIndex : 0;
  const rows = chapters.slice(readCount);
  if (newestFirst) rows.reverse();
  const at = startAtCurrent
    ? rows.findIndex((chapter) => chapter.id === current?.id)
    : 0;
  const base = at < BATCH ? 0 : at - BATCH / 2;
  const start = Math.max(0, base - more.above);
  const end = base + BATCH + more.below;
  const left = rows.length - end;
  const newIds = new Set(
    newCount > 0 ? chapters.slice(-newCount).map((chapter) => chapter.id) : []
  );

  const unit =
    chapters[0] && isMangaVolumeChapter(chapters[0].name) ? '卷' : '話';
  const noOf = (chapter?: MangaChapter) =>
    Number(parseMangaChapterName(chapter?.name ?? '').no || NaN);
  const from = noOf(chapters[0]);
  const to = noOf(chapters[readCount - 1]);
  const showAbove = () => {
    const row = listRef.current?.querySelector('.ui-mg-ch');
    const scroller = row?.closest('.ui-sh-b');
    const top = row?.getBoundingClientRect().top ?? 0;
    flushSync(() => setMore({ ...more, above: more.above + BATCH * 2 }));
    // 新的加在上面，原本那幾話留在原位，往上捲才接得起來
    if (row && scroller) {
      scroller.scrollTop += row.getBoundingClientRect().top - top;
    }
  };
  const fold = readCount > 0 && (
    <button
      type='button'
      className='ui-ep ui-fold'
      aria-expanded={false}
      onClick={() => setUnfolded(true)}
    >
      <span className='ui-n'>
        <Check className='ui-ic' aria-hidden />
      </span>
      <span className='ui-t'>
        {/* 前面夾著沒寫話數的番外時，只說有幾話 */}
        {to > from ? (
          <>
            第 <span className='ui-num'>{`${from}–${to}`}</span> {unit}都看完了
          </>
        ) : (
          <>
            前面 <span className='ui-num'>{readCount}</span> {unit}都看完了
          </>
        )}
      </span>
      <span className='ui-s'>
        展開
        <ChevronDown className='ui-ic' aria-hidden />
      </span>
    </button>
  );

  return (
    <>
      {start > 0 && (
        <div className='ui-mg-gap'>
          <Btn wide onClick={showAbove}>
            往上再看 {Math.min(BATCH * 2, start)} {unit}，還有 {start} {unit}
          </Btn>
        </div>
      )}
      <div className='ui-list ui-mg-chl' ref={listRef}>
        {!newestFirst && fold}
        {rows.slice(start, end).map((chapter) => {
          const on = chapter.id === current?.id;
          const { no, title } = parseMangaChapterName(chapter.name);
          const date = formatChapterDate(chapter.uploadDate);
          return (
            <Act
              key={chapter.id}
              href={hrefFor(chapter)}
              onClick={onPick && ((event) => onPick(event, chapter))}
              aria-current={on || undefined}
              className={`ui-ep ui-mg-ch${on ? ' ui-on' : ''}`}
            >
              <span className='ui-n ui-num'>{no}</span>
              <span className='ui-t'>
                {title || (
                  <>
                    第 <span className='ui-num'>{no}</span> {unit}
                  </>
                )}
              </span>
              <span className='ui-s'>
                {newIds.has(chapter.id) && <Badge kind='on'>新增</Badge>}
                {on && current ? (
                  <span>
                    看到第 <span className='ui-num'>{current.page + 1}</span> 頁
                  </span>
                ) : (
                  <>
                    {!!chapter.pageCount && chapter.pageCount > 0 && (
                      <span>
                        <span className='ui-num'>{chapter.pageCount}</span> 頁
                      </span>
                    )}
                    {date && <span className='ui-num'>{date}</span>}
                  </>
                )}
              </span>
              {on && current && current.pageCount > 0 && (
                <Bar
                  value={(current.page + 1) / current.pageCount}
                  label='這一話看到哪'
                />
              )}
            </Act>
          );
        })}
        {newestFirst && left <= 0 && fold}
      </div>
      {left > 0 && (
        <div className='ui-mg-gap'>
          <Btn
            wide
            onClick={() => setMore({ ...more, below: more.below + BATCH * 2 })}
          >
            再看 {Math.min(BATCH * 2, left)} {unit}，還有 {left} {unit}
          </Btn>
        </div>
      )}
    </>
  );
}
