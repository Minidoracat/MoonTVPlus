'use client';

import clsx from 'clsx';
import {
  type LucideIcon,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Eye,
  EyeOff,
  PlugZap,
} from 'lucide-react';
import {
  type InputHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { useLayer } from '@/lib/layers';

import { Act, Btn, confirmBox, Field, Sheet, toast } from '@/components/ui';

// 後台「接外部服務」的頁面共用：開關 → 必填 → 測試連線 → 進階，右欄放要準備的東西

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** 今天 09:12、昨天 22:10、9 月 28 日 21:40 */
export const whenText = (at: number) => {
  const date = new Date(at);
  const now = new Date();
  const time = date.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const days = Math.round(
    (new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) /
      86_400_000
  );
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `昨天 ${time}`;
  const year =
    date.getFullYear() === now.getFullYear() ? '' : `${date.getFullYear()} 年 `;
  return `${year}${date.getMonth() + 1} 月 ${date.getDate()} 日 ${time}`;
};

export const reason = (error: unknown) =>
  (error instanceof Error && error.message) || '請再試一次';

/** 送 JSON，不成功就丟出伺服器說的原因 */
export async function sendJson<T = Record<string, unknown>>(
  url: string,
  body?: unknown,
  method = 'POST'
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('連不上這個網站，檢查網路後再試一次');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.success === false) {
    throw Object.assign(
      new Error(
        data?.error || data?.message || `網站沒有正常回應（${response.status}）`
      ),
      { data }
    );
  }
  return data;
}

/**
 * 可以改、可以還原的一份設定。
 * 後台其他地方存了東西會重新讀設定，這時改到一半的欄位要留著，沒改的才換成新的。
 */
export function useDraft<T extends object>(saved: T) {
  const [state, setState] = useState({ base: saved, draft: saved });
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    const next = JSON.parse(savedKey) as T;
    setState(({ base, draft }) => {
      const kept = { ...next };
      for (const key of Object.keys(draft) as (keyof T)[]) {
        if (!same(draft[key], base[key])) kept[key] = draft[key];
      }
      return { base: next, draft: kept };
    });
  }, [savedKey]);
  const { base, draft } = state;
  return {
    draft,
    set: (patch: Partial<T>) =>
      setState((prev) => ({ ...prev, draft: { ...prev.draft, ...patch } })),
    /** 改了幾項 */
    changes: (Object.keys(draft) as (keyof T)[]).filter(
      (key) => !same(draft[key], base[key])
    ).length,
    changed: (key: keyof T) => !same(draft[key], base[key]),
    reset: () => setState((prev) => ({ ...prev, draft: prev.base })),
    /** 存好了：現在的樣子就是存過的樣子 */
    settle: () => setState((prev) => ({ ...prev, base: prev.draft })),
  };
}

/** 編輯面板正在改的那一份。沒儲存就關掉時，提示裡可以接著改 */
export function useEditing<T extends object>() {
  const [state, setState] = useState<{
    at: number;
    saved: T;
    draft: T;
  } | null>(null);
  return {
    /** 改的是第幾筆，-1 是新增 */
    at: state?.at ?? -1,
    draft: state?.draft,
    open: (saved: T, at = -1) => setState({ at, saved, draft: saved }),
    set: (patch: Partial<T>) =>
      setState(
        (prev) => prev && { ...prev, draft: { ...prev.draft, ...patch } }
      ),
    changed: (key: keyof T) =>
      Boolean(state && !same(state.draft[key], state.saved[key])),
    close: () => {
      if (state && !same(state.saved, state.draft)) {
        toast('剛才改的沒有儲存', {
          act: '繼續編輯',
          onAct: () => setState(state),
        });
      }
      setState(null);
    },
    /** 存好了 */
    done: () => setState(null),
  };
}

/** 做一件事：做的時候 busy 是它的代號，失敗就說是哪裡失敗 */
export function useTask() {
  const [busy, setBusy] = useState('');
  const run = async (key: string, fail: string, job: () => Promise<void>) => {
    setBusy(key);
    try {
      await job();
      return true;
    } catch (error) {
      toast(`${fail}：${reason(error)}`, { bad: true });
      return false;
    } finally {
      setBusy('');
    }
  };
  return { busy, run };
}

export interface TestResult {
  ok: boolean;
  title: ReactNode;
  sub?: ReactNode;
  /** 沒過時對方回的原文，收在「詳細資料」 */
  raw?: string;
}

export const HOST_HINT =
  '可能是那台沒開機，或網址、帳號密碼打錯。先用瀏覽器開開看';

/** 丟出錯誤就是沒過；有回應但結果不能用的，自己回 ok: false */
type TestJob = () => Promise<Omit<TestResult, 'ok'> & { ok?: boolean }>;

const attempt = async (
  job: TestJob,
  fail = '連不上',
  hint?: string
): Promise<TestResult> => {
  try {
    return { ok: true, ...(await job()) };
  } catch (error) {
    const raw = reason(error);
    return hint
      ? { ok: false, title: fail, sub: hint, raw }
      : { ok: false, title: fail, sub: raw };
  }
};

/** 清單上的每一台各自有測試結果；undefined 是還在測 */
export function useChecks() {
  const [results, setResults] = useState<
    Record<string, TestResult | undefined>
  >({});
  return {
    results,
    check: async (id: string, job: TestJob) => {
      setResults((prev) => ({ ...prev, [id]: undefined }));
      const result = await attempt(job);
      setResults((prev) => ({ ...prev, [id]: result }));
    },
  };
}

/**
 * 測試連線。key 是這次測的內容，內容改了，舊的結果就不算數。
 * 對方回的原因看不懂時給 hint：先寫怎麼做，原文收在「詳細資料」。
 */
export function useTest(key: string, fail = '連不上', hint?: string) {
  const [state, setState] = useState<{
    key: string;
    result?: TestResult;
  } | null>(null);
  const now = state?.key === key ? state : null;
  return {
    result: now?.result,
    busy: Boolean(now && !now.result),
    /** at：邊改內容邊測時，給改完之後的 key */
    run: async (job: TestJob, at = key) => {
      setState({ key: at });
      const result = await attempt(job, fail, hint);
      setState((prev) => (prev?.key === at ? { key: at, result } : prev));
    },
  };
}

/** 網址改過，沒測試或測試沒過就要儲存：先提醒 */
export const okToSave = async (changed: boolean, result?: TestResult) =>
  !changed ||
  Boolean(result?.ok) ||
  confirmBox({
    title: result ? '剛才沒有連上，還是要儲存？' : '網址改過，還沒測試',
    text: '網址不對的話，大家會用不到。可以先按「測試連線」看看。',
    no: '先不儲存',
    yes: '直接儲存',
  });

/** 兩欄：左邊設定，右邊放要準備的東西（手機排在下面） */
export const Cols = ({
  side,
  children,
}: {
  side: ReactNode;
  children: ReactNode;
}) => (
  <div className='ui-ab-2'>
    <div className='ui-ab-b'>{children}</div>
    <aside className='ui-ab-b ui-ab-s'>{side}</aside>
  </div>
);

export const Steps = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode[];
}) => (
  <>
    <h3 className='ui-lt'>{title}</h3>
    <ol className='ui-ab-ol'>
      {children.map((step, index) => (
        <li key={index}>{step}</li>
      ))}
    </ol>
  </>
);

/** 密碼、金鑰：可以按「顯示」 */
export function Secret({
  value,
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  hint?: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      placeholder='還沒填'
      autoComplete='new-password'
      spellCheck={false}
      {...rest}
      type={shown ? 'text' : 'password'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      right={
        <Btn
          kind='q'
          sm
          icon={shown ? EyeOff : Eye}
          className='ui-ab-eye'
          aria-label={`${shown ? '隱藏' : '顯示'}${rest.label}`}
          onClick={() => setShown(!shown)}
        >
          {shown ? '隱藏' : '顯示'}
        </Btn>
      }
    />
  );
}

/** 數字欄，單位寫在框裡右邊 */
export const Unit = ({
  unit,
  value,
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  hint?: ReactNode;
  unit: string;
  value: string | number;
  onChange: (value: string) => void;
}) => (
  <Field
    {...rest}
    type='number'
    value={value}
    onChange={(event) => onChange(event.target.value)}
    right={<span className='ui-dim'>{unit}</span>}
  />
);

/** 測試按鈕，結果寫在旁邊 */
export function TestRow({
  label = '測試連線',
  icon = PlugZap,
  idle,
  idleSub,
  result,
  busy,
  disabled,
  onTest,
}: {
  label?: string;
  icon?: LucideIcon;
  /** 還沒測之前寫什麼 */
  idle?: string;
  idleSub?: ReactNode;
  result?: TestResult;
  busy: boolean;
  disabled?: boolean;
  onTest: () => void;
}) {
  const Icon = !result ? CircleDashed : result.ok ? CircleCheck : CircleAlert;
  return (
    <div className='ui-ab-t'>
      <Btn icon={icon} busy={busy} disabled={disabled} onClick={onTest}>
        {label}
      </Btn>
      <p
        role='status'
        className={!result ? 'ui-dim' : result.ok ? 'ui-ok' : 'ui-bad-t'}
      >
        <Icon className='ui-ic' aria-hidden />
        <span>
          <b>{result?.title ?? (busy ? '正在測試' : idle ?? '還沒測試')}</b>
          {(result ? result.sub : idleSub) && (
            <small>{result ? result.sub : idleSub}</small>
          )}
        </span>
      </p>
      {result?.raw && <Detail>{result.raw}</Detail>}
    </div>
  );
}

/** 幾個裡面選一個，選了哪個，下面才出現那一個要填的欄位 */
export function Pick<T extends string>({
  label,
  hideLabel,
  wrap,
  value,
  options,
  onChange,
}: {
  label: string;
  hideLabel?: boolean;
  /** 選項多，排成會換行的標籤 */
  wrap?: boolean;
  value: T;
  options: { value: T; label: string; body?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className='ui-ab-pk'>
      <legend className={clsx('ui-fd-l', hideLabel && 'ui-vh')}>{label}</legend>
      <div className={clsx('ui-ab-sg', wrap && 'ui-wr')}>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type='radio'
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      <div className='ui-ab-ps'>
        {options.map((option) => (
          <div key={option.value}>{option.value === value && option.body}</div>
        ))}
      </div>
    </fieldset>
  );
}

/** 列上的開關，撥了馬上生效 */
export const RowSw = ({
  name,
  verb = '開放',
  checked,
  disabled,
  onChange,
}: {
  name: string;
  verb?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <label className='ui-sw ui-ab-sw'>
    <em aria-hidden>{checked ? '開' : '關'}</em>
    <input
      type='checkbox'
      role='switch'
      aria-label={`${verb}${name}`}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
    <i />
  </label>
);

export interface MoreItem {
  icon: LucideIcon;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  href?: string;
  onClick?: () => void;
}

/** 少用的動作收在「更多」裡。按外面、返回、Esc 都會關 */
export function More({ name, items }: { name: string; items: MoreItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDetailsElement>(null);
  const button = useRef<HTMLElement>(null);
  useLayer(open, () => {
    setOpen(false);
    button.current?.focus();
  });
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <details ref={box} className='ui-ab-mo' open={open}>
      <summary
        ref={button}
        className='ui-btn ui-sm'
        aria-label={`「${name}」的更多動作`}
        onClick={(event) => {
          event.preventDefault();
          setOpen(!open);
        }}
      >
        <span>更多</span>
      </summary>
      <div className='ui-ab-pop'>
        {items.map(({ icon: Icon, label, danger, ...item }) => (
          <Act
            key={label}
            href={item.href}
            disabled={item.disabled}
            className={danger ? 'ui-bad-t' : undefined}
            onClick={() => {
              setOpen(false);
              item.onClick?.();
            }}
          >
            <Icon className='ui-ic' aria-hidden />
            {label}
          </Act>
        ))}
      </div>
    </details>
  );
}

/** 清單的一列，右邊放自己的按鈕 */
export const Row = ({
  icon: Icon,
  name,
  sub,
  children,
}: {
  icon?: LucideIcon;
  name: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) => (
  <div className='ui-li ui-ab-row'>
    {Icon && (
      <span className='ui-li-i'>
        <Icon className='ui-ic' aria-hidden />
      </span>
    )}
    <span className='ui-li-t'>
      <b>{name}</b>
      {sub && <small>{sub}</small>}
    </span>
    {children && <span className='ui-ab-r'>{children}</span>}
  </div>
);

/** 給看得懂的人查的原文 */
export const Detail = ({ children }: { children: ReactNode }) => (
  <details className='ui-ab-d'>
    <summary>詳細資料</summary>
    <code>{children}</code>
  </details>
);

/** 表格或清單正在讀 */
export const RowsSkel = ({ count = 4 }: { count?: number }) => (
  <div className='ui-list ui-aa-sk' role='status' aria-label='正在讀取'>
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className='ui-li'>
        <i />
      </div>
    ))}
  </div>
);

const WAIT = 10;

/** 音樂、漫畫、電子書第一次打開前要先看完的說明，倒數完才能開 */
export function Agree({
  name,
  open,
  onClose,
  onAgree,
}: {
  /** 音樂、漫畫、電子書 */
  name: string;
  open: boolean;
  onClose: () => void;
  onAgree: () => void;
}) {
  const [left, setLeft] = useState(WAIT);
  useEffect(() => {
    if (!open) return undefined;
    setLeft(WAIT);
    const timer = window.setInterval(
      () => setLeft((value) => Math.max(0, value - 1)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      className='ui-ab-dlg'
      title={`開放${name}前，先看完這份說明`}
      foot={
        <>
          <Btn onClick={onClose}>先不要</Btn>
          {left > 0 ? (
            <Btn className='ui-ab-off' disabled>
              再等 <span className='ui-num'>{left}</span> 秒
            </Btn>
          ) : (
            <Btn
              kind='p'
              onClick={() => {
                onAgree();
                onClose();
              }}
            >
              開放{name}
            </Btn>
          )}
        </>
      }
    >
      <ul className='ui-ab-ul'>
        <li>
          只供自己學習和研究使用，不要放到公開網路上，也不要拿去做違法的事。
        </li>
        <li>使用後的法律責任由你自己承擔，和開發者無關。</li>
        <li>按下開放，代表你看懂了，也願意承擔風險。</li>
      </ul>
      <p className='ui-ab-c ui-dim'>倒數完會變成「開放{name}」</p>
    </Sheet>
  );
}
