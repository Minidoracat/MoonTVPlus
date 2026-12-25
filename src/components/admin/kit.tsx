'use client';

import clsx from 'clsx';
import {
  type LucideIcon,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  ExternalLink,
  Eye,
  EyeOff,
  PlugZap,
} from 'lucide-react';
import {
  type ComponentProps,
  type InputHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import type { AdminConfig } from '@/lib/admin.types';

import {
  type Option,
  Area,
  Btn,
  confirmBox,
  Field,
  Opts,
  Sel,
  Sheet,
  Sw,
  toast,
} from '@/components/ui';

// 後台各頁共用：送出、編輯中的設定、測試連線、欄位、面板。名單和拖曳在 rows.tsx

/** 失敗的原因，接在「沒有存到：」後面 */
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

/** 送出一筆後台的動作。沒成功會跳提示並回傳 null */
export const postAdmin = async (
  url: string,
  body: unknown,
  failed = '沒有儲存成功'
) => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 每支 API 回的形狀都不一樣
    return await sendJson<any>(url, body);
  } catch (error) {
    toast(`${failed}：${reason(error)}`, { bad: true });
    return null;
  }
};

/** 存設定，只送改的那幾段（為什麼用 PATCH 寫在接口那邊） */
export const saveConfig = (patch: {
  [Part in keyof AdminConfig]?: Partial<AdminConfig[Part]>;
}) => sendJson('/api/admin/config', patch, 'PATCH');

/** 複製文字。沒有 https 的網站，瀏覽器不給複製 */
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast('已經複製');
  } catch {
    toast('瀏覽器不讓網頁複製，請自己選起來複製', { bad: true });
  }
};

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * 可以改、可以還原的一份設定。
 * 後台其他地方存了東西會重新讀設定，這時改到一半的欄位要留著，沒改的才換成新的。
 * 換到另一段（part）就回到存好的樣子。
 */
export function useDraft<T extends object>(saved: T, part?: string) {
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
  const reset = () => setState((prev) => ({ ...prev, draft: prev.base }));
  useEffect(reset, [part]);
  const { base, draft } = state;
  const changed = (key: keyof T) => !same(draft[key], base[key]);
  return {
    draft,
    set: (patch: Partial<T>) =>
      setState((prev) => ({ ...prev, draft: { ...prev.draft, ...patch } })),
    /** 改了幾項 */
    changes: (Object.keys(draft) as (keyof T)[]).filter(changed).length,
    changed,
    reset,
    /** 存好了：送出去的那份就是存過的樣子，等的時候又改的還算沒存。重讀設定之前呼叫 */
    settle: (sent = draft) => setState((prev) => ({ ...prev, base: sent })),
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
    saved: state?.saved,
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

interface TestResult {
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

/** 改到一半要關面板先問 */
export const leave = async (dirty: boolean, close: () => void) => {
  if (
    !dirty ||
    (await confirmBox({
      title: '改過的還沒儲存',
      text: '關掉的話，剛才改的不會留下。',
      yes: '不儲存，關掉',
      no: '留在這裡',
    }))
  ) {
    close();
  }
};

/** 給看得懂的人查的原文 */
export const Detail = ({ children }: { children: ReactNode }) => (
  <details className='ui-ab-d'>
    <summary>詳細資料</summary>
    <code>{children}</code>
  </details>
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

/** 佔滿整排的一格 */
export const Full = ({ children }: { children: ReactNode }) => (
  <div className='ui-aa-full'>{children}</div>
);

/** 連到別的網站的一行小字 */
export const Out = ({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) => (
  <a className='ui-see ui-aa-see' href={href} target='_blank' rel='noreferrer'>
    {children}
    <ExternalLink className='ui-ic' aria-hidden />
  </a>
);

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  hint?: ReactNode;
  onChange: (value: string) => void;
};

/** 密碼、金鑰、Cookie：平常遮著，按「顯示」才看得到 */
export function Secret({
  onChange,
  ...rest
}: InputProps & {
  value: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      placeholder='還沒填'
      // 不要讓瀏覽器把登入這個網站的密碼填進來
      autoComplete='new-password'
      autoCapitalize='none'
      spellCheck={false}
      {...rest}
      type={shown ? 'text' : 'password'}
      onChange={(event) => onChange(event.target.value)}
      right={
        <Btn
          kind='q'
          sm
          icon={shown ? EyeOff : Eye}
          className='ui-aa-eye'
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
  onChange,
  ...rest
}: InputProps & {
  unit: string;
  value: string | number;
}) => (
  <Field
    {...rest}
    type='number'
    onChange={(event) => onChange(event.target.value)}
    right={<span className='ui-dim'>{unit}</span>}
  />
);

/** 表單裡的下拉：名稱在上面，和輸入框對齊 */
export const SelField = <T extends string>({
  hint,
  ...rest
}: ComponentProps<typeof Sel<T>> & { hint?: ReactNode }) => (
  <div className='ui-fd'>
    <span className='ui-fd-l' aria-hidden>
      {rest.label}
    </span>
    <Sel {...rest} />
    {hint && <small>{hint}</small>}
  </div>
);

export type Group = NonNullable<AdminConfig['UserConfig']['Tags']>[number];

/** 選群組的下拉選項；現在這個群組已經刪掉時也要看得到，不然像是沒選 */
export const groupOptions = (
  groups: Group[],
  current: string,
  none = '沒有群組'
): Option<string>[] => {
  const options = [
    { value: '', label: none },
    ...groups.map((item) => ({
      value: item.name,
      label: `${item.name}（${
        item.enabledApis?.length
          ? `${item.enabledApis.length} 個來源`
          : '全部來源'
      }）`,
    })),
  ];
  return options.some((option) => option.value === current)
    ? options
    : [...options, { value: current, label: `${current}（群組已經刪除）` }];
};

/** 幾個裡面選一個，並排放。有 body 的，選了那個下面才出現它要填的欄位 */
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
  const body = options.find((option) => option.value === value)?.body;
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
      {body && (
        <div key={value} className='ui-ab-ps'>
          {body}
        </div>
      )}
    </fieldset>
  );
}

/** 小標加一組單選，每個選項可以有一行說明 */
export const Choice = <T extends string>({
  title,
  label,
  ...rest
}: Omit<ComponentProps<typeof Opts<T>>, 'label'> & {
  title: ReactNode;
  label?: string;
}) => (
  <div>
    <h3 className='ui-lt'>{title}</h3>
    <Opts label={label ?? String(title)} {...rest} />
  </div>
);

/** 可以選好幾個的清單，上面有「全選」「取消選取」 */
export function Checks({
  label,
  options,
  value,
  all,
  onChange,
}: {
  label: string;
  options: { value: string; label: ReactNode; sub?: ReactNode }[];
  value: string[];
  /** 「全選」要選哪些；不給就是全部 */
  all?: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div role='group' aria-label={label}>
      <div className='ui-row ui-aa-pre'>
        <Btn
          sm
          onClick={() => onChange(all ?? options.map((item) => item.value))}
        >
          全選
        </Btn>
        <Btn sm disabled={!value.length} onClick={() => onChange([])}>
          取消選取
        </Btn>
        <span className='ui-dim' role='status'>
          選了 <span className='ui-num'>{value.length}</span> 個
        </span>
      </div>
      <div className='ui-list ui-aa-ck'>
        {options.map((item) => (
          <label key={item.value} className='ui-li'>
            <input
              type='checkbox'
              className='ui-cb'
              checked={value.includes(item.value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, item.value]
                    : value.filter((key) => key !== item.value)
                )
              }
            />
            <span className='ui-li-t'>
              <b>{item.label}</b>
              {item.sub && <small>{item.sub}</small>}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** 一格一格選，看得到樣子（配色、圖示） */
export function Tiles<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; pic: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <div className='ui-aa-tiles' role='radiogroup' aria-label={label}>
      {options.map((item) => {
        const on = item.value === value;
        return (
          <label key={item.value} className={clsx('ui-opt', on && 'ui-on')}>
            <input
              type='radio'
              className='ui-vh'
              name={name}
              checked={on}
              onChange={() => onChange(item.value)}
            />
            <span className='ui-aa-pic'>{item.pic}</span>
            <b>{item.label}</b>
            <span className='ui-rd-o'>
              {on && <Check className='ui-ic' aria-hidden />}
            </span>
          </label>
        );
      })}
    </div>
  );
}

type FieldProps = ComponentProps<typeof Field>;

/** 綁在同一份設定上的欄位：名稱給欄位代號就好，不用每格寫 value 和 onChange */
export const bind = <T extends object>(
  draft: T,
  set: (patch: Partial<T>) => void
) => {
  type Key = keyof T & string;
  const patch = (key: Key, value: unknown) =>
    set({ [key]: value } as Partial<T>);
  const text = (key: Key) => String(draft[key] ?? '');
  return {
    text: (key: Key, label: string, rest?: Partial<FieldProps>) => (
      <Field
        label={label}
        value={text(key)}
        onChange={(event) => patch(key, event.target.value)}
        {...rest}
      />
    ),
    secret: (
      key: Key,
      label: string,
      rest?: { hint?: ReactNode; placeholder?: string }
    ) => (
      <Secret
        label={label}
        value={text(key)}
        onChange={(value) => patch(key, value)}
        {...rest}
      />
    ),
    num: (key: Key, label: string, rest?: Partial<FieldProps>) => (
      <Field
        type='number'
        inputMode='numeric'
        label={label}
        value={text(key)}
        {...rest}
        onChange={(event) => patch(key, Number(event.target.value))}
      />
    ),
    area: (key: Key, label: string, rest?: ComponentProps<typeof Area>) => (
      <Area
        label={label}
        value={text(key)}
        onChange={(event) => patch(key, event.target.value)}
        {...rest}
      />
    ),
    sw: (key: Key, name: string, sub?: ReactNode, disabled?: boolean) => (
      <Sw
        name={name}
        sub={sub}
        checked={Boolean(draft[key])}
        disabled={disabled}
        onChange={(checked) => patch(key, checked)}
      />
    ),
    pick: (
      key: Key,
      label: string,
      options: Option<string>[],
      hint?: ReactNode
    ) => (
      <SelField
        label={label}
        hint={hint}
        value={text(key)}
        options={options}
        onChange={(value) => patch(key, value)}
      />
    ),
    choice: (
      key: Key,
      title: string,
      options: {
        value: string;
        label: ReactNode;
        sub?: ReactNode;
        icon?: LucideIcon;
      }[]
    ) => (
      <Choice
        title={title}
        value={text(key)}
        options={options}
        onChange={(value) => patch(key, value)}
      />
    ),
  };
};

/** 填幾格再送出的面板，按 Enter 也行。onSubmit 回 true 就關掉，填到一半要關會先問 */
export function FormSheet({
  title,
  action,
  icon,
  quick,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  /** 下面那顆按鈕的字 */
  action: string;
  icon?: LucideIcon;
  /** 填的不是要存的東西，關掉不用問 */
  quick?: boolean;
  onClose: () => void;
  onSubmit: () => Promise<boolean>;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const edited = useRef(false);
  const [busy, setBusy] = useState(false);
  const filled = () =>
    Array.from(form.current?.elements ?? [], (element) => {
      const { value, checked } = element as HTMLInputElement;
      return `${value} ${checked}`;
    }).join('\n');
  const before = useRef('');
  useEffect(() => {
    before.current = filled();
  }, []);
  return (
    <Sheet
      open
      onClose={() =>
        // 打了又刪掉，跟剛打開時一樣就不用問
        void leave(
          !quick && edited.current && filled() !== before.current,
          onClose
        )
      }
      title={title}
      foot={
        <Btn
          kind='p'
          icon={icon}
          busy={busy}
          onClick={() => form.current?.requestSubmit()}
        >
          {action}
        </Btn>
      }
    >
      <form
        ref={form}
        onChange={() => {
          edited.current = true;
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          const done = await onSubmit();
          setBusy(false);
          if (done) onClose();
        }}
      >
        {children}
        {/* 好幾格的表單要有送出鈕，按 Enter 才有反應 */}
        <button type='submit' hidden />
      </form>
    </Sheet>
  );
}

const WAIT = 10;

/** 音樂、漫畫、電子書、網路直播打開前要先看完的說明，倒數完才能開 */
export function Agree({
  name,
  open,
  onClose,
  onAgree,
}: {
  /** 音樂、漫畫、電子書、網路直播 */
  name: string;
  open: boolean;
  onClose: () => void;
  onAgree: () => unknown;
}) {
  const [left, setLeft] = useState(WAIT);
  const [busy, setBusy] = useState(false);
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
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await onAgree();
                setBusy(false);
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
