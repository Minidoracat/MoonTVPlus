'use client';

import clsx from 'clsx';
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { MangaChapter } from '@/lib/manga.types';
import {
  getMangaChapterLabel,
  isMangaVolumeChapter,
  parseMangaChapterName,
  splitMangaChapters,
} from '@/lib/manga-reader';

import MangaChapterList from '@/components/manga/MangaChapterList';
import MangaChapterOrderToggle from '@/components/manga/MangaChapterOrderToggle';
import { Btn, Note, Range, Sheet, Tabs } from '@/components/ui';

export type ReadMode = 'single' | 'double' | 'vertical' | 'horizontal';
export type ScaleMode = 'fit' | 'original';

const READ_MODES: Array<{
  value: ReadMode;
  label: string;
  sub: string;
  path: string;
}> = [
  {
    value: 'vertical',
    label: '往下捲',
    sub: '像網頁一樣一直往下滑',
    path: 'M9 3h14v12H9zM9 18h14v12H9z',
  },
  {
    value: 'horizontal',
    label: '左右滑',
    sub: '一次滑過一頁',
    path: 'M2 8h12v17H2zM18 8h12v17H18z',
  },
  {
    value: 'single',
    label: '一次一頁',
    sub: '按按鈕或方向鍵換頁',
    path: 'M8 4h16v24H8z',
  },
  {
    value: 'double',
    label: '一次兩頁',
    sub: '適合電腦和橫放的平板',
    path: 'M3 6h12.5v20H3zM16.5 6H29v20H16.5z',
  },
];

export function MangaSettingsSheet({
  open,
  onClose,
  readMode,
  rtl,
  scaleMode,
  pageGap,
  onReadMode,
  onRtl,
  onScaleMode,
  onPageGap,
}: {
  open: boolean;
  onClose: () => void;
  readMode: ReadMode;
  rtl: boolean;
  scaleMode: ScaleMode;
  pageGap: number;
  onReadMode: (mode: ReadMode) => void;
  onRtl: (rtl: boolean) => void;
  onScaleMode: (mode: ScaleMode) => void;
  onPageGap: (gap: number) => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='閱讀設定'
      sub='改了馬上看得到，會記在這台裝置'
    >
      <h3 className='ui-lt' id='manga-read-mode'>
        怎麼翻頁
      </h3>
      <div
        className='ui-mg-mo'
        role='radiogroup'
        aria-labelledby='manga-read-mode'
      >
        {READ_MODES.map((mode) => (
          <button
            key={mode.value}
            type='button'
            role='radio'
            aria-checked={readMode === mode.value}
            className={clsx(readMode === mode.value && 'ui-on')}
            onClick={() => onReadMode(mode.value)}
          >
            <svg viewBox='0 0 32 32' aria-hidden>
              <path d={mode.path} />
            </svg>
            <b>{mode.label}</b>
            <small>{mode.sub}</small>
          </button>
        ))}
      </div>
      <h3 className='ui-lt'>翻頁方向</h3>
      <Tabs
        seg
        label='翻頁方向'
        items={[
          { value: 'ltr', label: '左到右' },
          { value: 'rtl', label: '右到左' },
        ]}
        value={rtl ? 'rtl' : 'ltr'}
        onChange={(value) => onRtl(value === 'rtl')}
      />
      <p className='ui-dim ui-mg-gap'>
        日本漫畫多半從右翻到左。往下捲的時候用不到。
      </p>
      <h3 className='ui-lt'>圖片大小</h3>
      <Tabs
        seg
        label='圖片大小'
        items={[
          { value: 'fit', label: '配合畫面' },
          { value: 'original', label: '原始大小' },
        ]}
        value={scaleMode}
        onChange={onScaleMode}
      />
      <div className='ui-list ui-mg-gap'>
        <Range
          label='頁和頁中間留空'
          value={pageGap}
          min={0}
          max={48}
          step={4}
          show={pageGap}
          hint='往下捲、左右滑時才看得出來'
          onChange={onPageGap}
        />
      </div>
      <p className='ui-dim'>
        在圖片上連按兩下可以放大，再連按兩下就縮回來。
        {readMode !== 'vertical' && '點畫面的左右兩邊也能換頁。'}
      </p>
      <p className='ui-dim ui-only-d ui-mg-gap'>
        鍵盤左右鍵、空白鍵可以換頁，按 Esc 離開全螢幕。
      </p>
    </Sheet>
  );
}

interface ChapterSheetProps {
  onClose: () => void;
  /** 由舊到新 */
  chapters: MangaChapter[];
  current: { id: string; page: number; pageCount: number };
  currentName: string;
  loading: boolean;
  error: string;
  onRetry: () => void;
  newestFirst: boolean;
  onOrder: (newestFirst: boolean) => void;
  hrefFor: (chapter: MangaChapter) => string;
  onPick: (event: MouseEvent<HTMLElement>, chapter: MangaChapter) => void;
}

export function MangaChapterSheet({
  open,
  ...props
}: ChapterSheetProps & { open: boolean }) {
  const { talks } = useMemo(
    () => splitMangaChapters(props.chapters),
    [props.chapters]
  );
  return (
    <Sheet
      open={open}
      onClose={props.onClose}
      title='章節'
      sub={`正在讀${getMangaChapterLabel(props.currentName)}${
        talks.length ? `，共 ${talks.length} 話` : ''
      }`}
    >
      <ChapterSheetBody {...props} />
    </Sheet>
  );
}

function ChapterSheetBody({
  chapters,
  current,
  currentName,
  loading,
  error,
  onRetry,
  newestFirst,
  onOrder,
  hrefFor,
  onPick,
}: ChapterSheetProps) {
  const body = useRef<HTMLDivElement>(null);
  const { talks, volumes } = useMemo(
    () => splitMangaChapters(chapters),
    [chapters]
  );
  const [kind, setKind] = useState<'talks' | 'volumes'>(
    isMangaVolumeChapter(currentName) ? 'volumes' : 'talks'
  );
  const shown = (kind === 'volumes' && volumes.length) || !talks.length;
  const list = shown ? volumes : talks;

  // 打開就看得到正在讀的那一話。只動面板自己的捲動，scrollIntoView 會連後面的頁面一起捲
  useEffect(() => {
    const row = body.current?.querySelector('[aria-current]');
    const scroller = body.current?.closest('.ui-sh-b');
    if (!row || !scroller) return;
    const rowBox = row.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    if (rowBox.top >= box.top && rowBox.bottom <= box.bottom) return;
    scroller.scrollTop +=
      rowBox.top - box.top - (box.height - rowBox.height) / 2;
  }, [list, newestFirst]);

  if (error) {
    return (
      <Note
        kind='warn'
        title='章節清單讀不到'
        acts={<Btn onClick={onRetry}>再試一次</Btn>}
      >
        {error}這一話還是可以繼續看。
      </Note>
    );
  }
  if (loading) {
    return (
      <div className='ui-list ui-mg-sk' role='status' aria-label='章節載入中'>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className='ui-ep'>
            <i />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div ref={body}>
      <div className='ui-mg-cs'>
        {talks.length > 0 && volumes.length > 0 && (
          <Tabs
            label='話或單行本'
            items={[
              { value: 'talks', label: `話\u3000${talks.length}` },
              { value: 'volumes', label: `單行本\u3000${volumes.length}` },
            ]}
            value={kind}
            onChange={setKind}
          />
        )}
        {list.length > 1 && (
          <MangaChapterOrderToggle
            newestFirst={newestFirst}
            onChange={onOrder}
          />
        )}
      </div>
      <MangaChapterList
        key={kind}
        chapters={list}
        newestFirst={newestFirst}
        current={current}
        startAtCurrent
        hrefFor={hrefFor}
        onPick={onPick}
      />
    </div>
  );
}

function Choices({ children }: { children: ReactNode }) {
  return <div className='ui-mg-ask'>{children}</div>;
}

/** 第一頁再往前：先問，不直接換話 */
export function MangaPreviousSheet({
  open,
  onClose,
  chapterName,
  previous,
  loading,
  error,
  onRetry,
  hrefFor,
  onGo,
}: {
  open: boolean;
  onClose: () => void;
  chapterName: string;
  previous: MangaChapter | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  hrefFor: (chapter: MangaChapter, startAt: 'first' | 'last') => string;
  onGo: (event: MouseEvent<HTMLElement>, href: string) => void;
}) {
  const label = previous && getMangaChapterLabel(previous.name);
  const title = previous && parseMangaChapterName(previous.name).title;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`這是${getMangaChapterLabel(chapterName)}的第一頁`}
      sub={
        error
          ? '不知道前面還有沒有'
          : loading
          ? '正在確認上一話'
          : previous
          ? `要回${label}${
              title && title !== label ? `\u3000${title}` : ''
            }嗎？`
          : '前面沒有了，這是最早的一話'
      }
    >
      <Choices>
        {error ? (
          <Note
            kind='warn'
            title='章節清單讀不到'
            acts={<Btn onClick={onRetry}>再試一次</Btn>}
          >
            {error}
          </Note>
        ) : loading ? (
          <Btn wide busy>
            正在確認上一話
          </Btn>
        ) : (
          previous && (
            <>
              <Btn
                kind='p'
                wide
                href={hrefFor(previous, 'last')}
                onClick={(event) => onGo(event, hrefFor(previous, 'last'))}
              >
                回{label}最後一頁
              </Btn>
              <Btn
                wide
                href={hrefFor(previous, 'first')}
                onClick={(event) => onGo(event, hrefFor(previous, 'first'))}
              >
                從頭讀{label}
              </Btn>
            </>
          )
        )}
        <Btn wide onClick={onClose}>
          留在這一話
        </Btn>
      </Choices>
    </Sheet>
  );
}

/** 下一個是夾在話中間的單行本：先問要跳過還是看 */
export function MangaVolumeSheet({
  open,
  onClose,
  volume,
  skipTo,
  hrefFor,
  onGo,
}: {
  open: boolean;
  onClose: () => void;
  volume: MangaChapter | null;
  skipTo: MangaChapter | null;
  hrefFor: (chapter: MangaChapter) => string;
  onGo: (event: MouseEvent<HTMLElement>, href: string) => void;
}) {
  if (!volume || !skipTo) return null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='下一個是單行本'
      sub='單行本多半是前面讀過的內容'
    >
      <Choices>
        <Btn
          kind='p'
          wide
          href={hrefFor(skipTo)}
          onClick={(event) => onGo(event, hrefFor(skipTo))}
        >
          跳過，讀{getMangaChapterLabel(skipTo.name)}
        </Btn>
        <Btn
          wide
          href={hrefFor(volume)}
          onClick={(event) => onGo(event, hrefFor(volume))}
        >
          {`看單行本\u3000${getMangaChapterLabel(volume.name)}`}
          {volume.pageCount && volume.pageCount > 0
            ? `，共 ${volume.pageCount} 頁`
            : ''}
        </Btn>
        <Btn wide onClick={onClose}>
          留在這一話
        </Btn>
      </Choices>
    </Sheet>
  );
}
