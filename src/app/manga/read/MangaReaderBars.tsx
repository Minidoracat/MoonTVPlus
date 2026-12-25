'use client';

import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  List,
  Maximize,
  Minimize,
  RefreshCw,
  Settings,
} from 'lucide-react';
import {
  type MouseEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  getMangaChapterLabel,
  getReaderProgress,
  parseMangaChapterName,
} from '@/lib/manga-reader';

import { Btn, Range, Tool } from '@/components/ui';

/** 上一話、下一話的按鈕：沒有 href 又不是 disabled，就是還不知道，按了交給 onClick 處理 */
export interface ChapterStep {
  href?: string;
  disabled?: boolean;
  /** 還在確認有沒有下一話 */
  checking?: boolean;
  onClick: (event: MouseEvent<HTMLElement>) => void;
}

/** 點一下畫面出現的上下兩列。手機的工具在下面，電腦的在右上角 */
export default function MangaReaderBars({
  topRef,
  bottomRef,
  title,
  chapterName,
  page,
  pageCount,
  previousChapter,
  nextChapter,
  canStepBack,
  canStepForward,
  inShelf,
  shelfDisabled,
  onBack,
  onSeek,
  onStep,
  onChapters,
  onSettings,
  onReload,
  onShelf,
}: {
  topRef: RefObject<HTMLDivElement>;
  bottomRef: RefObject<HTMLDivElement>;
  title: string;
  chapterName: string;
  page: number;
  pageCount: number;
  previousChapter: ChapterStep;
  nextChapter: ChapterStep;
  canStepBack: boolean;
  canStepForward: boolean;
  inShelf: boolean;
  shelfDisabled: boolean;
  onBack: () => void;
  onSeek: (page: number) => void;
  onStep: (direction: 1 | -1) => void;
  onChapters: () => void;
  onSettings: () => void;
  onReload: () => void;
  onShelf: () => void;
}) {
  const fullscreen = useFullscreen();
  // 拖著的時候只換數字，放開才跳過去，不然沿路每一頁都會開始下載
  const [draft, setDraft] = useState<number | null>(null);
  const draftRef = useRef<number | null>(null);
  const commit = () => {
    const next = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (next !== null) onSeek(next);
  };
  const shown = Math.min(draft ?? page, pageCount - 1);
  const chapterLabel = getMangaChapterLabel(chapterName);
  const chapterTitle = parseMangaChapterName(chapterName).title;

  const tools = [
    { icon: List, label: '章節', onClick: onChapters },
    { icon: Settings, label: '設定', onClick: onSettings },
    // iPhone 的瀏覽器不支援，畫面本來就是滿的，不放一顆按了沒反應的
    ...(document.fullscreenEnabled
      ? [
          {
            icon: fullscreen ? Minimize : Maximize,
            label: fullscreen ? '離開全螢幕' : '全螢幕',
            onClick: toggleFullscreen,
          },
        ]
      : []),
    { icon: RefreshCw, label: '重載這頁', onClick: onReload },
    {
      icon: inShelf ? Check : BookmarkPlus,
      label: inShelf ? '已在書架' : '加入書架',
      onClick: onShelf,
      on: inShelf,
      disabled: shelfDisabled,
    },
  ];

  return (
    <>
      <div ref={topRef} className='ui-mg-top'>
        <Btn kind='q' icon={ArrowLeft} onClick={onBack}>
          返回
        </Btn>
        <div className='ui-ht'>
          <b>{title}</b>
          <small>
            {chapterLabel}
            {chapterTitle &&
              chapterTitle !== chapterLabel &&
              `\u3000${chapterTitle}`}
          </small>
        </div>
        <div className='ui-only-d ui-mg-ta'>
          {tools.map(({ label, on: _on, ...tool }) => (
            <Btn key={label} kind='q' {...tool}>
              {label}
            </Btn>
          ))}
        </div>
      </div>
      <div ref={bottomRef} className='ui-mg-bot'>
        <p className='ui-mg-tap'>再點一下畫面就收起來</p>
        <div
          className='ui-mg-sl'
          onPointerUp={commit}
          onPointerCancel={() => {
            draftRef.current = null;
            setDraft(null);
          }}
          onKeyUp={commit}
          onBlur={commit}
        >
          <Range
            label={`第 ${shown + 1} 頁，共 ${pageCount} 頁`}
            value={shown}
            min={0}
            max={Math.max(pageCount - 1, 1)}
            show={`${getReaderProgress(shown, pageCount)}%`}
            disabled={pageCount < 2}
            onChange={(next) => {
              draftRef.current = next;
              setDraft(next);
            }}
          />
        </div>
        <div className='ui-mg-tn'>
          <Btn
            icon={ChevronsLeft}
            href={previousChapter.href}
            disabled={previousChapter.disabled}
            onClick={previousChapter.onClick}
          >
            上一話
          </Btn>
          <Btn
            icon={ChevronLeft}
            disabled={!canStepBack}
            onClick={() => onStep(-1)}
          >
            上一頁
          </Btn>
          <Btn
            icon={ChevronRight}
            disabled={!canStepForward}
            onClick={() => onStep(1)}
          >
            下一頁
          </Btn>
          <Btn
            icon={ChevronsRight}
            href={nextChapter.href}
            disabled={nextChapter.disabled || nextChapter.checking}
            onClick={nextChapter.onClick}
          >
            {nextChapter.checking ? '正在確認' : '下一話'}
          </Btn>
        </div>
        <div className='ui-only-m'>
          <div className='ui-mg-tl'>
            {tools.map(({ label, ...tool }) => (
              <Tool key={label} {...tool}>
                {label}
              </Tool>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

const toggleFullscreen = () => {
  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : // 面板和提示會掛在全螢幕的元素裡，用 html 的話就在 body 外面、沒有字型和顏色
      document.body.requestFullscreen();
  void change.catch(() => undefined);
};

const useFullscreen = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const update = () => setOn(Boolean(document.fullscreenElement));
    update();
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  return on;
};
