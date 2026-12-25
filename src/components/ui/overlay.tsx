'use client';

import clsx from 'clsx';
import { X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { useLayer } from '@/lib/layers';
import { useOverlayFocus } from '@/hooks/useOverlayFocus';

import { Act, Btn, useFade } from './base';

/** 影片全螢幕時瀏覽器只畫那個元素，面板要掛在裡面才看得到 */
const host = () => {
  const full = document.fullscreenElement;
  // 整頁（<html>）全螢幕時還是放 body，掛到外面會失去字型和顏色
  return full && full !== document.documentElement ? full : document.body;
};

/** 面板：手機從下面升起、電腦置中。按返回、Esc、外面、「關閉」都會關 */
export function Sheet({
  open,
  onClose,
  title,
  sub,
  foot,
  wide,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  sub?: ReactNode;
  /** 固定在下面的按鈕 */
  foot?: ReactNode;
  /** 選項多、要用兩欄的面板 */
  wide?: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return createPortal(
    <SheetBody {...{ onClose, title, sub, foot, wide, className, children }} />,
    host()
  );
}

function SheetBody({
  onClose,
  title,
  sub,
  foot,
  wide,
  className,
  children,
}: Omit<Parameters<typeof Sheet>[0], 'open'>) {
  const layer = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayer(true, onClose);
  useOverlayFocus(true, layer, { modal: true });
  useFade(body);
  return (
    <div ref={layer} className='ui ui-layer'>
      <div className='ui-scrim' onClick={onClose} />
      <div
        className={clsx('ui-sheet', wide && 'ui-wide', className)}
        role='dialog'
        aria-modal
        aria-labelledby={id}
      >
        <div className='ui-sh-h'>
          <div>
            <h2 id={id}>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <Btn kind='q' icon={X} onClick={onClose}>
            關閉
          </Btn>
        </div>
        <div ref={body} className='ui-sh-b'>
          {children}
        </div>
        {foot && <div className='ui-sh-f'>{foot}</div>}
      </div>
    </div>
  );
}

interface Question {
  title: string;
  text?: ReactNode;
  /** 寫清楚會發生什麼，不寫「確定」。例：刪除這 3 筆 */
  yes: string;
  no?: string;
  /** 第三個選擇，例：不儲存，離開 */
  other?: string;
  /** 做了就回不來的動作 */
  danger?: boolean;
}
type Answer = boolean | 'other';

function Dialog({
  title,
  text,
  yes,
  no = '取消',
  other,
  danger,
  onAnswer,
}: Question & { onAnswer: (answer: Answer) => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const id = useId();
  const cancel = () => onAnswer(false);
  useLayer(true, cancel);
  useOverlayFocus(true, layer, { modal: true });
  return (
    <div ref={layer} className='ui ui-layer'>
      <div className='ui-scrim' onClick={cancel} />
      <div
        className={clsx('ui-dlg', other && 'ui-dlg-3')}
        role='alertdialog'
        aria-modal
        aria-labelledby={id}
        aria-describedby={text ? `${id}-text` : undefined}
      >
        <h2 id={id}>{title}</h2>
        {text && <p id={`${id}-text`}>{text}</p>}
        <div className='ui-dlg-f'>
          <Btn onClick={cancel}>{no}</Btn>
          {other && <Btn onClick={() => onAnswer('other')}>{other}</Btn>}
          <Btn kind={danger ? 'd' : 'p'} onClick={() => onAnswer(true)}>
            {yes}
          </Btn>
        </div>
      </div>
    </div>
  );
}

interface ToastOptions {
  /** 右邊的按鈕，例：復原、去看收藏 */
  act?: string;
  onAct?: () => void;
  href?: string;
  /** 出錯：留到自己關掉為止 */
  bad?: boolean;
  /** 提示不見時叫一次，不管是按了右邊的按鈕、關掉、被下一則蓋掉還是換頁 */
  onClose?: () => void;
}
type ToastState = ToastOptions & { text: string; key: number };

let showToast: Dispatch<SetStateAction<ToastState | null>> = () => undefined;
let askQuestion:
  | ((question: Question, answer: (answer: Answer) => void) => void)
  | null = null;
let toastKey = 0;

/**
 * 畫面下方的提示。
 * 有「復原」的留到離開這一頁為止，不倒數；出錯的留到自己關掉。
 */
export const toast = (text: string, options: ToastOptions = {}) =>
  showToast({ ...options, text, key: ++toastKey });

/** 收掉一般的提示；有「復原」和出錯的留著 */
export const hideToast = () =>
  showToast((now) => (now?.onAct || now?.bad ? now : null));

/** 三個選擇的問題：true 是 yes、false 是 no、'other' 是第三個 */
export const askBox = (question: Question) =>
  new Promise<Answer>((resolve) => {
    if (askQuestion) askQuestion(question, resolve);
    else resolve(window.confirm(question.title));
  });

/** 做了就回不來的動作先問。回傳 true 是要做 */
export const confirmBox = async (question: Omit<Question, 'other'>) =>
  (await askBox(question)) === true;

/**
 * 後台整個是同一個網址，換區只有 ?s=、?p= 變，也算離開。
 * 其他參數不算：關掉「新增」面板會拿掉 do=new，「繼續編輯」的提示要留著。
 */
function AdminLeave({ onLeave }: { onLeave: () => void }) {
  const params = useSearchParams();
  const place = `${params.get('s')} ${params.get('p')}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(onLeave, [place]);
  return null;
}

/** 提示和確認視窗畫在這裡，根版面放一個就好 */
export function UiHost() {
  const pathname = usePathname();
  const [current, setCurrent] = useState<ToastState | null>(null);
  const [question, setQuestion] = useState<
    (Question & { onAnswer: (answer: Answer) => void }) | null
  >(null);

  useEffect(() => {
    showToast = setCurrent;
    askQuestion = (next, answer) =>
      setQuestion({
        ...next,
        onAnswer: (yes) => {
          setQuestion(null);
          answer(yes);
        },
      });
    // 資料層（db.client）沒有畫面，出錯時用這個事件通知
    const onError = (event: Event) =>
      toast((event as CustomEvent<{ message: string }>).detail.message, {
        bad: true,
      });
    window.addEventListener('globalError', onError);
    return () => {
      showToast = () => undefined;
      askQuestion = null;
      window.removeEventListener('globalError', onError);
    };
  }, []);

  // 換頁後「復原」就不成立了；一般提示（例：已儲存，剛好跟著換頁）照時間消失
  const dropUndo = () =>
    setCurrent((toastNow) => (toastNow?.onAct ? null : toastNow));
  useEffect(dropUndo, [pathname]);

  useEffect(() => () => current?.onClose?.(), [current]);

  useEffect(() => {
    if (!current || current.bad || current.onAct) return undefined;
    const timer = window.setTimeout(
      () => setCurrent(null),
      Math.max(current.href ? 5000 : 3000, current.text.length * 160)
    );
    return () => window.clearTimeout(timer);
  }, [current]);

  const stays = current?.bad || current?.onAct;
  return (
    <>
      {pathname === '/admin' && (
        // 讀網址參數要包一層，不然整站的頁面都不能預先產生
        <Suspense fallback={null}>
          <AdminLeave onLeave={dropUndo} />
        </Suspense>
      )}
      {question && createPortal(<Dialog {...question} />, host())}
      {current &&
        createPortal(
          <div className='ui' data-toast>
            <div
              key={current.key}
              className='ui-toast'
              role={current.bad ? 'alert' : 'status'}
            >
              <span>{current.text}</span>
              {current.act && (
                <Act
                  href={current.href}
                  onClick={() => {
                    setCurrent(null);
                    current.onAct?.();
                  }}
                >
                  {current.act}
                </Act>
              )}
              {stays && (
                <button
                  type='button'
                  className='ui-x'
                  aria-label='關閉提示'
                  onClick={() => setCurrent(null)}
                >
                  <X className='ui-ic' aria-hidden />
                </button>
              )}
            </div>
          </div>,
          host()
        )}
    </>
  );
}
